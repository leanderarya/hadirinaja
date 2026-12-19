<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\TenantRole;
use App\Http\Controllers\Controller;
use App\Models\AttendanceSession;
use App\Models\BusinessUnit;
use App\Models\Employee;
use App\Models\EmployeeOutletAssignment;
use App\Models\EmployeeUserLink;
use App\Models\Outlet;
use App\Models\OutletAttendancePolicyVersion;
use App\Models\OutletCalendarException;
use App\Models\OutletCalendarVersion;
use App\Models\ShiftTemplate;
use App\Models\ShiftTemplateVersion;
use App\Models\Tenant;
use App\Models\TenantAttendancePolicyVersion;
use App\Models\TenantHolidayReference;
use App\Models\TenantMembership;
use App\Models\User;
use App\Services\AttendancePolicyService;
use App\Services\EffectiveScheduleResolver;
use App\Services\LocalTimeResolver;
use App\Services\OutletCalendarService;
use App\Services\PlannerStaffingService;
use App\Services\SchedulingChangeRecorder;
use App\Services\ShiftTemplateService;
use App\Services\TenantAuthorization;
use App\Support\SchedulingDefaults;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class SchedulingController extends Controller
{
    public function __construct(
        private readonly TenantAuthorization $authorization,
        private readonly AttendancePolicyService $policies,
        private readonly ShiftTemplateService $shifts,
        private readonly OutletCalendarService $calendars,
        private readonly EffectiveScheduleResolver $resolver,
        private readonly LocalTimeResolver $localTime,
        private readonly PlannerStaffingService $staffing,
        private readonly SchedulingChangeRecorder $changes,
    ) {}

    public function context(Request $request): JsonResponse
    {
        $membership = $this->activeMembership($request);
        $tenantId = (int) $membership->tenant_id;
        /** @var User $user */
        $user = $request->user();
        $owner = $this->authorization->isOwner($membership);
        $supervisor = $this->authorization->hasRole($membership, TenantRole::Supervisor);
        $manager = $owner || $supervisor;
        $units = $this->authorization->businessUnitsFor($user, $tenantId);
        $outlets = $this->authorization->outletsFor($user, $tenantId);
        $employeeId = $this->linkedEmployeeId($membership);

        if ($owner) {
            $employees = Employee::query()->forTenant($tenantId)->whereNull('archived_at')->whereNull('identity_deleted_at')->orderBy('name')->get();
        } elseif ($supervisor) {
            $outletIds = $membership->supervisorScopes()->where('tenant_id', $tenantId)->pluck('outlet_id');
            $employeeIds = EmployeeOutletAssignment::query()->forTenant($tenantId)->whereIn('outlet_id', $outletIds)->distinct()->pluck('employee_id');
            $employees = Employee::query()->forTenant($tenantId)->whereIn('id', $employeeIds->unique())->whereNull('archived_at')->whereNull('identity_deleted_at')->orderBy('name')->get();
        } else {
            $employees = $employeeId === null ? collect() : Employee::query()->forTenant($tenantId)->whereKey($employeeId)->get();
        }

        $shiftTemplates = $manager ? ShiftTemplate::query()->forTenant($tenantId)->whereNull('archived_at')
            ->with(['versions' => fn ($query) => $query->orderBy('revision')])
            ->orderBy('name')->get()->map(fn (ShiftTemplate $template): array => $this->templateData($template))->values() : collect();

        return response()->json([
            'tenant' => ['id' => $tenantId, 'name' => $membership->tenant->name],
            'user' => ['id' => (int) $user->getKey(), 'name' => $user->name],
            'roles' => $membership->roles()->pluck('role')->map(fn ($role): string => $role instanceof TenantRole ? $role->value : (string) $role)->values(),
            'capabilities' => [
                'manage_schedules' => $manager,
                'manage_policies' => $owner,
                'manage_templates' => $owner,
                'manage_calendars' => $owner,
                'read_personal_schedule' => $employeeId !== null,
            ],
            'employee_id' => $employeeId,
            'business_units' => $units->map(fn (BusinessUnit $unit): array => ['id' => (int) $unit->getKey(), 'name' => $unit->name])->values(),
            'outlets' => $outlets->map(fn (Outlet $outlet): array => [
                'id' => (int) $outlet->getKey(),
                'name' => $outlet->name,
                'business_unit_id' => (int) $outlet->business_unit_id,
            ])->values(),
            'employees' => $employees->map(fn (Employee $employee): array => ['id' => (int) $employee->getKey(), 'name' => $employee->name])->values(),
            'shift_templates' => $shiftTemplates,
        ]);
    }

    public function health(Request $request): JsonResponse
    {
        $membership = $this->activeMembership($request);
        $this->requireManager($membership);
        $tenantId = (int) $membership->tenant_id;
        /** @var User $user */
        $user = $request->user();
        $outlets = $this->authorization->outletsFor($user, $tenantId);

        $nowLocal = CarbonImmutable::now(SchedulingDefaults::TIMEZONE);
        $thisWeekMonday = $nowLocal->startOfWeek(CarbonInterface::MONDAY);
        $nextWeekMonday = $thisWeekMonday->addWeek();
        $thisWeekStart = $thisWeekMonday->toDateString();
        $thisWeekEnd = $thisWeekMonday->addDays(6)->toDateString();
        $nextWeekStart = $nextWeekMonday->toDateString();
        $nextWeekEnd = $nextWeekMonday->addDays(6)->toDateString();

        if ($outlets->isEmpty()) {
            return response()->json([
                'generated_at' => CarbonImmutable::now('UTC')->toIso8601String(),
                'timezone' => SchedulingDefaults::TIMEZONE,
                'outlets' => [],
            ]);
        }

        $outletIds = $outlets->pluck('id')->map(fn ($id): int => (int) $id)->all();
        $weeks = DB::table('schedule_weeks')
            ->where('tenant_id', $tenantId)
            ->whereIn('outlet_id', $outletIds)
            ->whereIn('week_start', [$thisWeekStart, $nextWeekStart])
            ->get()
            ->keyBy(fn (object $week): string => $week->outlet_id.'|'.$week->week_start);

        $revisionIds = $weeks->flatMap(fn (object $week): array => array_filter([
            $week->draft_revision_id,
            $week->published_revision_id,
        ]))->unique()->values()->all();

        $entriesByRevision = $revisionIds === []
            ? collect()
            : DB::table('schedule_entries')
                ->where('tenant_id', $tenantId)
                ->whereIn('revision_id', $revisionIds)
                ->orderBy('employee_id')
                ->orderBy('work_date')
                ->get(['revision_id', 'employee_id', 'work_date', 'status', 'shift_template_version_id'])
                ->groupBy('revision_id');

        $calendarsByOutlet = OutletCalendarVersion::query()
            ->forTenant($tenantId)
            ->whereIn('outlet_id', $outletIds)
            ->where('effective_from', '<=', $nextWeekEnd)
            ->orderBy('effective_from')
            ->get()
            ->groupBy('outlet_id');

        $rangeFromUtc = CarbonImmutable::parse($thisWeekStart, SchedulingDefaults::TIMEZONE)->subDay()->utc();
        $rangeUntilUtc = CarbonImmutable::parse($nextWeekEnd, SchedulingDefaults::TIMEZONE)->addDays(2)->utc();

        $assignments = EmployeeOutletAssignment::query()
            ->forTenant($tenantId)
            ->whereIn('outlet_id', $outletIds)
            ->where('effective_from', '<', $rangeUntilUtc)
            ->where('effective_until', '>', $rangeFromUtc)
            ->whereHas('employee', fn ($query) => $query->whereNull('archived_at')->whereNull('identity_deleted_at'))
            ->with(['employee' => fn ($query) => $query->select(['id', 'name'])])
            ->get()
            ->groupBy('outlet_id');

        $unscheduledSessionCounts = AttendanceSession::query()
            ->forTenant($tenantId)
            ->whereIn('outlet_id', $outletIds)
            ->whereBetween('work_date', [$thisWeekStart, $thisWeekEnd])
            ->where('schedule_snapshot->status', 'unscheduled')
            ->selectRaw('outlet_id, COUNT(*) as session_count')
            ->groupBy('outlet_id')
            ->pluck('session_count', 'outlet_id');

        $allDates = [];
        for ($offset = 0; $offset < 14; $offset++) {
            $allDates[] = $thisWeekMonday->addDays($offset)->toDateString();
        }

        $outletsPayload = $outlets->map(function (Outlet $outlet) use (
            $weeks,
            $entriesByRevision,
            $calendarsByOutlet,
            $assignments,
            $unscheduledSessionCounts,
            $thisWeekStart,
            $nextWeekStart,
            $allDates,
        ): array {
            $outletId = (int) $outlet->getKey();
            $thisWeek = $weeks->get($outletId.'|'.$thisWeekStart);
            $nextWeek = $weeks->get($outletId.'|'.$nextWeekStart);
            $nextRevisionId = $nextWeek?->draft_revision_id ?? $nextWeek?->published_revision_id;
            $nextEntries = $nextRevisionId
                ? ($entriesByRevision->get($nextRevisionId) ?? collect())->map(fn (object $entry): array => (array) $entry)->all()
                : [];
            $nextReport = $this->staffing->report(
                $this->normalizedMinStaff($outlet->planner_min_staff),
                $nextEntries,
                $nextWeekStart,
                (int) ($nextWeek->lock_version ?? 0),
                $nextRevisionId,
            );

            $unscheduledEmployees = [];
            if ($outlet->weekly_planner_start_on !== null) {
                $outletCalendars = $calendarsByOutlet->get($outletId) ?? collect();
                $outletAssignments = ($assignments->get($outletId) ?? collect())->groupBy('employee_id');

                $publishedByWeek = [
                    $thisWeekStart => $thisWeek?->published_revision_id,
                    $nextWeekStart => $nextWeek?->published_revision_id,
                ];
                $publishedEntryLookup = [];
                foreach ($publishedByWeek as $weekKey => $publishedRevisionId) {
                    if ($publishedRevisionId === null) {
                        continue;
                    }
                    foreach ($entriesByRevision->get($publishedRevisionId) ?? collect() as $entry) {
                        $publishedEntryLookup[$weekKey][$entry->employee_id.'|'.$entry->work_date] = true;
                    }
                }

                if ($publishedEntryLookup !== [] || array_filter($publishedByWeek) !== []) {
                    $dayBounds = [];
                    foreach ($allDates as $date) {
                        $weekKey = $date < $nextWeekStart ? $thisWeekStart : $nextWeekStart;
                        if ($publishedByWeek[$weekKey] === null || $date < $outlet->weekly_planner_start_on) {
                            continue;
                        }
                        $nextDate = CarbonImmutable::parse($date)->addDay()->toDateString();
                        $timezone = $outletCalendars->last(fn (OutletCalendarVersion $version): bool => $version->effective_from->toDateString() <= $date)?->timezone
                            ?? SchedulingDefaults::TIMEZONE;
                        $dayBounds[$date] = [
                            'week' => $weekKey,
                            'start' => $this->localTime->instant($date, '00:00:00', $timezone)->setTimezone(new \DateTimeZone('UTC')),
                            'end' => $this->localTime->instant($nextDate, '00:00:00', $timezone)->setTimezone(new \DateTimeZone('UTC')),
                        ];
                    }

                    foreach ($outletAssignments as $employeeId => $employeeAssignments) {
                        $employee = $employeeAssignments->first()?->employee;
                        if (! $employee) {
                            continue;
                        }
                        $missingDates = [];
                        foreach ($dayBounds as $date => $bounds) {
                            $covered = $employeeAssignments->contains(
                                fn (EmployeeOutletAssignment $assignment): bool => $assignment->effective_from->utc() < $bounds['end']
                                    && $assignment->effective_until->utc() > $bounds['start'],
                            );
                            if ($covered && ! isset($publishedEntryLookup[$bounds['week']][$employeeId.'|'.$date])) {
                                $missingDates[] = $date;
                            }
                        }
                        if ($missingDates !== []) {
                            $unscheduledEmployees[] = [
                                'employee_id' => (int) $employeeId,
                                'name' => $employee->name,
                                'dates' => $missingDates,
                            ];
                        }
                    }

                    usort($unscheduledEmployees, static fn (array $a, array $b): int => strcmp($a['name'], $b['name']) ?: ($a['employee_id'] <=> $b['employee_id']));
                }
            }

            return [
                'outlet_id' => $outletId,
                'name' => $outlet->name,
                'active' => $outlet->weekly_planner_start_on !== null,
                'planner_start_on' => $outlet->weekly_planner_start_on,
                'this_week' => [
                    'week_start' => $thisWeekStart,
                    'status' => $this->weekStatus($thisWeek),
                ],
                'next_week' => [
                    'week_start' => $nextWeekStart,
                    'status' => $this->weekStatus($nextWeek),
                    'deficits' => $nextReport['deficits'],
                ],
                'unscheduled_employees' => $unscheduledEmployees,
                'unscheduled_sessions_this_week' => (int) ($unscheduledSessionCounts->get($outletId) ?? 0),
            ];
        })->values()->all();

        return response()->json([
            'generated_at' => CarbonImmutable::now('UTC')->toIso8601String(),
            'timezone' => SchedulingDefaults::TIMEZONE,
            'outlets' => $outletsPayload,
        ]);
    }

    public function week(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'week_start' => ['required', 'date_format:Y-m-d'],
            'outlet_id' => ['required', 'integer', 'min:1'],
        ]);
        $membership = $this->activeMembership($request);
        $tenantId = (int) $membership->tenant_id;
        $outlet = $this->tenantOutlet($tenantId, (int) $validated['outlet_id']);
        $this->requireManager($membership);
        $this->requireOutletScope($membership, $outlet);
        $date = CarbonImmutable::createFromFormat('!Y-m-d', $validated['week_start'], 'UTC');

        if (! $date || $date->toDateString() !== $validated['week_start']) {
            return response()->json(['message' => 'Tanggal awal minggu tidak valid.'], 422);
        }

        $timezone = $this->timezoneAt($tenantId, (int) $outlet->getKey(), $date->toDateString());
        $start = $this->localTime->instant($date->toDateString(), '00:00:00', $timezone)->setTimezone(new \DateTimeZone('UTC'));
        $end = $this->localTime->instant($date->addDays(7)->toDateString(), '00:00:00', $timezone)->setTimezone(new \DateTimeZone('UTC'));
        $assignedEmployeeIds = EmployeeOutletAssignment::query()->forTenant($tenantId)
            ->where('outlet_id', $outlet->getKey())
            ->where('effective_from', '<', $end)->where('effective_until', '>', $start)
            ->distinct()->pluck('employee_id');
        $plannerEmployeeIds = DB::table('schedule_entries as pe')
            ->join('schedule_weeks as pw', fn ($join) => $join->on('pw.tenant_id', '=', 'pe.tenant_id')->on('pw.published_revision_id', '=', 'pe.revision_id'))
            ->where('pe.tenant_id', $tenantId)
            ->where('pw.outlet_id', $outlet->getKey())
            ->whereBetween('pe.work_date', [$date->toDateString(), $date->addDays(6)->toDateString()])
            ->distinct()
            ->pluck('pe.employee_id');
        $employeeIds = $assignedEmployeeIds->merge($plannerEmployeeIds)->unique()->map(fn ($id): int => (int) $id)->values();
        $employees = Employee::query()->forTenant($tenantId)->whereIn('id', $employeeIds)->orderBy('name')->get()->keyBy('id');
        $resolved = $this->resolver->resolveWeek($tenantId, $employeeIds->all(), $date->toDateString(), 7, (int) $outlet->getKey());
        $daysByEmployee = collect($resolved)->groupBy('employeeId');

        return response()->json([
            'week_start' => $date->toDateString(),
            'week_end' => $date->addDays(6)->toDateString(),
            'timezone' => $timezone,
            'outlet' => ['id' => (int) $outlet->getKey(), 'name' => $outlet->name, 'business_unit_id' => (int) $outlet->business_unit_id],
            'days' => collect(range(0, 6))->map(fn (int $offset): string => $date->addDays($offset)->toDateString())->values(),
            'employees' => $employees->map(fn (Employee $employee): array => [
                'id' => (int) $employee->getKey(),
                'name' => $employee->name,
                'days' => ($daysByEmployee->get($employee->getKey()) ?? collect())->map->toArray()->values(),
            ])->values(),
        ]);
    }

    public function personalWeek(Request $request): JsonResponse
    {
        $validated = $request->validate(['week_start' => ['required', 'date_format:Y-m-d']]);
        $membership = $this->activeMembership($request);
        $employeeId = $this->linkedEmployeeId($membership);

        if ($employeeId === null) {
            throw new AuthorizationException('Akun ini tidak terhubung ke identitas karyawan.');
        }

        $date = CarbonImmutable::createFromFormat('!Y-m-d', $validated['week_start'], 'UTC');
        if (! $date || $date->toDateString() !== $validated['week_start']) {
            return response()->json(['message' => 'Tanggal awal minggu tidak valid.'], 422);
        }

        $resolved = $this->resolver->resolveWeek((int) $membership->tenant_id, [$employeeId], $date->toDateString());

        return response()->json([
            'week_start' => $date->toDateString(),
            'server_time' => CarbonImmutable::now('UTC')->toIso8601String(),
            'days' => array_map(fn ($item): array => $item->toArray(), $resolved),
        ]);
    }

    public function policy(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'outlet_id' => ['nullable', 'integer', 'min:1'],
            'effective_date' => ['nullable', 'date_format:Y-m-d'],
        ]);
        $membership = $this->activeMembership($request);
        $tenantId = (int) $membership->tenant_id;
        $owner = $this->authorization->isOwner($membership);
        $outletId = isset($validated['outlet_id']) ? (int) $validated['outlet_id'] : null;

        if ($outletId !== null) {
            $outlet = $this->tenantOutlet($tenantId, $outletId);
            $this->requireManager($membership);
            $this->requireOutletScope($membership, $outlet);
        } elseif (! $owner) {
            throw new AuthorizationException('Pilih outlet yang termasuk cakupan akses Anda.');
        }

        $date = $validated['effective_date'] ?? CarbonImmutable::today('UTC')->toDateString();
        $result = $this->policies->effective($tenantId, $outletId, $date);
        $history = null;
        if ($owner) {
            $tenantVersions = TenantAttendancePolicyVersion::query()->forTenant($tenantId)->orderBy('effective_from')->get();
            $outletVersions = $outletId === null ? collect() : OutletAttendancePolicyVersion::query()->forTenant($tenantId)
                ->where('outlet_id', $outletId)->orderBy('effective_from')->get();
            $actorNames = $this->policyActorNames(
                $tenantVersions->pluck('actor_user_id')
                    ->merge($outletVersions->pluck('actor_user_id'))
                    ->filter()
                    ->map(fn ($id): int => (int) $id)
                    ->unique()
                    ->values()
                    ->all(),
            );
            $history = [
                'tenant_versions' => $tenantVersions
                    ->map(fn (TenantAttendancePolicyVersion $version): array => [
                        'id' => (int) $version->getKey(), 'effective_from' => $version->effective_from->toDateString(),
                        'configuration' => $version->configuration, 'actor_user_id' => $version->actor_user_id,
                        'actor_name' => $actorNames[(int) $version->actor_user_id] ?? null,
                        'reason' => $version->reason,
                    ])->values(),
                'outlet_versions' => $outletVersions
                    ->map(fn (OutletAttendancePolicyVersion $version): array => [
                        'id' => (int) $version->getKey(), 'effective_from' => $version->effective_from->toDateString(),
                        'overrides' => $version->overrides, 'actor_user_id' => $version->actor_user_id,
                        'actor_name' => $actorNames[(int) $version->actor_user_id] ?? null,
                        'reason' => $version->reason,
                    ])->values(),
            ];
        }

        return response()->json(['effective_date' => $date, 'effective' => $result, 'history' => $history]);
    }

    /**
     * Names for the policy-history actors, batched into one query.
     *
     * @param  list<int>  $userIds
     * @return array<int, string>
     */
    private function policyActorNames(array $userIds): array
    {
        if ($userIds === []) {
            return [];
        }

        return User::query()->whereIn('id', $userIds)->pluck('name', 'id')
            ->mapWithKeys(fn (string $name, int|string $id): array => [(int) $id => $name])
            ->all();
    }

    public function createTenantPolicy(Request $request): JsonResponse
    {
        $this->authorization->requireOwner($this->activeMembership($request));
        $validated = $request->validate([
            'effective_from' => ['required', 'date_format:Y-m-d'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
            'revise_existing' => ['sometimes', 'boolean'],
            'configuration' => ['required', 'array:late_tolerance_minutes,check_in_window,attendance_mode,personal_location_validation,retroactive_request_limit_days,operational_review,require_personal_photo,auto_checkout_hours,planner_weekend_starts_on,planner_shift_profile'],
            'configuration.require_personal_photo' => ['sometimes', 'boolean:strict'],
            'configuration.auto_checkout_hours' => ['sometimes', 'nullable', 'integer', Rule::in([8, 10, 12, 14, 16])],
            'configuration.planner_weekend_starts_on' => ['sometimes', 'integer:strict', Rule::in([5, 6])],
            'configuration.planner_shift_profile' => ['sometimes', Rule::in(['standard', 'cepat_kopi'])],
            'configuration.late_tolerance_minutes' => ['required', 'integer', 'min:0', 'max:180'],
            'configuration.check_in_window' => ['required', 'array:early_minutes,late_minutes'],
            'configuration.check_in_window.early_minutes' => ['required', 'integer', 'min:0', 'max:360'],
            'configuration.check_in_window.late_minutes' => ['required', 'integer', 'min:0', 'max:360'],
            'configuration.attendance_mode' => ['required', Rule::in(['kiosk', 'personal', 'hybrid'])],
            'configuration.personal_location_validation' => ['required', 'array:required,radius_meters,latitude,longitude,max_accuracy_meters'],
            'configuration.personal_location_validation.required' => ['required', 'accepted'],
            'configuration.personal_location_validation.radius_meters' => ['required', 'integer', 'min:'.SchedulingDefaults::MIN_GEOFENCE_METERS, 'max:5000'],
            'configuration.personal_location_validation.latitude' => ['nullable', 'numeric', 'between:-90,90'],
            'configuration.personal_location_validation.longitude' => ['nullable', 'numeric', 'between:-180,180'],
            'configuration.personal_location_validation.max_accuracy_meters' => ['sometimes', 'integer', 'min:'.SchedulingDefaults::MIN_MAX_ACCURACY_METERS, 'max:'.SchedulingDefaults::MAX_MAX_ACCURACY_METERS],
            'configuration.retroactive_request_limit_days' => ['required', 'integer', 'min:0', 'max:30'],
            'configuration.operational_review' => ['required', 'array:schedule_change_reason_required,minimum_notice_hours'],
            'configuration.operational_review.schedule_change_reason_required' => ['required', 'accepted'],
            'configuration.operational_review.minimum_notice_hours' => ['required', 'integer', 'min:0', 'max:168'],
        ], $this->acceptedMessages('configuration'));
        $actor = $this->activeMembership($request);
        $previous = $this->policies->effective((int) $actor->tenant_id, null, $validated['effective_from'])['configuration'] ?? [];
        if ($validated['configuration']['attendance_mode'] !== 'personal' && ! (bool) config('features.kiosk_enabled')) {
            throw ValidationException::withMessages(['configuration.attendance_mode' => 'Mode kiosk belum tersedia.']);
        }
        foreach (['require_personal_photo', 'auto_checkout_hours', 'planner_weekend_starts_on', 'planner_shift_profile'] as $key) {
            if (! array_key_exists($key, $validated['configuration']) && array_key_exists($key, $previous)) {
                $validated['configuration'][$key] = $previous[$key];
            }
        }
        // Coordinates belong to each Outlet. The organization rule only needs its own
        // point when an active Outlet has none to fall back on.
        $this->assertGeofenceCoordinatePair(
            $validated['configuration']['personal_location_validation'],
            'configuration.personal_location_validation',
            'kiosk',
        );
        $this->assertOutletsCanLocatePersonalAttendance(
            $actor,
            $validated['configuration'],
            $validated['effective_from'],
        );
        $version = ($validated['revise_existing'] ?? false)
            ? $this->policies->reviseTenantVersion($actor, $validated['effective_from'], $validated['configuration'], $validated['reason'])
            : $this->policies->createTenantVersion($actor, $validated['effective_from'], $validated['configuration'], $validated['reason']);

        return response()->json(['version' => ['id' => (int) $version->getKey(), 'effective_from' => $version->effective_from->toDateString(), 'revised' => (bool) ($validated['revise_existing'] ?? false)]], 201);
    }

    public function createOutletPolicy(Request $request, int $outlet): JsonResponse
    {
        $this->authorization->requireOwner($this->activeMembership($request));
        $validated = $request->validate([
            'effective_from' => ['required', 'date_format:Y-m-d'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
            'revise_existing' => ['sometimes', 'boolean'],
            'overrides' => ['required', 'array:late_tolerance_minutes,check_in_window,attendance_mode,personal_location_validation,retroactive_request_limit_days,operational_review,require_personal_photo,auto_checkout_hours'],
            'overrides.late_tolerance_minutes' => ['sometimes', 'integer', 'min:0', 'max:180'],
            'overrides.check_in_window' => ['sometimes', 'array:early_minutes,late_minutes'],
            'overrides.check_in_window.early_minutes' => ['sometimes', 'integer', 'min:0', 'max:360'],
            'overrides.check_in_window.late_minutes' => ['sometimes', 'integer', 'min:0', 'max:360'],
            'overrides.attendance_mode' => ['sometimes', Rule::in(['kiosk', 'personal', 'hybrid'])],
            'overrides.require_personal_photo' => ['sometimes', 'boolean:strict'],
            'overrides.auto_checkout_hours' => ['sometimes', 'nullable', 'integer', Rule::in([8, 10, 12, 14, 16])],
            'overrides.personal_location_validation' => ['sometimes', 'array:required,radius_meters,latitude,longitude,max_accuracy_meters'],
            'overrides.personal_location_validation.required' => ['sometimes', 'accepted'],
            'overrides.personal_location_validation.radius_meters' => ['sometimes', 'integer', 'min:'.SchedulingDefaults::MIN_GEOFENCE_METERS, 'max:5000'],
            'overrides.personal_location_validation.latitude' => ['sometimes', 'nullable', 'numeric', 'between:-90,90'],
            'overrides.personal_location_validation.longitude' => ['sometimes', 'nullable', 'numeric', 'between:-180,180'],
            'overrides.personal_location_validation.max_accuracy_meters' => ['sometimes', 'integer', 'min:'.SchedulingDefaults::MIN_MAX_ACCURACY_METERS, 'max:'.SchedulingDefaults::MAX_MAX_ACCURACY_METERS],
            'overrides.retroactive_request_limit_days' => ['sometimes', 'integer', 'min:0', 'max:30'],
            'overrides.operational_review' => ['sometimes', 'array:schedule_change_reason_required,minimum_notice_hours'],
            'overrides.operational_review.schedule_change_reason_required' => ['sometimes', 'accepted'],
            'overrides.operational_review.minimum_notice_hours' => ['sometimes', 'integer', 'min:0', 'max:168'],
        ], $this->acceptedMessages('overrides'));
        if (($validated['overrides']['attendance_mode'] ?? null) !== null
            && $validated['overrides']['attendance_mode'] !== 'personal'
            && ! (bool) config('features.kiosk_enabled')) {
            throw ValidationException::withMessages(['overrides.attendance_mode' => 'Mode kiosk belum tersedia.']);
        }

        if (isset($validated['overrides']['personal_location_validation'])) {
            $this->assertGeofenceCoordinatePair(
                $validated['overrides']['personal_location_validation'],
                'overrides.personal_location_validation',
                $this->resolvedModeForOutlet(
                    $this->activeMembership($request),
                    $this->outletReference($outlet),
                    $validated['overrides'],
                    $validated['effective_from'],
                ),
            );
        }

        $version = ($validated['revise_existing'] ?? false)
            ? $this->policies->reviseOutletVersion(
                $this->activeMembership($request), $this->outletReference($outlet),
                $validated['effective_from'], $validated['overrides'], $validated['reason'],
            )
            : $this->policies->createOutletVersion(
                $this->activeMembership($request), $this->outletReference($outlet),
                $validated['effective_from'], $validated['overrides'], $validated['reason'],
            );

        return response()->json(['version' => ['id' => (int) $version->getKey(), 'effective_from' => $version->effective_from->toDateString()]], 201);
    }

    public function updateMinStaff(Request $request, int $outlet): JsonResponse
    {
        $actor = $this->authorization->requireOwner($this->activeMembership($request));
        $tenantId = (int) $actor->tenant_id;

        $input = $request->all();
        if (isset($input['reason']) && is_string($input['reason'])) {
            $input['reason'] = trim($input['reason']);
        }

        $validated = Validator::make($input, [
            'min_staff' => ['present', 'nullable', 'array:1,2,3,4,5,6,7'],
            'min_staff.*' => ['nullable', 'integer', 'min:0'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
        ])->validate();

        $normalized = $this->normalizedMinStaff($validated['min_staff']);

        $result = DB::transaction(function () use ($actor, $tenantId, $outlet, $normalized, $validated): array {
            Tenant::query()->whereKey($tenantId)->lockForUpdate()->firstOrFail();
            $lockedOutlet = Outlet::query()
                ->forTenant($tenantId)
                ->whereKey($outlet)
                ->whereNull('archived_at')
                ->lockForUpdate()
                ->first();
            abort_unless($lockedOutlet !== null, 404, 'Outlet tidak tersedia.');

            $previous = $this->normalizedMinStaff($lockedOutlet->planner_min_staff);
            $lockedOutlet->forceFill(['planner_min_staff' => $normalized])->save();

            $this->changes->record(
                $tenantId,
                'outlet_min_staff',
                (int) $lockedOutlet->getKey(),
                'updated',
                (int) $actor->user_id,
                $validated['reason'],
                ['min_staff' => $previous],
                ['min_staff' => $normalized],
            );

            return [
                'outlet_id' => (int) $lockedOutlet->getKey(),
                'min_staff' => $normalized,
            ];
        });

        return response()->json($result);
    }

    public function shifts(Request $request): JsonResponse
    {
        $membership = $this->activeMembership($request);
        $this->requireManager($membership);
        $includeArchived = $request->boolean('include_archived');
        $templates = ShiftTemplate::query()->forTenant((int) $membership->tenant_id)
            ->when(! $includeArchived, fn ($query) => $query->whereNull('archived_at'))
            ->with(['versions' => fn ($query) => $query->orderBy('revision')])
            ->orderBy('name')->get()->map(fn (ShiftTemplate $template): array => $this->templateData($template))->values();

        return response()->json(['shift_templates' => $templates]);
    }

    public function createShift(Request $request): JsonResponse
    {
        $this->authorization->requireOwner($this->activeMembership($request));
        $validated = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'start_time' => ['required', 'date_format:H:i'],
            'end_time' => ['required', 'date_format:H:i'],
            'crosses_midnight' => ['required', 'boolean'],
            'effective_from' => ['required', 'date_format:Y-m-d'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
        ]);
        $template = $this->shifts->create(
            $this->activeMembership($request), trim($validated['name']), $validated['start_time'].':00',
            $validated['end_time'].':00', (bool) $validated['crosses_midnight'],
            $validated['effective_from'], $validated['reason'],
        );

        return response()->json(['shift_template' => $this->templateData($template)], 201);
    }

    public function renameShift(Request $request, int $template): JsonResponse
    {
        $actor = $this->authorization->requireOwner($this->activeMembership($request));
        $input = $request->all();
        if (isset($input['name']) && is_string($input['name'])) {
            $input['name'] = trim($input['name']);
        }
        if (isset($input['reason']) && is_string($input['reason'])) {
            $input['reason'] = trim($input['reason']);
        }

        $validated = Validator::make($input, [
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
        ])->validate();

        $renamed = $this->shifts->rename($actor, $template, $validated['name'], $validated['reason']);

        return response()->json(['shift_template' => $this->templateData($renamed)]);
    }

    public function archiveShift(Request $request, int $template): JsonResponse
    {
        $actor = $this->authorization->requireOwner($this->activeMembership($request));
        $input = $request->all();
        if (isset($input['reason']) && is_string($input['reason'])) {
            $input['reason'] = trim($input['reason']);
        }

        $validated = Validator::make($input, [
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
        ])->validate();

        $archived = $this->shifts->archive($actor, $template, $validated['reason']);

        return response()->json(['shift_template' => $this->templateData($archived)]);
    }

    public function reviseShift(Request $request, int $template): JsonResponse
    {
        $this->authorization->requireOwner($this->activeMembership($request));
        $validated = $request->validate([
            'start_time' => ['required', 'date_format:H:i'],
            'end_time' => ['required', 'date_format:H:i'],
            'crosses_midnight' => ['required', 'boolean'],
            'effective_from' => ['required', 'date_format:Y-m-d'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
        ]);
        $version = $this->shifts->revise(
            $this->activeMembership($request), $template, $validated['start_time'].':00',
            $validated['end_time'].':00', (bool) $validated['crosses_midnight'],
            $validated['effective_from'], $validated['reason'],
        );

        return response()->json(['version' => $this->versionData($version->load('template'))], 201);
    }

    public function calendar(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'outlet_id' => ['required', 'integer', 'min:1'],
            'start_date' => ['required', 'date_format:Y-m-d'],
            'days' => ['nullable', 'integer', 'min:1', 'max:14'],
        ]);
        $membership = $this->activeMembership($request);
        $tenantId = (int) $membership->tenant_id;
        $outlet = $this->tenantOutlet($tenantId, (int) $validated['outlet_id']);
        $this->requireManager($membership);
        $this->requireOutletScope($membership, $outlet);
        $start = CarbonImmutable::createFromFormat('!Y-m-d', $validated['start_date'], 'UTC');
        if (! $start || $start->toDateString() !== $validated['start_date']) {
            return response()->json(['message' => 'Tanggal kalender tidak valid.'], 422);
        }

        $days = (int) ($validated['days'] ?? 7);
        $end = $start->addDays($days - 1);
        $versions = OutletCalendarVersion::query()->forTenant($tenantId)->where('outlet_id', $outlet->getKey())
            ->where('effective_from', '<=', $end->toDateString())->orderBy('effective_from')->get();
        $exceptions = OutletCalendarException::query()->forTenant($tenantId)->where('outlet_id', $outlet->getKey())
            ->whereBetween('calendar_date', [$start->toDateString(), $end->toDateString()])->whereNull('superseded_at')->get()->keyBy(fn ($item): string => $item->calendar_date->toDateString());
        $holidays = TenantHolidayReference::query()->forTenant($tenantId)->whereBetween('holiday_date', [$start->toDateString(), $end->toDateString()])->get()
            ->groupBy(fn ($holiday): string => $holiday->holiday_date->toDateString());
        $calendarDays = [];

        for ($offset = 0; $offset < $days; $offset++) {
            $date = $start->addDays($offset);
            $version = $versions->last(fn (OutletCalendarVersion $item): bool => $item->effective_from->toDateString() <= $date->toDateString());
            $timezone = $version?->timezone ?? SchedulingDefaults::TIMEZONE;
            $exception = $exceptions->get($date->toDateString());
            $isOpen = $exception ? $exception->status === 'open' : in_array((int) $date->isoWeekday(), array_map('intval', $version?->operating_weekdays ?? SchedulingDefaults::operatingWeekdays()), true);
            $calendarDays[] = [
                'date' => $date->toDateString(),
                'timezone' => $timezone,
                'status' => $isOpen ? 'open' : 'closed',
                'holiday_references' => ($holidays->get($date->toDateString()) ?? collect())->map(fn (TenantHolidayReference $holiday): array => [
                    'id' => (int) $holiday->getKey(), 'name' => $holiday->name, 'region' => $holiday->region,
                ])->values(),
                'exception' => $exception ? ['id' => (int) $exception->getKey(), 'revision' => (int) $exception->revision, 'status' => $exception->status] : null,
            ];
        }

        return response()->json([
            'outlet' => ['id' => (int) $outlet->getKey(), 'name' => $outlet->name],
            'days' => $calendarDays,
            'versions' => $this->authorization->isOwner($membership) ? $versions->map(fn (OutletCalendarVersion $version): array => [
                'id' => (int) $version->getKey(), 'effective_from' => $version->effective_from->toDateString(),
                'timezone' => $version->timezone, 'operating_weekdays' => $version->operating_weekdays,
                'reason' => $version->reason, 'actor_user_id' => $version->actor_user_id,
            ])->values() : null,
        ]);
    }

    public function createCalendarVersion(Request $request): JsonResponse
    {
        $this->authorization->requireOwner($this->activeMembership($request));
        $validated = $request->validate([
            'outlet_id' => ['required', 'integer', 'min:1'],
            'effective_from' => ['required', 'date_format:Y-m-d'],
            'timezone' => ['required', 'string', 'max:64'],
            'operating_weekdays' => ['required', 'array', 'min:1', 'max:7'],
            'operating_weekdays.*' => ['required', 'integer', 'between:1,7', 'distinct'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
        ]);
        $version = $this->calendars->createVersion(
            $this->activeMembership($request), $this->outletReference((int) $validated['outlet_id']),
            $validated['effective_from'], $validated['timezone'], $validated['operating_weekdays'], $validated['reason'],
        );

        return response()->json(['version' => ['id' => (int) $version->getKey(), 'effective_from' => $version->effective_from->toDateString()]], 201);
    }

    public function createCalendarException(Request $request): JsonResponse
    {
        $this->authorization->requireOwner($this->activeMembership($request));
        $validated = $request->validate([
            'outlet_id' => ['required', 'integer', 'min:1'],
            'calendar_date' => ['required', 'date_format:Y-m-d'],
            'status' => ['required', Rule::in(['open', 'closed'])],
            'holiday_reference_id' => ['nullable', 'integer', 'min:1'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
        ]);
        $exception = $this->calendars->createDateException(
            $this->activeMembership($request), $this->outletReference((int) $validated['outlet_id']),
            $validated['calendar_date'], $validated['status'], isset($validated['holiday_reference_id']) ? (int) $validated['holiday_reference_id'] : null,
            $validated['reason'],
        );

        return response()->json(['exception' => ['id' => (int) $exception->getKey(), 'revision' => (int) $exception->revision]], 201);
    }

    public function holidays(Request $request): JsonResponse
    {
        $membership = $this->activeMembership($request);
        $this->requireManager($membership);

        $validated = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d'],
        ]);
        if (isset($validated['from'], $validated['to']) && $validated['to'] < $validated['from']) {
            throw ValidationException::withMessages(['to' => 'Tanggal akhir tidak boleh sebelum tanggal mulai.']);
        }

        $holidays = TenantHolidayReference::query()
            ->forTenant((int) $membership->tenant_id)
            ->when(isset($validated['from']), fn ($query) => $query->where('holiday_date', '>=', $validated['from']))
            ->when(isset($validated['to']), fn ($query) => $query->where('holiday_date', '<=', $validated['to']))
            ->orderBy('holiday_date')
            ->orderBy('id')
            ->get()
            ->map(fn (TenantHolidayReference $holiday): array => [
                'id' => (int) $holiday->getKey(),
                'holiday_date' => $holiday->holiday_date->toDateString(),
                'name' => $holiday->name,
            ])
            ->values();

        return response()->json(['holidays' => $holidays]);
    }

    public function createHoliday(Request $request): JsonResponse
    {
        $this->authorization->requireOwner($this->activeMembership($request));
        $validated = $request->validate([
            'holiday_date' => ['required', 'date_format:Y-m-d'],
            'name' => ['required', 'string', 'min:2', 'max:160'],
            'region' => ['nullable', 'string', 'max:120'],
        ]);
        $holiday = $this->calendars->createHolidayReference(
            $this->activeMembership($request), $validated['holiday_date'], trim($validated['name']), $validated['region'] ?? null,
        );

        return response()->json(['holiday_reference' => [
            'id' => (int) $holiday->getKey(), 'holiday_date' => $holiday->holiday_date->toDateString(), 'name' => $holiday->name,
        ]], 201);
    }

    private function activeMembership(Request $request): TenantMembership
    {
        /** @var TenantMembership $membership */
        $membership = $request->attributes->get('activeMembership');

        return $membership;
    }

    /**
     * Indonesian messages for the `accepted` flags: the app ships no lang files,
     * so without these the client would show the raw `validation.accepted` key.
     *
     * @return array<string, string>
     */
    private function acceptedMessages(string $prefix): array
    {
        return [
            "{$prefix}.personal_location_validation.required.accepted" => 'Validasi lokasi absen harus tetap aktif.',
            "{$prefix}.operational_review.schedule_change_reason_required.accepted" => 'Alasan perubahan jadwal harus tetap wajib.',
        ];
    }

    private function assertOutletsCanLocatePersonalAttendance(TenantMembership $actor, array $configuration, string $date): void
    {
        $location = $configuration['personal_location_validation'] ?? [];
        if (! in_array($configuration['attendance_mode'] ?? null, ['personal', 'hybrid'], true)
            || ! ($location['required'] ?? false)
            || (($location['latitude'] ?? null) !== null && ($location['longitude'] ?? null) !== null)) {
            return;
        }

        $missing = Outlet::query()->forTenant((int) $actor->tenant_id)->whereNull('archived_at')->orderBy('name')->get()
            ->filter(function (Outlet $outlet) use ($actor, $date): bool {
                $overrides = $this->policies->effective((int) $actor->tenant_id, (int) $outlet->getKey(), $date)['outlet_overrides'] ?? [];
                $own = is_array($overrides) ? ($overrides['personal_location_validation'] ?? []) : [];

                return ($own['latitude'] ?? null) === null || ($own['longitude'] ?? null) === null;
            })
            ->pluck('name');

        if ($missing->isNotEmpty()) {
            $message = 'Isi titik lokasi di peta untuk '.$missing->join(', ', ' dan ').' agar karyawannya dapat absen dari perangkat pribadi.';
            throw ValidationException::withMessages([
                'configuration.personal_location_validation.latitude' => $message,
                'configuration.personal_location_validation.longitude' => $message,
            ]);
        }
    }

    private function assertGeofenceCoordinatePair(array $location, string $field, ?string $attendanceMode = null): void
    {
        $latitude = $location['latitude'] ?? null;
        $longitude = $location['longitude'] ?? null;

        if (($latitude === null) !== ($longitude === null)) {
            throw ValidationException::withMessages([$field => 'Latitude dan longitude harus diisi bersama atau sama-sama dikosongkan.']);
        }

        $requiresPersonalLocation = $attendanceMode === null || in_array($attendanceMode, ['personal', 'hybrid'], true);

        if ($latitude === null && ($location['required'] ?? false) && $requiresPersonalLocation) {
            throw ValidationException::withMessages([
                $field.'.latitude' => 'Isi titik lokasi Outlet di peta agar karyawan dapat absen dari perangkat pribadi.',
                $field.'.longitude' => 'Isi titik lokasi Outlet di peta agar karyawan dapat absen dari perangkat pribadi.',
            ]);
        }
    }

    /**
     * Resolve the attendance mode a partial override leaves in effect, so geofence
     * requirements follow inheritance instead of overriding it.
     */
    private function resolvedModeForOutlet(TenantMembership $membership, Outlet $outlet, array $overrides, string $date): ?string
    {
        $effective = $this->policies->effective((int) $membership->tenant_id, (int) $outlet->getKey(), $date)['configuration'] ?? null;

        if (! is_array($effective)) {
            return $overrides['attendance_mode'] ?? null;
        }

        $merged = array_replace_recursive($effective, $overrides);
        $mode = $merged['attendance_mode'] ?? null;

        return is_string($mode) ? $mode : null;
    }

    private function linkedEmployeeId(TenantMembership $membership): ?int
    {
        $id = EmployeeUserLink::query()->forTenant((int) $membership->tenant_id)
            ->where('tenant_membership_id', $membership->getKey())->value('employee_id');

        return $id === null ? null : (int) $id;
    }

    private function requireManager(TenantMembership $membership): void
    {
        if (! $this->authorization->isOwner($membership) && ! $this->authorization->hasRole($membership, TenantRole::Supervisor)) {
            throw new AuthorizationException('Akses penjadwalan hanya tersedia untuk Owner atau Supervisor.');
        }
    }

    private function requireOutletScope(TenantMembership $membership, Outlet $outlet): void
    {
        if (! $this->authorization->canManageOutlet($membership, $outlet)) {
            throw new AuthorizationException('Outlet berada di luar cakupan akses Anda.');
        }
    }

    private function tenantOutlet(int $tenantId, int $outletId): Outlet
    {
        $outlet = Outlet::query()->forTenant($tenantId)->whereKey($outletId)->first();
        if (! $outlet) {
            abort(404, 'Outlet tidak tersedia.');
        }

        return $outlet;
    }

    private function outletReference(int $outletId): Outlet
    {
        $outlet = new Outlet;
        $outlet->setAttribute($outlet->getKeyName(), $outletId);

        return $outlet;
    }

    private function timezoneAt(int $tenantId, int $outletId, string $date): string
    {
        return OutletCalendarVersion::query()->forTenant($tenantId)->where('outlet_id', $outletId)
            ->where('effective_from', '<=', $date)->orderByDesc('effective_from')->value('timezone') ?? SchedulingDefaults::TIMEZONE;
    }

    private function weekStatus(?object $week): string
    {
        if (! $week || ($week->draft_revision_id === null && $week->published_revision_id === null)) {
            return 'none';
        }
        if ($week->draft_revision_id !== null && $week->published_revision_id !== null) {
            return 'published_with_draft';
        }

        return $week->draft_revision_id !== null ? 'draft' : 'published';
    }

    /**
     * @param  array<int|string, mixed>|null  $minStaff
     * @return array<string, int>|null
     */
    private function normalizedMinStaff(?array $minStaff): ?array
    {
        if ($minStaff === null) {
            return null;
        }

        $days = [];
        foreach ([1, 2, 3, 4, 5, 6, 7] as $day) {
            $raw = $minStaff[(string) $day] ?? $minStaff[$day] ?? null;
            if ($raw !== null && (int) $raw > 0) {
                $days[(string) $day] = (int) $raw;
            }
        }

        return $days === [] ? null : $days;
    }

    /** @return array<string, mixed> */
    private function templateData(ShiftTemplate $template): array
    {
        return [
            'id' => (int) $template->getKey(),
            'name' => $template->name,
            'archived_at' => $template->archived_at?->toIso8601String(),
            'versions' => $template->versions->map(fn (ShiftTemplateVersion $version): array => $this->versionData($version))->values(),
        ];
    }

    /** @return array<string, mixed> */
    private function versionData(ShiftTemplateVersion $version): array
    {
        return [
            'id' => (int) $version->getKey(),
            'revision' => (int) $version->revision,
            'start_time' => substr((string) $version->start_time, 0, 5),
            'end_time' => substr((string) $version->end_time, 0, 5),
            'crosses_midnight' => (bool) $version->crosses_midnight,
            'effective_from' => $version->effective_from->toDateString(),
            'template_name' => $version->template?->name,
        ];
    }
}
