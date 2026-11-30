<?php

namespace App\Services;

use App\Enums\TenantRole;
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
        $employee = Employee::query()->forTenant((int) $owner->tenant_id)->findOrFail($id);
        $history = $this->employeeHistory($employee);
        $membership = EmployeeUserLink::query()->forTenant((int) $owner->tenant_id)
            ->where('employee_id', $id)->with('membership')->first()?->membership;
        $activeSessions = DB::table('attendance_active_session_owners')->where('tenant_id', $owner->tenant_id)
            ->where('employee_id', $id)->count();
        $isOwner = $membership !== null && $membership->roles()->where('role', TenantRole::Owner->value)->exists();
        $lastOwner = $isOwner && ! TenantRoleAssignment::query()->forTenant((int) $owner->tenant_id)
            ->where('role', TenantRole::Owner->value)->where('tenant_membership_id', '!=', $membership->getKey())
            ->whereHas('membership', fn ($query) => $query->where('is_active', true)->whereNull('revoked_at'))->exists();
        $blocked = $activeSessions > 0 || $membership?->user_id === $owner->user_id || $lastOwner;

        return [
            'mode' => $history === [] ? 'delete' : 'archive',
            'history' => $history,
            'active_sessions' => $activeSessions,
            'can_proceed' => ! $blocked,
            'blocked_reason' => $activeSessions > 0 ? 'Selesaikan absen keluar dulu' : ($blocked ? 'Karyawan ini tidak dapat diarsipkan.' : null),
            'employee' => ['id' => (int) $employee->getKey(), 'name' => $employee->name],
        ];
    }

    public function archiveEmployee(TenantMembership $actor, int $id): void
    {
        DB::transaction(function () use ($actor, $id): void {
            $owner = $this->lockOwner($actor);
            $employee = Employee::query()->forTenant((int) $owner->tenant_id)->whereKey($id)->lockForUpdate()->firstOrFail();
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
                ManagementChangeEvent::query()->forTenant((int) $owner->tenant_id)->where('employee_id', $id)->update(['employee_id' => null]);
                $this->changes->record($owner, 'employee', $id, 'permanently_deleted', ['profile'], null);
                TenantAccessInvitation::query()->forTenant((int) $owner->tenant_id)->where('employee_id', $id)->whereNull('accepted_at')->delete();
                $employee->delete();
            });
        } catch (QueryException $exception) {
            if ((int) ($exception->errorInfo[1] ?? 0) !== 1451) throw $exception;
            throw ValidationException::withMessages(['history' => 'Referensi data berubah. Tidak ada data yang dihapus; periksa ulang riwayat.']);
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
        $counts = [
            'attendance_days' => DB::table('attendance_sessions')->where('tenant_id', $tenantId)->where('employee_id', $id)->count(),
            'scheduled_shifts' => DB::table('weekly_schedule_rules')->where('tenant_id', $tenantId)->where('employee_id', $id)->count()
                + DB::table('schedule_exceptions')->where('tenant_id', $tenantId)->where('employee_id', $id)->count()
                + DB::table('schedule_entries')->where('tenant_id', $tenantId)->where('employee_id', $id)->count(),
            'linked_accounts' => DB::table('employee_user_links')->where('tenant_id', $tenantId)->where('employee_id', $id)->count(),
            'pin' => DB::table('employee_pin_credentials')->where('tenant_id', $tenantId)->where('employee_id', $id)->count()
                + DB::table('employee_pin_enrollment_codes')->where('tenant_id', $tenantId)->where('employee_id', $id)->count(),
            'invitations' => DB::table('tenant_access_invitations')->where('tenant_id', $tenantId)->where('employee_id', $id)->whereNotNull('accepted_at')->count(),
        ];
        $counts['other_records'] = 0;
        $explicit = ['attendance_sessions', 'weekly_schedule_rules', 'schedule_exceptions', 'schedule_entries', 'employee_user_links', 'employee_pin_credentials', 'employee_pin_enrollment_codes', 'tenant_access_invitations'];
        $sessionChildren = ['attendance_events', 'attendance_active_session_owners', 'attendance_idempotency_records'];
        $refs = DB::select('SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME=? AND REFERENCED_COLUMN_NAME=?', ['employees', 'id']);
        foreach ($refs as $ref) {
            if (in_array($ref->TABLE_NAME, ['management_change_events', 'employee_outlet_assignments', ...$explicit, ...$sessionChildren], true)) continue;
            $counts['other_records'] += DB::table($ref->TABLE_NAME)->where($ref->COLUMN_NAME, $id)->count();
        }

        return array_filter($counts, fn (int $count): bool => $count > 0);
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
