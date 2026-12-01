<?php

namespace App\Services;

use App\Models\AttendanceEvidence;
use App\Models\AttendanceSession;
use App\Models\Employee;
use App\Models\TenantMembership;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;
use Throwable;

final class AttendanceAutoCheckoutService
{
    public function __construct(
        private readonly AttendancePolicyService $policies,
        private readonly ApprovalWorkflowService $approvals,
        private readonly AttendanceEvidenceLegalHoldService $legalHolds,
    ) {}

    public function closeOverdue(?int $tenantId = null, ?int $employeeId = null, bool $dryRun = false): int
    {
        $now = CarbonImmutable::now('UTC');
        $sessions = AttendanceSession::query()->when($tenantId !== null, fn ($query) => $query->forTenant($tenantId))
            ->when($employeeId !== null, fn ($query) => $query->where('employee_id', $employeeId))
            ->where('status', 'active')->where('check_in_at', '<=', $now->subHours(8))
            ->whereHas('events', fn ($query) => $query->where('event_type', 'check_in')->where('origin', 'personal'))
            ->with(['events' => fn ($query) => $query->where('event_type', 'check_in')])
            ->orderBy('tenant_id')->orderBy('id')->get();
        $processed = 0;

        foreach ($sessions as $session) {
            $timezone = (string) ($session->schedule_snapshot['timezone'] ?? 'UTC');
            $policy = $this->policies->effective(
                (int) $session->tenant_id,
                (int) $session->outlet_id,
                $now->setTimezone($timezone)->toDateString(),
            )['configuration'] ?? [];
            $hours = array_key_exists('auto_checkout_hours', $policy) ? $policy['auto_checkout_hours'] : 16;
            if ($hours === null || ! in_array((int) $hours, [8, 10, 12, 14, 16], true)) {
                continue;
            }
            $checkoutAt = CarbonImmutable::parse($session->check_in_at, 'UTC')->utc()->addHours((int) $hours);
            if ($checkoutAt->gt($now) || $this->hasLegalHold($session, $now)) {
                continue;
            }
            $processed++;
            if ($dryRun) {
                continue;
            }

            $owner = TenantMembership::query()->forTenant((int) $session->tenant_id)
                ->where('is_active', true)->whereNull('revoked_at')
                ->whereHas('roles', fn ($query) => $query->where('role', 'owner'))
                ->orderBy('id')->with('user')->first();
            if (! $owner || ! ($owner->user instanceof User)) {
                continue;
            }

            // One session that cannot be closed must never break the employee's
            // attendance page or stop the scheduled run for everyone else.
            try {
                $this->approvals->administrativeCorrection(
                    $owner,
                    $owner->user,
                    (int) $session->getKey(),
                    [
                        'effective_check_out_at' => $checkoutAt->toIso8601String(),
                        'reason' => 'Ditutup otomatis',
                    ],
                    'auto-checkout-session-'.$session->getKey(),
                );
            } catch (Throwable $exception) {
                $processed--;
                Log::warning('attendance.auto_close_failed', [
                    'tenant_id' => (int) $session->tenant_id,
                    'session_id' => (int) $session->getKey(),
                    'error' => $exception::class,
                ]);
            }
        }

        return $processed;
    }

    private function hasLegalHold(AttendanceSession $session, CarbonImmutable $now): bool
    {
        $evidenceIds = AttendanceEvidence::query()->forTenant((int) $session->tenant_id)
            ->where('attendance_session_id', $session->getKey())->pluck('id');

        foreach ($evidenceIds as $evidenceId) {
            if ($this->legalHolds->hasActiveHold((int) $session->tenant_id, (int) $evidenceId, Carbon::instance($now))) {
                return true;
            }
        }

        return false;
    }
}
