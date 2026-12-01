<?php

namespace App\Services;

use App\Enums\TenantRole;
use App\Models\User;
use App\Models\AttendanceEvidence;
use App\Models\Employee;
use App\Models\EmployeeOutletAssignment;
use App\Models\EmployeeUserLink;
use App\Models\ManagementChangeEvent;
use App\Models\Outlet;
use App\Models\SupervisorOutletScope;
use App\Models\Tenant;
use App\Models\TenantAccessInvitation;
use App\Models\TenantMembership;
use App\Models\TenantRoleAssignment;
use App\Support\SchedulingDefaults;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class ProfileArchiveService
{
    public function __construct(
        private readonly TenantAuthorization $authorization,
        private readonly ManagementChangeRecorder $changes,
        private readonly EmployeeOutletAssignmentService $assignments,
    ) {}

    public function employeePreview(TenantMembership $actor, int $id): array
    {
        $owner = $this->authorization->requireOwner($actor);
        $employee = Employee::query()->forTenant((int) $owner->tenant_id)->whereNull('identity_deleted_at')->findOrFail($id);
        $history = $this->employeeHistory($employee);
        $membership = EmployeeUserLink::query()->forTenant((int) $owner->tenant_id)
            ->where('employee_id', $id)->with('membership')->first()?->membership;
        $activeSessions = DB::table('attendance_active_session_owners')->where('tenant_id', $owner->tenant_id)
            ->where('employee_id', $id)->count();
        $managementRole = $membership !== null && $membership->roles()->whereIn('role', [TenantRole::Owner->value, TenantRole::Supervisor->value])->exists();
        $evidenceIds = DB::table('attendance_evidence as evidence')
            ->join('attendance_events as events', function ($join): void {
                $join->on('events.tenant_id', '=', 'evidence.tenant_id')->on('events.id', '=', 'evidence.attendance_event_id');
            })->join('attendance_sessions as sessions', function ($join): void {
                $join->on('sessions.tenant_id', '=', 'events.tenant_id')->on('sessions.id', '=', 'events.attendance_session_id');
            })->where('sessions.tenant_id', $owner->tenant_id)->where('sessions.employee_id', $id)
            ->where('evidence.lifecycle_state', 'available')->pluck('evidence.id');
        $legalHold = false;
        $holdReader = app(AttendanceEvidenceLegalHoldReader::class);
        foreach ($evidenceIds as $evidenceId) {
            if ($holdReader->hasActiveHold((int) $owner->tenant_id, (int) $evidenceId)
                || $holdReader->hasPendingPreservationLease((int) $owner->tenant_id, (int) $evidenceId)) {
                $legalHold = true;
                break;
            }
        }
        $otherRecords = (int) ($history['other_records'] ?? 0);
        $identityBlockedReason = $activeSessions > 0 ? 'Selesaikan absen keluar dulu'
            : ($legalHold ? 'Ada bukti foto yang sedang ditahan (legal hold)'
                : ($managementRole || $membership?->user_id === $owner->user_id ? 'Cabut peran Owner/Supervisor dulu' : ($otherRecords > 0 ? 'Referensi data belum dipetakan' : null)));
        $archiveBlocked = $activeSessions > 0 || $membership?->user_id === $owner->user_id
            || ($membership !== null && $membership->roles()->where('role', TenantRole::Owner->value)->exists());
        $identityHistory = $this->employeeIdentityHistory($employee);

        return [
            'mode' => $this->employeeHistory($employee) === [] ? 'delete' : 'archive',
            'history' => $history,
            'history_dates' => $this->employeeHistoryDates($employee),
            'active_sessions' => $activeSessions,
            'can_proceed' => ! $archiveBlocked,
            'blocked_reason' => $activeSessions > 0 ? 'Selesaikan absen keluar dulu' : ($archiveBlocked ? 'Karyawan ini tidak dapat diarsipkan.' : null),
            'identity_history' => $identityHistory,
            'can_delete_identity' => $identityBlockedReason === null,
            'identity_blocked_reason' => $identityBlockedReason,
            'employee' => ['id' => (int) $employee->getKey(), 'name' => $employee->name],
        ];
    }

    public function archiveEmployee(TenantMembership $actor, int $id): void
    {
        DB::transaction(function () use ($actor, $id): void {
            $owner = $this->lockOwner($actor);
            $employee = Employee::query()->forTenant((int) $owner->tenant_id)->whereKey($id)->lockForUpdate()->firstOrFail();
            abort_if($employee->identity_deleted_at !== null, 409, 'employee_identity_deleted');
            abort_if($employee->archived_at !== null, 409, 'Karyawan sudah diarsipkan.');
            $link = EmployeeUserLink::query()->forTenant((int) $owner->tenant_id)
                ->where('employee_id', $id)->lockForUpdate()->first();
            $this->assertEmployeeCanArchive($owner, $employee, $link);
            $now = now();
            $employee->archived_at = $now;
            $employee->save();
            if ($link) {
                $membership = TenantMembership::query()->forTenant((int) $owner->tenant_id)->whereKey($link->tenant_membership_id)
                    ->lockForUpdate()->firstOrFail();
                if ($membership->is_active) {
                    $membership->forceFill(['is_active' => false, 'revoked_at' => $now])->save();
                }
            }
            EmployeeOutletAssignment::query()->forTenant((int) $owner->tenant_id)->where('employee_id', $id)
                ->where('effective_from', '<', $now)->where('effective_until', '>', $now)
                ->update(['effective_until' => $now]);
            DB::table('weekly_schedule_rules')->where('tenant_id', $owner->tenant_id)->where('employee_id', $id)
                ->where(function ($query) use ($now): void { $query->whereNull('effective_until')->orWhere('effective_until', '>=', $now->toDateString()); })
                ->delete();
            DB::table('schedule_exceptions')->where('tenant_id', $owner->tenant_id)->where('employee_id', $id)
                ->where('work_date', '>=', $now->toDateString())->delete();
            DB::table('schedule_entries')->where('tenant_id', $owner->tenant_id)->where('employee_id', $id)
                ->where('work_date', '>=', $now->toDateString())->delete();
            TenantAccessInvitation::query()->forTenant((int) $owner->tenant_id)->where('employee_id', $id)
                ->whereNull('accepted_at')->whereNull('revoked_at')->update(['revoked_at' => $now]);
            $this->changes->record($owner, 'employee', $id, 'archived', ['archived_at', 'membership_status', 'placement', 'future_schedule'], $id);
        });
    }

    public function restoreEmployee(TenantMembership $actor, int $id): void
    {
        DB::transaction(function () use ($actor, $id): void {
            $owner = $this->lockOwner($actor);
            $employee = Employee::query()->forTenant((int) $owner->tenant_id)->whereKey($id)->lockForUpdate()->firstOrFail();
            abort_if($employee->identity_deleted_at !== null, 409, 'employee_identity_deleted');
            abort_if($employee->archived_at === null, 409, 'Karyawan tidak sedang diarsipkan.');
            $archivedAt = $employee->archived_at;
            $link = EmployeeUserLink::query()->forTenant((int) $owner->tenant_id)->where('employee_id', $id)->lockForUpdate()->first();
            if ($link) {
                TenantMembership::query()->forTenant((int) $owner->tenant_id)->whereKey($link->tenant_membership_id)
                    ->where('revoked_at', $archivedAt)->update(['is_active' => true, 'revoked_at' => null]);
            }
            $employee->archived_at = null;
            $employee->save();
            $this->changes->record($owner, 'employee', $id, 'restored', ['archived_at'], $id);
        });
    }

    public function deleteEmployee(TenantMembership $actor, int $id): void
    {
        try {
            DB::transaction(function () use ($actor, $id): void {
                $owner = $this->lockOwner($actor);
                $employee = Employee::query()->forTenant((int) $owner->tenant_id)->whereKey($id)->lockForUpdate()->firstOrFail();
                abort_if($employee->archived_at !== null, 409, 'Pulihkan karyawan sebelum menghapusnya.');
                $history = $this->employeeHistory($employee);
                abort_if($history !== [], 409, 'Karyawan memiliki riwayat. Arsipkan karyawan sebagai gantinya.');
                $link = EmployeeUserLink::query()->forTenant((int) $owner->tenant_id)->where('employee_id', $id)->lockForUpdate()->first();
                if ($link) {
                    $membership = TenantMembership::query()->forTenant((int) $owner->tenant_id)->whereKey($link->tenant_membership_id)->lockForUpdate()->firstOrFail();
                    abort_if($membership->user_id === $owner->user_id, 409, 'Owner tidak dapat menghapus profilnya sendiri.');
                    abort_if($membership->roles()->where('role', TenantRole::Owner->value)->exists(), 409, 'Akun Owner tertaut ke profil ini.');
                    $membership->delete();
                    $link->delete();
                }
                EmployeeOutletAssignment::query()->forTenant((int) $owner->tenant_id)->where('employee_id', $id)->delete();
                DB::table('weekly_schedule_rules')->where('tenant_id', $owner->tenant_id)->where('employee_id', $id)->delete();
                DB::table('schedule_exceptions')->where('tenant_id', $owner->tenant_id)->where('employee_id', $id)->delete();
                DB::table('schedule_entries')->where('tenant_id', $owner->tenant_id)->where('employee_id', $id)->delete();
                DB::table('employee_pin_credentials')->where('tenant_id', $owner->tenant_id)->where('employee_id', $id)->delete();
                DB::table('employee_pin_enrollment_codes')->where('tenant_id', $owner->tenant_id)->where('employee_id', $id)->delete();
                ManagementChangeEvent::query()->forTenant((int) $owner->tenant_id)->where('employee_id', $id)->update(['employee_id' => null]);
                $this->changes->record($owner, 'employee', $id, 'permanently_deleted', ['profile'], null);
                TenantAccessInvitation::query()->forTenant((int) $owner->tenant_id)->where('employee_id', $id)->delete();
                $employee->delete();
            });
        } catch (QueryException $exception) {
            if ((int) ($exception->errorInfo[1] ?? 0) !== 1451) throw $exception;
            throw ValidationException::withMessages(['history' => 'Referensi data berubah. Tidak ada data yang dihapus; periksa ulang riwayat.']);
        }
    }

    public function deleteEmployeeIdentity(TenantMembership $actor, int $id, string $confirmName): void
    {
        $evidenceIds = DB::transaction(function () use ($actor, $id, $confirmName): array {
            $owner = $this->lockOwner($actor);
            $employee = Employee::query()->forTenant((int) $owner->tenant_id)->whereKey($id)->lockForUpdate()->firstOrFail();
            if ($employee->identity_deleted_at !== null) return [];
            abort_if(trim($confirmName) !== $employee->name, 422, 'Nama karyawan tidak cocok.');

            $preview = $this->employeePreview($owner, $id);
            if (! $preview['can_delete_identity']) {
                $reason = (string) $preview['identity_blocked_reason'];
                $code = match ($reason) {
                    'Selesaikan absen keluar dulu' => 'employee_active_session',
                    'Ada bukti foto yang sedang ditahan (legal hold)' => 'employee_evidence_legal_hold',
                    'Cabut peran Owner/Supervisor dulu' => 'employee_management_role',
                    default => 'employee_unknown_references',
                };
                abort(response()->json(['code' => $code, 'message' => $reason], 409));
            }

            $tenantId = (int) $owner->tenant_id;
            $now = now();
            $today = CarbonImmutable::now(SchedulingDefaults::TIMEZONE)->toDateString();
            $lockedEvidenceIds = DB::table('attendance_evidence as evidence')
                ->join('attendance_events as events', function ($join): void {
                    $join->on('events.tenant_id', '=', 'evidence.tenant_id')->on('events.id', '=', 'evidence.attendance_event_id');
                })->join('attendance_sessions as sessions', function ($join): void {
                    $join->on('sessions.tenant_id', '=', 'events.tenant_id')->on('sessions.id', '=', 'events.attendance_session_id');
                })->where('sessions.tenant_id', $tenantId)->where('sessions.employee_id', $id)
                ->where('evidence.lifecycle_state', 'available')->orderBy('evidence.id')->lockForUpdate()->pluck('evidence.id');
            $holdReader = app(AttendanceEvidenceLegalHoldReader::class);
            foreach ($lockedEvidenceIds as $evidenceId) {
                if ($holdReader->hasActiveHold($tenantId, (int) $evidenceId)
                    || $holdReader->hasPendingPreservationLease($tenantId, (int) $evidenceId)) {
                    abort(response()->json([
                        'code' => 'employee_evidence_legal_hold',
                        'message' => 'Ada bukti foto yang sedang ditahan (legal hold)',
                    ], 409));
                }
            }
            $linkedMembership = null;
            $linkedUserId = null;
            $link = EmployeeUserLink::query()->forTenant($tenantId)->where('employee_id', $id)->lockForUpdate()->first();
            if ($link) {
                $linkedMembership = TenantMembership::query()->forTenant($tenantId)->whereKey($link->tenant_membership_id)->lockForUpdate()->firstOrFail();
                $linkedUserId = (int) $linkedMembership->user_id;
                $linkedMembership->forceFill(['is_active' => false, 'revoked_at' => $now])->save();
            }

            DB::table('tenant_access_invitations')->where('tenant_id', $tenantId)->where('employee_id', $id)->delete();
            DB::table('employee_pin_credentials')->where('tenant_id', $tenantId)->where('employee_id', $id)->delete();
            DB::table('employee_pin_enrollment_codes')->where('tenant_id', $tenantId)->where('employee_id', $id)->delete();
            DB::table('weekly_schedule_rules')->where('tenant_id', $tenantId)->where('employee_id', $id)->delete();
            DB::table('schedule_exceptions')->where('tenant_id', $tenantId)->where('employee_id', $id)->where('work_date', '>=', $today)->delete();
            DB::table('schedule_entries')->where('tenant_id', $tenantId)->where('employee_id', $id)->where('work_date', '>=', $today)->delete();
            EmployeeOutletAssignment::query()->forTenant($tenantId)->where('employee_id', $id)
                ->where('effective_until', '>', $now)->update(['effective_until' => $now]);

            if ($linkedMembership !== null && $linkedUserId !== null) {
                DB::table('tenant_role_assignments')->where('tenant_id', $tenantId)->where('tenant_membership_id', $linkedMembership->getKey())->delete();
                DB::table('supervisor_outlet_scopes')->where('tenant_id', $tenantId)->where('tenant_membership_id', $linkedMembership->getKey())->delete();
                DB::table('owner_password_resets')->where('tenant_id', $tenantId)->where('target_membership_id', $linkedMembership->getKey())->delete();
                DB::table('email_change_links')->where('tenant_id', $tenantId)->where('membership_id', $linkedMembership->getKey())->delete();

                $activeMembershipElsewhere = TenantMembership::query()->where('user_id', $linkedUserId)
                    ->where('tenant_id', '!=', $tenantId)->where('is_active', true)->whereNull('revoked_at')->exists();
                if (! $activeMembershipElsewhere) {
                    $oldEmail = User::query()->whereKey($linkedUserId)->value('email');
                    if (Schema::hasTable('personal_access_tokens')) {
                        DB::table('personal_access_tokens')->where('tokenable_type', User::class)->where('tokenable_id', $linkedUserId)->delete();
                    }
                    DB::table('sessions')->where('user_id', $linkedUserId)->delete();
                    if ($oldEmail !== null) DB::table('password_reset_tokens')->where('email', $oldEmail)->delete();

                    if (! $this->hasDatabaseReferences('employee_user_links', [
                        'tenant_id' => $tenantId,
                        'tenant_membership_id' => (int) $linkedMembership->getKey(),
                        'employee_id' => $id,
                    ])) {
                        $link?->delete();
                    }
                    if (! $this->hasDatabaseReferences('tenant_memberships', [
                        'tenant_id' => $tenantId,
                        'id' => (int) $linkedMembership->getKey(),
                    ])) {
                        $linkedMembership->delete();
                    }
                    if (! $this->hasDatabaseReferences('users', ['id' => $linkedUserId])) {
                        User::query()->whereKey($linkedUserId)->delete();
                    } else {
                        $this->anonymizeUser($linkedUserId);
                    }
                } else {
                    if (! $this->hasDatabaseReferences('employee_user_links', [
                        'tenant_id' => $tenantId,
                        'tenant_membership_id' => (int) $linkedMembership->getKey(),
                        'employee_id' => $id,
                    ])) {
                        $link?->delete();
                    }
                    if (! $this->hasDatabaseReferences('tenant_memberships', [
                        'tenant_id' => $tenantId,
                        'id' => (int) $linkedMembership->getKey(),
                    ])) {
                        $linkedMembership->delete();
                    }
                    if (Schema::hasTable('personal_access_tokens')) {
                        DB::table('personal_access_tokens')->where('tokenable_type', User::class)
                            ->where('tokenable_id', $linkedUserId)->whereJsonContains('abilities', 'tenant:'.$tenantId)->delete();
                    }
                }
            }

            $evidence = DB::table('attendance_evidence as evidence')
                ->join('attendance_events as events', function ($join): void {
                    $join->on('events.tenant_id', '=', 'evidence.tenant_id')->on('events.id', '=', 'evidence.attendance_event_id');
                })->join('attendance_sessions as sessions', function ($join): void {
                    $join->on('sessions.tenant_id', '=', 'events.tenant_id')->on('sessions.id', '=', 'events.attendance_session_id');
                })->where('sessions.tenant_id', $tenantId)->where('sessions.employee_id', $id)
                ->where('evidence.lifecycle_state', 'available')
                ->get(['evidence.id', 'evidence.attendance_event_id', 'evidence.storage_path']);

            foreach ($evidence as $item) {
                DB::table('attendance_evidence')->where('tenant_id', $tenantId)->where('id', $item->id)->update([
                    'lifecycle_state' => 'deletion_pending',
                    'deletion_retry_at' => $now->copy()->addMinutes(5),
                    'deletion_last_error_code' => 'identity_purge_failed',
                ]);
            }
            $history = $preview['identity_history'];
            $fields = array_map(static fn (string $key, int $count): string => $key.'='.$count, array_keys($history), array_values($history));
            $employee->forceFill(['name' => 'Karyawan terhapus', 'archived_at' => $now, 'identity_deleted_at' => $now])->save();
            $this->changes->record($owner, 'employee', $id, 'identity_deleted', $fields, $id);

            return $evidence->map(fn ($row): array => [
                'id' => (int) $row->id,
                'event_id' => (int) $row->attendance_event_id,
                'path' => $row->storage_path,
            ])->all();
        });

        foreach ($evidenceIds as $item) {
            $this->purgeEvidenceFile((int) $actor->tenant_id, $item);
        }
    }

    private function purgeEvidenceFile(int $tenantId, array $item): void
    {
        try {
            $evidence = AttendanceEvidence::query()->forTenant($tenantId)->whereKey($item['id'])->first();
            if (! $evidence || $evidence->lifecycle_state !== 'deletion_pending') return;
            $path = $evidence->storage_path;
            if (is_string($path) && preg_match('#^attendance-evidence/'.preg_quote((string) $tenantId, '#').'/[0-9a-f-]{36}\\.(?:jpg|webp)$#iD', $path)) {
                $disk = Storage::disk('local');
                if ($disk->exists($path) && ! $disk->delete($path)) throw new \RuntimeException('storage_delete_failed');
            }
            DB::transaction(function () use ($tenantId, $item, $path): void {
                $evidence = AttendanceEvidence::query()->forTenant($tenantId)->whereKey($item['id'])->lockForUpdate()->first();
                if (! $evidence || $evidence->lifecycle_state !== 'deletion_pending') return;
                $evidence->forceFill([
                    'lifecycle_state' => 'purged', 'storage_path' => null, 'detected_mime_type' => null,
                    'stored_mime_type' => null, 'stored_size_bytes' => null, 'image_width' => null,
                    'image_height' => null, 'sha256' => null,
                ])->save();
                DB::table('attendance_evidence_audit_events')->insert([
                    'tenant_id' => $tenantId, 'actor_type' => 'system', 'actor_membership_id' => null,
                    'attendance_event_id' => $item['event_id'], 'attendance_evidence_id' => $item['id'],
                    'action' => 'deletion', 'outcome' => 'success', 'occurred_at' => now('UTC'),
                ]);
            }, attempts: 1);
        } catch (\Throwable) {
            DB::transaction(function () use ($tenantId, $item): void {
                $evidence = AttendanceEvidence::query()->forTenant($tenantId)->whereKey($item['id'])->lockForUpdate()->first();
                if (! $evidence || $evidence->lifecycle_state !== 'deletion_pending') return;
                $evidence->forceFill(['deletion_retry_at' => now()->addMinutes(5), 'deletion_last_error_code' => 'identity_purge_failed'])->save();
                DB::table('attendance_evidence_audit_events')->insert([
                    'tenant_id' => $tenantId, 'actor_type' => 'system', 'actor_membership_id' => null,
                    'attendance_event_id' => $item['event_id'], 'attendance_evidence_id' => $item['id'],
                    'action' => 'deletion', 'outcome' => 'failure', 'occurred_at' => now('UTC'),
                ]);
            }, attempts: 1);
        }
    }

    public function outletPreview(TenantMembership $actor, int $id): array
    {
        $owner = $this->authorization->requireOwner($actor);
        $outlet = Outlet::query()->forTenant((int) $owner->tenant_id)->findOrFail($id);
        $history = $this->outletHistory($outlet);
        $now = now();
        $employeeIds = EmployeeOutletAssignment::query()->forTenant((int) $owner->tenant_id)->where('outlet_id', $id)
            ->where('assignment_type', 'primary')->where('effective_from', '<=', $now)->where('effective_until', '>', $now)
            ->distinct()->pluck('employee_id');
        $employees = Employee::query()->forTenant((int) $owner->tenant_id)->whereIn('id', $employeeIds)->whereNull('archived_at')
            ->orderBy('name')->get(['id', 'name']);
        $activeSessions = DB::table('attendance_sessions')->where('tenant_id', $owner->tenant_id)->where('outlet_id', $id)
            ->where('status', 'active')->count();

        return [
            'mode' => $history === [] ? 'delete' : 'archive',
            'history' => $history,
            'active_employees' => $employees->map(fn (Employee $employee): array => ['id' => (int) $employee->getKey(), 'name' => $employee->name])->all(),
            'active_sessions' => $activeSessions,
            'can_proceed' => $employees->isEmpty() && $activeSessions === 0,
            'blocked_reason' => $employees->isNotEmpty() ? 'Pindahkan karyawan aktif dulu' : ($activeSessions > 0 ? 'Ada karyawan yang sedang bekerja di outlet ini' : null),
            'is_last_active_outlet' => Outlet::query()->forTenant((int) $owner->tenant_id)->whereNull('archived_at')->count() === 1,
            'outlet' => ['id' => (int) $outlet->getKey(), 'name' => $outlet->name],
        ];
    }

    public function moveOutletEmployees(TenantMembership $actor, int $id, int $targetOutletId): array
    {
        return DB::transaction(function () use ($actor, $id, $targetOutletId): array {
            $owner = $this->lockOwner($actor);
            $origin = Outlet::query()->forTenant((int) $owner->tenant_id)->whereKey($id)->lockForUpdate()->firstOrFail();
            abort_if($origin->archived_at !== null, 422, 'Outlet asal sudah diarsipkan.');
            abort_if($targetOutletId === $id, 422, 'Pilih outlet tujuan yang berbeda.');
            $target = Outlet::query()->forTenant((int) $owner->tenant_id)->whereKey($targetOutletId)->lockForUpdate()->first();
            abort_if(! $target || $target->archived_at !== null, 422, 'Outlet tujuan tidak tersedia.');

            $activeSessions = DB::table('attendance_sessions')->where('tenant_id', $owner->tenant_id)
                ->where('outlet_id', $id)->where('status', 'active')->lockForUpdate()->exists();
            abort_if($activeSessions, 409, 'Ada karyawan yang sedang bekerja di outlet ini.');

            $effectiveFrom = CarbonImmutable::now(SchedulingDefaults::TIMEZONE)->utc();
            $employeeIds = EmployeeOutletAssignment::query()->forTenant((int) $owner->tenant_id)->where('outlet_id', $id)
                ->where('assignment_type', 'primary')->where('effective_from', '<=', now())->where('effective_until', '>', now())
                ->distinct()->pluck('employee_id');
            $employees = Employee::query()->forTenant((int) $owner->tenant_id)->whereIn('id', $employeeIds)
                ->whereNull('archived_at')->orderBy('id')->lockForUpdate()->get();

            foreach ($employees as $employee) {
                $this->assignments->assignPrimaryOutlet($owner, $employee, $target, $effectiveFrom);
                $this->changes->record($owner, 'employee', (int) $employee->getKey(), 'updated', ['placement'], (int) $employee->getKey(), $targetOutletId);
            }

            $this->changes->record($owner, 'outlet', $id, 'employees_moved', ['employees'], null, $id);

            return [
                'moved' => $employees->count(),
                'target_outlet' => ['id' => (int) $target->getKey(), 'name' => $target->name],
            ];
        });
    }

    public function archiveOutlet(TenantMembership $actor, int $id): void
    {
        DB::transaction(function () use ($actor, $id): void {
            $owner = $this->lockOwner($actor);
            $outlet = Outlet::query()->forTenant((int) $owner->tenant_id)->whereKey($id)->lockForUpdate()->firstOrFail();
            abort_if($outlet->archived_at !== null, 409, 'Outlet sudah diarsipkan.');
            $preview = $this->outletPreview($owner, $id);
            abort_if(! $preview['can_proceed'], 409, $preview['blocked_reason']);
            $outlet->archived_at = now();
            $outlet->save();
            SupervisorOutletScope::query()->forTenant((int) $owner->tenant_id)->where('outlet_id', $id)->delete();
            $today = now()->toDateString();
            DB::table('weekly_schedule_rules')->where('tenant_id', $owner->tenant_id)->where('outlet_id', $id)
                ->where(function ($query) use ($today): void { $query->whereNull('effective_until')->orWhere('effective_until', '>=', $today); })
                ->delete();
            DB::table('schedule_exceptions')->where('tenant_id', $owner->tenant_id)->where('outlet_id', $id)
                ->where('work_date', '>=', $today)->delete();
            DB::table('schedule_entries')->where('tenant_id', $owner->tenant_id)->where('work_date', '>=', $today)
                ->whereIn('revision_id', DB::table('schedule_revisions')->select('schedule_revisions.id')
                    ->join('schedule_weeks', function ($join): void {
                        $join->on('schedule_weeks.tenant_id', '=', 'schedule_revisions.tenant_id')
                            ->on('schedule_weeks.id', '=', 'schedule_revisions.week_id');
                    })->where('schedule_weeks.tenant_id', $owner->tenant_id)->where('schedule_weeks.outlet_id', $id))
                ->delete();
            $this->changes->record($owner, 'outlet', $id, 'archived', ['archived_at', 'future_schedule', 'supervisor_scope'], null, $id);
        });
    }

    public function restoreOutlet(TenantMembership $actor, int $id): void
    {
        DB::transaction(function () use ($actor, $id): void {
            $owner = $this->lockOwner($actor);
            $outlet = Outlet::query()->forTenant((int) $owner->tenant_id)->whereKey($id)->lockForUpdate()->firstOrFail();
            abort_if($outlet->archived_at === null, 409, 'Outlet tidak sedang diarsipkan.');
            $outlet->archived_at = null;
            $outlet->save();
            $this->changes->record($owner, 'outlet', $id, 'restored', ['archived_at'], null, $id);
        });
    }

    public function deleteOutlet(TenantMembership $actor, int $id): void
    {
        try {
            DB::transaction(function () use ($actor, $id): void {
                $owner = $this->lockOwner($actor);
                $outlet = Outlet::query()->forTenant((int) $owner->tenant_id)->whereKey($id)->lockForUpdate()->firstOrFail();
                abort_if($outlet->archived_at !== null, 409, 'Pulihkan outlet sebelum menghapusnya.');
                abort_if($this->outletHistory($outlet) !== [], 409, 'Outlet memiliki riwayat. Arsipkan outlet sebagai gantinya.');
                $unitId = (int) $outlet->business_unit_id;
                DB::table('management_change_events')->where('tenant_id', $owner->tenant_id)->where('outlet_id', $id)->update(['outlet_id' => null]);
                $this->changes->record($owner, 'outlet', $id, 'permanently_deleted', ['profile']);
                DB::table('outlet_attendance_policy_versions')->where('tenant_id', $owner->tenant_id)->where('outlet_id', $id)->delete();
                DB::table('outlet_calendar_versions')->where('tenant_id', $owner->tenant_id)->where('outlet_id', $id)->delete();
                DB::table('outlets')->where('tenant_id', $owner->tenant_id)->where('id', $id)->delete();
                if (! Outlet::query()->forTenant((int) $owner->tenant_id)->where('business_unit_id', $unitId)->exists()) {
                    DB::table('business_units')->where('tenant_id', $owner->tenant_id)->where('id', $unitId)
                        ->whereNotExists(fn ($query) => $query->selectRaw('1')->from('outlets')->whereColumn('outlets.business_unit_id', 'business_units.id'))
                        ->delete();
                }
            });
        } catch (QueryException $exception) {
            if ((int) ($exception->errorInfo[1] ?? 0) !== 1451) throw $exception;
            throw ValidationException::withMessages(['history' => 'Referensi data berubah. Tidak ada data yang dihapus; periksa ulang riwayat.']);
        }
    }

    private function hasDatabaseReferences(string $referencedTable, array $row): bool
    {
        $references = DB::select(
            'SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_COLUMN_NAME, CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME=? ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION',
            [$referencedTable],
        );
        $constraints = [];
        foreach ($references as $reference) {
            $constraints[$reference->TABLE_NAME.'|'.$reference->CONSTRAINT_NAME][] = $reference;
        }
        foreach ($constraints as $columns) {
            $query = DB::table($columns[0]->TABLE_NAME);
            foreach ($columns as $column) {
                if (! array_key_exists($column->REFERENCED_COLUMN_NAME, $row)) continue 2;
                $query->where($column->COLUMN_NAME, $row[$column->REFERENCED_COLUMN_NAME]);
            }
            if ($query->exists()) return true;
        }

        return false;
    }

    private function anonymizeUser(int $userId): void
    {
        $user = User::query()->findOrFail($userId);
        $user->forceFill([
            'name' => 'Karyawan terhapus',
            'email' => 'deleted-'.$userId.'@invalid.hadirinaja',
            'phone' => null,
            'email_verified_at' => null,
            'password' => Hash::make(Str::random(64)),
            'remember_token' => null,
        ])->save();
    }

    private function lockOwner(TenantMembership $actor): TenantMembership
    {
        Tenant::query()->whereKey($actor->tenant_id)->lockForUpdate()->firstOrFail();

        return $this->authorization->requireOwner($actor);
    }

    private function assertEmployeeCanArchive(TenantMembership $owner, Employee $employee, ?EmployeeUserLink $link): void
    {
        $active = DB::table('attendance_active_session_owners')->where('tenant_id', $owner->tenant_id)
            ->where('employee_id', $employee->getKey())->lockForUpdate()->exists();
        abort_if($active, 409, 'Selesaikan absen keluar dulu');
        if (! $link) return;
        $membership = TenantMembership::query()->forTenant((int) $owner->tenant_id)->whereKey($link->tenant_membership_id)->lockForUpdate()->firstOrFail();
        abort_if($membership->user_id === $owner->user_id, 409, 'Owner tidak dapat mengarsipkan dirinya sendiri.');
        if ($membership->roles()->where('role', TenantRole::Owner->value)->exists()) {
            $another = TenantRoleAssignment::query()->forTenant((int) $owner->tenant_id)->where('role', TenantRole::Owner->value)
                ->where('tenant_membership_id', '!=', $membership->getKey())->whereHas('membership', fn ($query) => $query->where('is_active', true)->whereNull('revoked_at'))->exists();
            abort_if(! $another, 409, 'Organisasi harus tetap memiliki Owner aktif.');
        }
    }

    private function employeeHistory(Employee $employee): array
    {
        $tenantId = (int) $employee->tenant_id;
        $id = (int) $employee->getKey();
        $today = CarbonImmutable::now(SchedulingDefaults::TIMEZONE)->toDateString();
        $leaveCounts = DB::table('approval_requests')->where('tenant_id', $tenantId)->where('employee_id', $id)
            ->where('request_type', 'leave')->selectRaw("JSON_UNQUOTE(JSON_EXTRACT(details, '$.category')) as category, COUNT(*) as item_count")
            ->groupBy('category')->pluck('item_count', 'category');
        $requestCounts = DB::table('approval_requests')->where('tenant_id', $tenantId)->where('employee_id', $id)
            ->selectRaw('request_type, COUNT(*) as item_count')->groupBy('request_type')->pluck('item_count', 'request_type');
        $counts = [
            'attendance_days' => DB::table('attendance_sessions')->where('tenant_id', $tenantId)->where('employee_id', $id)->distinct()->count('work_date'),
            'leave_requests' => (int) ($leaveCounts['annual'] ?? 0),
            'permission_requests' => (int) ($leaveCounts['permission'] ?? 0) + (int) ($leaveCounts['sick'] ?? 0),
            'overtime_requests' => (int) ($requestCounts['overtime'] ?? 0),
            'corrections' => DB::table('approval_requests')->where('tenant_id', $tenantId)->where('employee_id', $id)->where('request_type', 'attendance_correction')->count(),
            'finalizations' => DB::table('attendance_finalizations')->where('tenant_id', $tenantId)->where('employee_id', $id)->count(),
            'past_schedules' => DB::table('schedule_entries')->where('tenant_id', $tenantId)->where('employee_id', $id)->where('work_date', '<', $today)->count(),
            'other_records' => 0,
        ];
        $explicit = ['attendance_sessions', 'attendance_events', 'attendance_active_session_owners', 'attendance_idempotency_records',
            'weekly_schedule_rules', 'schedule_exceptions', 'schedule_entries', 'employee_user_links', 'employee_pin_credentials',
            'employee_pin_enrollment_codes', 'tenant_access_invitations', 'approval_requests', 'approval_decisions',
            'attendance_corrections', 'attendance_finalizations', 'employee_outlet_assignments'];
        $refs = DB::select('SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME=? AND REFERENCED_COLUMN_NAME=?', ['employees', 'id']);
        foreach ($refs as $ref) {
            if (in_array($ref->TABLE_NAME, ['management_change_events', ...$explicit], true)) continue;
            $counts['other_records'] += DB::table($ref->TABLE_NAME)->where($ref->COLUMN_NAME, $id)->count();
        }

        return array_filter($counts, fn (int $count): bool => $count > 0);
    }

    private function employeeIdentityHistory(Employee $employee): array
    {
        return $this->employeeHistory($employee);
    }

    private function employeeHistoryDates(Employee $employee): array
    {
        $tenantId = (int) $employee->tenant_id;
        $id = (int) $employee->getKey();
        $dates = [];
        $addRange = static function (string $key, object $range) use (&$dates): void {
            if ($range->first_date !== null) {
                $dates[$key] = ['first_date' => (string) $range->first_date, 'last_date' => (string) $range->last_date];
            }
        };
        $addRange('attendance_days', DB::table('attendance_sessions')->where('tenant_id', $tenantId)->where('employee_id', $id)
            ->selectRaw('MIN(work_date) as first_date, MAX(work_date) as last_date')->first());
        foreach ([
            'leave_requests' => ['annual'],
            'permission_requests' => ['permission', 'sick'],
        ] as $key => $categories) {
            $range = DB::table('approval_requests')->where('tenant_id', $tenantId)->where('employee_id', $id)
                ->where('request_type', 'leave')->whereIn(DB::raw("JSON_UNQUOTE(JSON_EXTRACT(details, '$.category'))"), $categories)
                ->selectRaw('MIN(COALESCE(starts_on, work_date, DATE(created_at))) as first_date, MAX(COALESCE(ends_on, starts_on, work_date, DATE(created_at))) as last_date')->first();
            $addRange($key, $range);
        }
        foreach ([
            'overtime_requests' => ['approval_requests', 'request_type', 'overtime', 'work_date'],
            'corrections' => ['approval_requests', 'request_type', 'attendance_correction', 'work_date'],
            'finalizations' => ['attendance_finalizations', null, null, 'work_date'],
            'past_schedules' => ['schedule_entries', null, null, 'work_date'],
        ] as $key => [$table, $filterColumn, $filterValue, $dateColumn]) {
            $query = DB::table($table)->where('tenant_id', $tenantId)->where('employee_id', $id);
            if ($filterColumn !== null) $query->where($filterColumn, $filterValue);
            if ($key === 'past_schedules') $query->where($dateColumn, '<', CarbonImmutable::now(SchedulingDefaults::TIMEZONE)->toDateString());
            $dateExpression = $table === 'approval_requests' ? "COALESCE({$dateColumn}, DATE(created_at))" : $dateColumn;
            $addRange($key, $query->selectRaw("MIN({$dateExpression}) as first_date, MAX({$dateExpression}) as last_date")->first());
        }

        return $dates;
    }

    private function outletHistory(Outlet $outlet): array
    {
        $tenantId = (int) $outlet->tenant_id;
        $id = (int) $outlet->getKey();
        $counts = [
            'attendance_days' => DB::table('attendance_sessions')->where('tenant_id', $tenantId)->where('outlet_id', $id)->count(),
            'scheduled_shifts' => DB::table('weekly_schedule_rules')->where('tenant_id', $tenantId)->where('outlet_id', $id)->count()
                + DB::table('schedule_exceptions')->where('tenant_id', $tenantId)->where('outlet_id', $id)->count()
                + DB::table('schedule_weeks')->where('tenant_id', $tenantId)->where('outlet_id', $id)->count(),
            'assignments' => DB::table('employee_outlet_assignments')->where('tenant_id', $tenantId)->where('outlet_id', $id)->count(),
            'other_records' => 0,
        ];
        $explicit = ['attendance_sessions', 'weekly_schedule_rules', 'schedule_exceptions', 'schedule_weeks', 'employee_outlet_assignments', 'outlet_attendance_policy_versions', 'outlet_calendar_versions'];
        $sessionChildren = ['attendance_events', 'attendance_active_session_owners', 'attendance_idempotency_records'];
        $refs = DB::select('SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME=? AND REFERENCED_COLUMN_NAME=?', ['outlets', 'id']);
        foreach ($refs as $ref) {
            if (in_array($ref->TABLE_NAME, ['management_change_events', ...$explicit, ...$sessionChildren], true)) continue;
            $counts['other_records'] += DB::table($ref->TABLE_NAME)->where($ref->COLUMN_NAME, $id)->count();
        }

        return array_filter($counts, fn (int $count): bool => $count > 0);
    }
}
