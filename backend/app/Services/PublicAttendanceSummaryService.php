<?php

namespace App\Services;

use App\Models\Tenant;
use App\Support\SchedulingDefaults;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Computes cached, anonymous per-outlet attendance counts for the public widget endpoint.
 *
 * Uses set-based window queries so each active employee is counted in exactly one outlet
 * and the query count stays constant regardless of headcount.
 */
final class PublicAttendanceSummaryService
{
    public const CACHE_TTL_SECONDS = 60;

    public function resolveConfiguredTenantId(): ?int
    {
        $raw = config('public_attendance_summary.tenant_id');

        if (is_int($raw)) {
            return $raw > 0 ? $raw : null;
        }

        if (! is_string($raw)) {
            return null;
        }

        $trimmed = trim($raw);
        if ($trimmed === '' || ! ctype_digit($trimmed)) {
            return null;
        }

        $tenantId = (int) $trimmed;

        return $tenantId > 0 ? $tenantId : null;
    }

    /**
     * @return array{date: string, generated_at: string, outlets: list<array{name: string, total: int, present: int, working: int, finished: int}>}|null
     */
    public function summary(): ?array
    {
        $tenantId = $this->resolveConfiguredTenantId();
        if ($tenantId === null || ! Tenant::query()->whereKey($tenantId)->exists()) {
            return null;
        }

        $nowUtc = CarbonImmutable::now('UTC');
        $workDate = $nowUtc->setTimezone(SchedulingDefaults::TIMEZONE)->toDateString();
        $cacheKey = "public_attendance_summary:{$tenantId}:{$workDate}";

        /** @var array{date: string, generated_at: string, outlets: list<array{name: string, total: int, present: int, working: int, finished: int}>} */
        return Cache::remember(
            $cacheKey,
            self::CACHE_TTL_SECONDS,
            fn (): array => $this->compute($tenantId, $workDate, $nowUtc),
        );
    }

    /**
     * @return array{date: string, generated_at: string, outlets: list<array{name: string, total: int, present: int, working: int, finished: int}>}
     */
    private function compute(int $tenantId, string $workDate, CarbonImmutable $nowUtc): array
    {
        $outlets = DB::table('outlets')
            ->select(['id', 'name'])
            ->where('tenant_id', $tenantId)
            ->whereNull('archived_at')
            ->orderBy('name')
            ->orderBy('id')
            ->get();

        $counts = [];
        foreach ($outlets as $outlet) {
            $counts[(int) $outlet->id] = [
                'name' => (string) $outlet->name,
                'total' => 0,
                'present' => 0,
                'working' => 0,
                'finished' => 0,
            ];
        }

        $latestSessions = DB::select(
            'SELECT ranked.employee_id, ranked.outlet_id, ranked.check_out_at
             FROM (
                 SELECT
                     s.employee_id,
                     s.outlet_id,
                     s.check_out_at,
                     ROW_NUMBER() OVER (
                         PARTITION BY s.employee_id
                         ORDER BY s.check_in_at DESC, s.id DESC
                     ) AS rn
                 FROM attendance_sessions s
                 INNER JOIN employees e
                     ON e.tenant_id = s.tenant_id
                     AND e.id = s.employee_id
                     AND e.archived_at IS NULL
                 WHERE s.tenant_id = ?
                   AND s.work_date = ?
             ) ranked
             WHERE ranked.rn = 1',
            [$tenantId, $workDate],
        );

        $attendedEmployees = [];
        foreach ($latestSessions as $session) {
            $employeeId = (int) $session->employee_id;
            $outletId = (int) $session->outlet_id;
            $attendedEmployees[$employeeId] = true;

            if (! isset($counts[$outletId])) {
                continue;
            }

            $counts[$outletId]['total']++;
            $counts[$outletId]['present']++;
            if ($session->check_out_at === null) {
                $counts[$outletId]['working']++;
            }
        }

        $atUtc = $nowUtc->format('Y-m-d H:i:s');
        $homeAssignments = DB::select(
            'SELECT ranked.employee_id, ranked.outlet_id
             FROM (
                 SELECT
                     a.employee_id,
                     a.outlet_id,
                     ROW_NUMBER() OVER (
                         PARTITION BY a.employee_id
                         ORDER BY a.effective_from DESC, a.id DESC
                     ) AS rn
                 FROM employee_outlet_assignments a
                 INNER JOIN employees e
                     ON e.tenant_id = a.tenant_id
                     AND e.id = a.employee_id
                     AND e.archived_at IS NULL
                 WHERE a.tenant_id = ?
                   AND a.effective_from <= ?
                   AND a.effective_until > ?
             ) ranked
             WHERE ranked.rn = 1',
            [$tenantId, $atUtc, $atUtc],
        );

        foreach ($homeAssignments as $assignment) {
            $employeeId = (int) $assignment->employee_id;
            if (isset($attendedEmployees[$employeeId])) {
                continue;
            }

            $outletId = (int) $assignment->outlet_id;
            if (! isset($counts[$outletId])) {
                continue;
            }

            $counts[$outletId]['total']++;
        }

        $result = [];
        foreach ($counts as $row) {
            $row['finished'] = $row['present'] - $row['working'];
            $result[] = $row;
        }

        return [
            'date' => $workDate,
            'generated_at' => $nowUtc->format('Y-m-d\TH:i:s\Z'),
            'outlets' => $result,
        ];
    }
}
