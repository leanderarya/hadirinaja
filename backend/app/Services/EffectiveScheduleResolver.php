<?php

namespace App\Services;

use App\Data\EffectiveScheduleResult;
use App\Models\Employee;
use App\Models\EmployeeOutletAssignment;
use App\Models\Outlet;
use App\Models\OutletAttendancePolicyVersion;
use App\Models\OutletCalendarException;
use App\Models\OutletCalendarVersion;
use App\Models\TenantAttendancePolicyVersion;
use App\Models\TenantHolidayReference;
use App\Support\SchedulingDefaults;
use Carbon\CarbonImmutable;
use DateTimeImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class EffectiveScheduleResolver
{
    public function resolve(
        int $tenantId,
        int $employeeId,
        string $workDate,
        ?int $outletContext = null,
        ?array $outletScopeIds = null,
    ): EffectiveScheduleResult {
        return $this->resolveWeek($tenantId, [$employeeId], $workDate, 1, $outletContext, $outletScopeIds)[0];
    }

    /**
     * Resolve a contiguous range with batched domain reads for schedule listings.
     *
     * @param  list<int>  $employeeIds
     * @return list<EffectiveScheduleResult>
     */
    public function resolveWeek(
        int $tenantId,
        array $employeeIds,
        string $startDate,
        int $days = 7,
        ?int $outletContext = null,
        ?array $outletScopeIds = null,
    ): array {
        if ($days < 1 || $days > 14) {
            throw ValidationException::withMessages(['days' => 'Rentang jadwal harus terdiri dari 1 sampai 14 hari.']);
        }

        $start = $this->date($startDate);
        $dates = [];

        for ($offset = 0; $offset < $days; $offset++) {
            $dates[] = $start->addDays($offset);
        }

        $employeeIds = array_values(array_unique(array_map('intval', $employeeIds)));

        if ($employeeIds === []) {
            return [];
        }

        $end = $dates[array_key_last($dates)];
        $firstDate = $start->toDateString();
        $lastDate = $end->toDateString();
        $employees = Employee::query()->forTenant($tenantId)->whereIn('id', $employeeIds)->get()->keyBy('id');
        $assignments = EmployeeOutletAssignment::query()->forTenant($tenantId)
            ->whereIn('employee_id', $employees->keys())
            ->where('effective_from', '<', $end->addDays(2)->endOfDay()->utc())
            ->where('effective_until', '>', $start->subDays(2)->startOfDay()->utc())
            ->get()->groupBy('employee_id');

        $plannerEntries = DB::table('schedule_entries as pe')
            ->join('schedule_weeks as pw', function ($join): void {
                $join->on('pw.tenant_id', '=', 'pe.tenant_id')->on('pw.published_revision_id', '=', 'pe.revision_id');
            })
            ->join('outlets as po', fn ($join) => $join->on('po.tenant_id', '=', 'pw.tenant_id')->on('po.id', '=', 'pw.outlet_id'))
            ->where('pe.tenant_id', $tenantId)->whereIn('pe.employee_id', $employeeIds)
            ->whereBetween('pe.work_date', [$firstDate, $lastDate])->whereNotNull('po.weekly_planner_start_on')
            ->whereColumn('pe.work_date', '>=', 'po.weekly_planner_start_on')
            ->when($outletScopeIds !== null, fn ($query) => $query->whereIn('pw.outlet_id', $outletScopeIds))
            ->select('pe.*', 'pw.id as week_id', 'pw.outlet_id')->get()
            ->groupBy(fn ($entry) => $entry->employee_id.'|'.$entry->work_date);
        $outletIds = collect([$outletContext])
            ->merge($outletScopeIds ?? [])
            ->merge($plannerEntries->flatten()->pluck('outlet_id'))
            ->filter()->map(fn ($id): int => (int) $id)->unique()->values();
        $outlets = Outlet::query()->forTenant($tenantId)->whereIn('id', $outletIds)->get()->keyBy('id');
        $calendarVersions = OutletCalendarVersion::query()->forTenant($tenantId)
            ->whereIn('outlet_id', $outletIds)->where('effective_from', '<=', $lastDate)
            ->orderBy('effective_from')->get()->groupBy('outlet_id');
        $calendarExceptions = OutletCalendarException::query()->forTenant($tenantId)
            ->whereIn('outlet_id', $outletIds)->whereBetween('calendar_date', [$firstDate, $lastDate])
            ->whereNull('superseded_at')->get()->groupBy(fn (OutletCalendarException $exception): string => $exception->outlet_id.'|'.$exception->calendar_date->toDateString());
        $tenantPolicies = TenantAttendancePolicyVersion::query()->forTenant($tenantId)
            ->where('effective_from', '<=', $lastDate)->orderBy('effective_from')->get();
        $outletPolicies = OutletAttendancePolicyVersion::query()->forTenant($tenantId)
            ->whereIn('outlet_id', $outletIds)->where('effective_from', '<=', $lastDate)
            ->orderBy('effective_from')->get()->groupBy('outlet_id');
        $holidays = TenantHolidayReference::query()->forTenant($tenantId)
            ->whereBetween('holiday_date', [$firstDate, $lastDate])->get()
            ->groupBy(fn (TenantHolidayReference $holiday): string => $holiday->holiday_date->toDateString());

        $context = compact(
            'tenantId', 'dates', 'employees', 'assignments', 'outlets',
            'calendarVersions', 'calendarExceptions', 'tenantPolicies', 'outletPolicies', 'holidays', 'outletContext', 'plannerEntries'
        );
        $results = [];

        foreach ($employees as $employee) {
            foreach ($dates as $date) {
                $results[] = $this->resolveFromContext($employee, $date, $context);
            }
        }

        return $results;
    }

    /** @param array<string, mixed> $context */
    private function resolveFromContext(Employee $employee, CarbonImmutable $date, array $context): EffectiveScheduleResult
    {
        $tenantId = (int) $context['tenantId'];
        $dateKey = $date->toDateString();
        $weekday = (int) $date->isoWeekday();
        $published = $context['plannerEntries']->get($employee->getKey().'|'.$dateKey) ?? collect();
        $plannerEntry = null;
        $conflicts = [];
        $provenance = ['source' => 'none', 'schedule_rule_id' => null, 'exception_id' => null, 'exception_revision' => null];
        $status = 'unscheduled';
        $outletId = null;

        $publishedWork = $published->where('status', 'work');
        if ($published->isNotEmpty()) {
            if ($publishedWork->count() > 1) {
                $status = 'unscheduled';
                $conflicts[] = 'contradictory_schedule_rules';
            } else {
                $plannerEntry = $publishedWork->first() ?? $published->firstWhere('outlet_id', $context['outletContext']) ?? $published->first();
                $status = $plannerEntry->status === 'work' ? 'scheduled' : $plannerEntry->status;
                $outletId = (int) $plannerEntry->outlet_id;
                $provenance = [
                    'source' => 'published_roster',
                    'schedule_rule_id' => null,
                    'exception_id' => null,
                    'exception_revision' => null,
                    'schedule_week_id' => (int) $plannerEntry->week_id,
                    'published_revision_id' => (int) $plannerEntry->revision_id,
                    'entry_id' => (int) $plannerEntry->id,
                ];
            }
        }

        $selectedOutlet = $context['outletContext'];

        if ($selectedOutlet !== null && $outletId !== null && $outletId !== (int) $selectedOutlet) {
            $status = 'unscheduled';
            $outletId = (int) $selectedOutlet;
            $plannerEntry = null;
            $conflicts = [];
            $provenance = ['source' => 'outlet_filter', 'schedule_rule_id' => null, 'exception_id' => null, 'exception_revision' => null];
        } elseif ($selectedOutlet !== null && $outletId === null && in_array($status, ['rest', 'unscheduled'], true)) {
            $outletId = (int) $selectedOutlet;
        }

        if ($status === 'unscheduled' && $outletId !== null && $published->isEmpty()) {
            $cutover = $context['outlets']->get($outletId)?->weekly_planner_start_on;
            if ($cutover !== null && $dateKey >= $cutover) {
                $provenance['source'] = 'planner_unpublished';
            }
        }
        $outlet = $outletId === null ? null : $context['outlets']->get($outletId);
        $calendar = $outletId === null ? null : $this->effectiveVersion($context['calendarVersions']->get($outletId) ?? collect(), $dateKey);
        $timezone = $calendar?->timezone ?? SchedulingDefaults::TIMEZONE;
        $shift = null;
        $scheduledStart = null;
        $scheduledEnd = null;
        $outletOperating = null;

        if ($plannerEntry !== null) {
            $snapshot = json_decode($plannerEntry->schedule_snapshot, true, flags: JSON_THROW_ON_ERROR);
            $provenance['published_calendar_version_id'] = $snapshot['calendar_version_id'];
            $timezone = $snapshot['timezone'];
            $shift = $snapshot['shift'];
            $scheduledStart = $snapshot['scheduled_start'];
            $scheduledEnd = $snapshot['scheduled_end'];
            if ($status === 'scheduled' && ! $this->hasAssignment($context['assignments']->get($employee->getKey()) ?? collect(), $outletId,
                new DateTimeImmutable($scheduledStart), new DateTimeImmutable($scheduledEnd))) {
                $conflicts[] = 'employee_not_assigned_to_outlet';
            }
        }

        if ($outlet !== null && $calendar !== null) {
            $operating = in_array($weekday, array_map('intval', $calendar->operating_weekdays), true);
            $dateException = $context['calendarExceptions']->get($outletId.'|'.$dateKey)?->first();

            if ($dateException instanceof OutletCalendarException) {
                $operating = $dateException->status === 'open';
                $provenance['calendar_exception_id'] = (int) $dateException->getKey();
                $provenance['calendar_exception_revision'] = (int) $dateException->revision;
            } else {
                $provenance['calendar_exception_id'] = null;
                $provenance['calendar_exception_revision'] = null;
            }

            $outletOperating = $operating;

            if ($status === 'scheduled' && ! $operating) {
                $conflicts[] = 'outlet_closed';
            }
        }

        $holidayRecords = $context['holidays']->get($dateKey) ?? collect();
        $holidayReferences = $holidayRecords->map(fn (TenantHolidayReference $holiday): array => [
            'id' => (int) $holiday->getKey(),
            'name' => $holiday->name,
            'region' => $holiday->region,
        ])->values()->all();
        $tenantPolicy = $this->effectiveVersion($context['tenantPolicies'], $dateKey);
        $outletPolicy = $outletId === null
            ? null
            : $this->effectiveVersion($context['outletPolicies']->get($outletId) ?? collect(), $dateKey);
        $policy = $tenantPolicy?->configuration;

        if ($policy !== null && $outletPolicy !== null) {
            $policy = array_replace_recursive($policy, $outletPolicy->overrides);
        }

        if ($policy === null) {
            $conflicts[] = 'attendance_policy_missing';
        }

        $provenance['calendar_version_id'] = $calendar ? (int) $calendar->getKey() : null;

        return new EffectiveScheduleResult(
            employeeId: (int) $employee->getKey(),
            tenantId: $tenantId,
            workDate: $dateKey,
            status: $status,
            outletId: $outletId,
            outletName: $outlet?->name,
            timezone: $timezone,
            shift: $shift,
            scheduledStart: $scheduledStart,
            scheduledEnd: $scheduledEnd,
            tenantPolicyVersionId: $tenantPolicy ? (int) $tenantPolicy->getKey() : null,
            outletPolicyVersionId: $outletPolicy ? (int) $outletPolicy->getKey() : null,
            policy: $policy,
            provenance: $provenance,
            holidayReferences: $holidayReferences,
            outletOperating: $outletOperating,
            conflicts: array_values(array_unique($conflicts)),
        );
    }

    private function hasAssignment($assignments, int $outletId, DateTimeImmutable $start, DateTimeImmutable $end): bool
    {
        return $assignments->contains(fn (EmployeeOutletAssignment $assignment): bool => (int) $assignment->outlet_id === $outletId
            && $assignment->effective_from->utc()->lessThanOrEqualTo($start->setTimezone(new \DateTimeZone('UTC')))
            && $assignment->effective_until->utc()->greaterThanOrEqualTo($end->setTimezone(new \DateTimeZone('UTC')))
        );
    }

    private function effectiveVersion($versions, string $date): mixed
    {
        return $versions->last(fn ($version): bool => $version->effective_from->toDateString() <= $date);
    }

    private function date(string $value): CarbonImmutable
    {
        $date = CarbonImmutable::createFromFormat('!Y-m-d', $value, 'UTC');

        if (! $date || $date->toDateString() !== $value) {
            throw ValidationException::withMessages(['work_date' => 'Tanggal kerja harus memakai format YYYY-MM-DD yang valid.']);
        }

        return $date;
    }
}
