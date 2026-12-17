<?php

namespace Tests\Support;

use App\Enums\TenantRole;
use App\Models\BusinessUnit;
use App\Models\Employee;
use App\Models\Outlet;
use App\Models\OutletCalendarVersion;
use App\Models\ShiftTemplateVersion;
use App\Models\Tenant;
use App\Models\TenantMembership;
use App\Models\User;
use App\Services\LocalTimeResolver;
use App\Services\OrganizationService;
use App\Services\TenantMembershipService;
use App\Support\SchedulingDefaults;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use DateTimeInterface;
use Illuminate\Support\Facades\DB;

trait BuildsTenantFixtures
{
    /** @return array{User, Tenant, TenantMembership} */
    protected function tenantWithOwner(string $name = 'Test tenant'): array
    {
        $user = User::factory()->create();
        $tenant = app(OrganizationService::class)->createTenant($user, $name);

        return [$user, $tenant, $tenant->memberships()->firstOrFail()];
    }

    protected function membershipFor(TenantMembership $owner, ?TenantRole $role = null): array
    {
        $user = User::factory()->create();
        $service = app(TenantMembershipService::class);
        $membership = $service->addMembership($owner, $user);

        if ($role) {
            $service->assignRole($owner, $membership, $role);
        }

        return [$user, $membership];
    }

    /** @return array{BusinessUnit, Outlet} */
    protected function unitWithOutlet(TenantMembership $owner, string $unitName = 'Operations', string $outletName = 'Central'): array
    {
        $service = app(OrganizationService::class);
        $unit = $service->createBusinessUnit($owner, $unitName);

        return [$unit, $service->createOutlet($owner, $unit, $outletName)];
    }

    protected function insertLegacyTemporaryOutletAssignment(
        TenantMembership $actor,
        Employee $employee,
        Outlet $outlet,
        DateTimeInterface $effectiveFrom,
        DateTimeInterface $effectiveUntil,
    ): void {
        // Model a pre-existing cross-Outlet row for defensive scheduling-conflict tests.
        DB::table('employee_outlet_assignments')->insert([
            'tenant_id' => $employee->tenant_id,
            'employee_id' => $employee->getKey(),
            'outlet_id' => $outlet->getKey(),
            'assignment_type' => 'temporary',
            'effective_from' => $effectiveFrom,
            'effective_until' => $effectiveUntil,
            'created_by_membership_id' => $actor->getKey(),
        ]);
    }

    /**
     * Publish planner schedule entries directly for test fixtures, supporting historical/same-day dates.
     *
     * @param  list<array{employee_id: int, work_date: string, status: string, shift_template_version_id?: int|null}>  $entries
     */
    protected function publishTestSchedule(TenantMembership $actor, Outlet $outlet, array $entries, bool $activateCutover = true): void
    {
        if ($entries === []) {
            return;
        }

        $localTime = app(LocalTimeResolver::class);
        $byWeek = [];
        foreach ($entries as $entry) {
            $weekStart = CarbonImmutable::parse($entry['work_date'])->startOfWeek(CarbonInterface::MONDAY)->toDateString();
            $byWeek[$weekStart][] = $entry;
        }
        ksort($byWeek);

        if ($activateCutover) {
            $earliestWeek = array_key_first($byWeek);
            $currentCutover = DB::table('outlets')->where('id', $outlet->getKey())->value('weekly_planner_start_on');
            if ($currentCutover === null || $earliestWeek < $currentCutover) {
                DB::table('outlets')->where('id', $outlet->getKey())->update(['weekly_planner_start_on' => $earliestWeek]);
                $outlet->refresh();
            }
        }

        $shiftIds = collect($entries)->pluck('shift_template_version_id')->filter()->unique()->values()->all();
        $shifts = $shiftIds === []
            ? collect()
            : ShiftTemplateVersion::query()->forTenant((int) $actor->tenant_id)->with('template')->whereIn('id', $shiftIds)->get()->keyBy('id');

        foreach ($byWeek as $weekStart => $weekEntries) {
            $week = DB::table('schedule_weeks')
                ->where('tenant_id', $actor->tenant_id)
                ->where('outlet_id', $outlet->getKey())
                ->where('week_start', $weekStart)
                ->first();

            if (! $week) {
                $weekId = DB::table('schedule_weeks')->insertGetId([
                    'tenant_id' => $actor->tenant_id,
                    'outlet_id' => $outlet->getKey(),
                    'week_start' => $weekStart,
                    'lock_version' => 0,
                ]);
                $week = DB::table('schedule_weeks')->where('id', $weekId)->first();
            }

            $merged = [];
            if ($week->published_revision_id !== null) {
                foreach (DB::table('schedule_entries')->where('revision_id', $week->published_revision_id)->get() as $existing) {
                    $merged[$existing->employee_id.'|'.$existing->work_date] = [
                        'employee_id' => (int) $existing->employee_id,
                        'work_date' => $existing->work_date,
                        'status' => $existing->status,
                        'shift_template_version_id' => $existing->shift_template_version_id === null ? null : (int) $existing->shift_template_version_id,
                    ];
                }
            }
            foreach ($weekEntries as $entry) {
                $shiftId = $entry['shift_template_version_id'] ?? null;
                $merged[$entry['employee_id'].'|'.$entry['work_date']] = [
                    'employee_id' => (int) $entry['employee_id'],
                    'work_date' => $entry['work_date'],
                    'status' => $entry['status'],
                    'shift_template_version_id' => $shiftId === null ? null : (int) $shiftId,
                ];
            }

            $revisionId = DB::table('schedule_revisions')->insertGetId([
                'tenant_id' => $actor->tenant_id,
                'week_id' => $week->id,
                'revision' => (int) DB::table('schedule_revisions')->where('week_id', $week->id)->max('revision') + 1,
                'base_published_revision_id' => $week->published_revision_id,
                'actor_membership_id' => $actor->getKey(),
                'published_at' => CarbonImmutable::now('UTC'),
                'publication_warnings' => json_encode([], JSON_THROW_ON_ERROR),
            ]);

            foreach ($merged as $row) {
                $calendar = OutletCalendarVersion::query()
                    ->forTenant((int) $actor->tenant_id)
                    ->where('outlet_id', $outlet->getKey())
                    ->where('effective_from', '<=', $row['work_date'])
                    ->orderByDesc('effective_from')
                    ->first();
                $timezone = $calendar?->timezone ?? SchedulingDefaults::TIMEZONE;
                $shift = $row['shift_template_version_id'] ? $shifts->get($row['shift_template_version_id']) : null;
                if ($row['shift_template_version_id'] && ! $shift) {
                    $shift = ShiftTemplateVersion::query()->forTenant((int) $actor->tenant_id)->with('template')->findOrFail($row['shift_template_version_id']);
                }
                $start = $end = null;
                if ($row['status'] === 'work' && $shift) {
                    $endDate = $shift->crosses_midnight ? CarbonImmutable::parse($row['work_date'])->addDay()->toDateString() : $row['work_date'];
                    $start = $localTime->instant($row['work_date'], $shift->start_time, $timezone);
                    $end = $localTime->instant($endDate, $shift->end_time, $timezone);
                }

                $snapshot = [
                    'timezone' => $timezone,
                    'status' => $row['status'],
                    'calendar_version_id' => $calendar?->getKey(),
                    'scheduled_start' => $start?->format(DATE_ATOM),
                    'scheduled_end' => $end?->format(DATE_ATOM),
                    'shift' => $shift ? [
                        'template_id' => $shift->shift_template_id,
                        'version_id' => $shift->id,
                        'revision' => $shift->revision,
                        'name' => $shift->template->name,
                        'start_time' => $shift->start_time,
                        'end_time' => $shift->end_time,
                        'crosses_midnight' => (bool) $shift->crosses_midnight,
                    ] : null,
                ];

                DB::table('schedule_entries')->insert($row + [
                    'tenant_id' => $actor->tenant_id,
                    'revision_id' => $revisionId,
                    'schedule_snapshot' => json_encode($snapshot, JSON_THROW_ON_ERROR),
                ]);
            }

            DB::table('schedule_weeks')->where('id', $week->id)->update([
                'published_revision_id' => $revisionId,
                'draft_revision_id' => null,
                'lock_version' => (int) $week->lock_version + 1,
            ]);
        }
    }
}
