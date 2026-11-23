<?php

namespace Tests\Feature\S3;

use App\Enums\TenantRole;
use App\Services\PlannerStaffingService;
use App\Services\OutletShiftPatternService;
use App\Services\TenantMembershipService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Tests\Support\BuildsTenantFixtures;
use Tests\TestCase;

class OutletShiftPatternTest extends TestCase
{
    use BuildsTenantFixtures, RefreshDatabase;

    public function test_multiple_shifts_may_share_the_same_weekday_through_the_api(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-02T08:00:00+07:00'));
        [$user, , $owner] = $this->tenantWithOwner('Pattern weekdays');
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->withCredentials()->withHeaders(['Origin' => 'http://localhost:3000', 'Referer' => 'http://localhost:3000/']);
        $this->actingAs($user)->withSession(['active_membership_id' => $owner->id]);

        $this->putJson("/api/v1/management/scheduling/outlets/{$outlet->id}/shift-pattern", [
            'reason' => 'Set the outlet shifts',
            'shifts' => [
                ['name' => 'Pagi', 'start_time' => '08:00', 'end_time' => '16:00', 'target' => null, 'weekdays' => [1, 2, 3, 4, 5]],
                ['name' => 'Tengah', 'start_time' => '11:00', 'end_time' => '18:00', 'target' => 2, 'weekdays' => [1, 2, 3, 4]],
                ['name' => 'Sore', 'start_time' => '16:00', 'end_time' => '22:00', 'target' => null, 'weekdays' => [1, 2, 3, 4, 5]],
            ],
        ])->assertOk()->assertJsonCount(3, 'shifts');

        $this->putJson("/api/v1/management/scheduling/outlets/{$outlet->id}/shift-pattern", [
            'reason' => 'Reject duplicated weekday',
            'shifts' => [
                ['name' => 'Pagi', 'start_time' => '08:00', 'end_time' => '16:00', 'target' => null, 'weekdays' => [1, 1]],
            ],
        ])->assertUnprocessable();
    }

    public function test_arbitrary_outlet_shifts_and_weekday_groups_are_saved_without_three_role_requirement(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-02T08:00:00+07:00'));
        [, , $owner] = $this->tenantWithOwner('Outlet patterns');
        [, $outlet] = $this->unitWithOutlet($owner);
        $patterns = app(OutletShiftPatternService::class);
        $shifts = [
            ['name' => 'Pagi', 'start_time' => '08:00', 'end_time' => '11:00', 'target' => 2, 'weekdays' => [1, 2, 3, 4]],
            ['name' => 'Tengah', 'start_time' => '11:00', 'end_time' => '18:00', 'target' => null, 'weekdays' => [1, 2, 3, 4]],
            ['name' => 'Malam', 'start_time' => '18:00', 'end_time' => '22:00', 'target' => 1, 'weekdays' => [1, 2, 3, 4]],
            ['name' => 'Akhir pekan', 'start_time' => '08:00', 'end_time' => '16:00', 'target' => 2, 'weekdays' => [5, 6, 7]],
        ];
        $saved = $patterns->replace($owner, $outlet->id, $shifts, 'Set outlet patterns');

        self::assertCount(4, $saved);
        self::assertSame('Tengah', collect($saved)->firstWhere('name', 'Tengah')['name']);
        self::assertSame([1, 2, 3, 4], collect($saved)->firstWhere('name', 'Tengah')['weekdays']);
        self::assertDatabaseCount('outlet_shift_patterns', 15);
        self::assertSame(4, DB::table('shift_templates')->where('outlet_id', $outlet->id)->count());
        self::assertSame(0, DB::table('shift_templates')->whereNull('outlet_id')->where('tenant_id', $owner->tenant_id)->count());
    }

    public function test_supervisor_can_read_scoped_pattern_but_cannot_replace_it(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-02T08:00:00+07:00'));
        [, , $owner] = $this->tenantWithOwner('Pattern authorization');
        [, $outlet] = $this->unitWithOutlet($owner);
        $patterns = app(OutletShiftPatternService::class);
        $patterns->replace($owner, $outlet->id, [
            ['name' => 'Tengah', 'start_time' => '11:00', 'end_time' => '18:00', 'weekdays' => [1, 2, 3, 4, 5, 6, 7]],
        ], 'Set pattern');
        [$supervisorUser, $supervisor] = $this->membershipFor($owner, TenantRole::Supervisor);
        app(TenantMembershipService::class)->assignSupervisorOutletScope($owner, $supervisor, $outlet);

        self::assertCount(1, $patterns->list($supervisor, $outlet->id));
        $this->expectException(\Illuminate\Auth\Access\AuthorizationException::class);
        $patterns->replace($supervisor, $outlet->id, [], 'Unauthorized change');
    }

    public function test_api_reads_scoped_outlet_patterns_and_hides_them_from_organization_templates(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-02T08:00:00+07:00'));
        [$user, , $owner] = $this->tenantWithOwner('Pattern API');
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->withCredentials()->withHeaders(['Origin' => 'http://localhost:3000', 'Referer' => 'http://localhost:3000/']);
        $this->actingAs($user)->withSession(['active_membership_id' => $owner->id]);
        $base = '/api/v1/management/scheduling';
        $this->putJson("$base/outlets/{$outlet->id}/shift-pattern", [
            'reason' => 'Set the outlet shifts',
            'shifts' => [['name' => 'Tengah', 'start_time' => '11:00', 'end_time' => '18:00', 'target' => null, 'weekdays' => [1, 2, 3, 4, 5, 6, 7]]],
        ])->assertOk()->assertJsonPath('shifts.0.name', 'Tengah');
        $this->getJson("$base/outlets/{$outlet->id}/shift-pattern")->assertOk()->assertJsonCount(1, 'shifts');
        $this->getJson("$base/shifts")->assertOk()->assertJsonCount(0, 'shift_templates');
        $this->putJson("$base/outlets/{$outlet->id}/shift-pattern", [
            'reason' => 'Remove every outlet shift',
            'shifts' => [],
        ])->assertOk()->assertJsonCount(0, 'shifts');
        $this->getJson("$base/outlets/{$outlet->id}/shift-pattern")->assertOk()->assertJsonCount(0, 'shifts');
        [$supervisorUser, $supervisor] = $this->membershipFor($owner, TenantRole::Supervisor);
        app(TenantMembershipService::class)->assignSupervisorOutletScope($owner, $supervisor, $outlet);
        Auth::forgetGuards();
        $this->actingAs($supervisorUser)->withSession(['active_membership_id' => $supervisor->id]);
        $this->getJson("$base/outlets/{$outlet->id}/shift-pattern")->assertOk();
        $this->putJson("$base/outlets/{$outlet->id}/shift-pattern", ['reason' => 'Denied', 'shifts' => []])->assertForbidden();
    }

    public function test_revising_pattern_keeps_prior_shift_versions_and_assignments(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-02T08:00:00+07:00'));
        [, , $owner] = $this->tenantWithOwner('Pattern history');
        [, $outlet] = $this->unitWithOutlet($owner);
        $patterns = app(OutletShiftPatternService::class);
        $patterns->replace($owner, $outlet->id, [
            ['name' => 'Tengah', 'start_time' => '11:00', 'end_time' => '18:00', 'weekdays' => [1]],
        ], 'Initial pattern');
        $versionId = DB::table('outlet_shift_patterns')->value('shift_template_version_id');
        app(OutletShiftPatternService::class)->replace($owner, $outlet->id, [], 'Remove pattern');
        self::assertDatabaseCount('outlet_shift_patterns', 0);
        self::assertTrue(DB::table('shift_template_versions')->where('id', $versionId)->exists());
    }

    public function test_saving_same_shift_twice_on_the_same_day_updates_the_daily_version_and_records_both_changes(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-02T08:00:00+07:00'));
        [, , $owner] = $this->tenantWithOwner('Repeated pattern save');
        [, $outlet] = $this->unitWithOutlet($owner);
        $patterns = app(OutletShiftPatternService::class);

        $patterns->replace($owner, $outlet->id, [
            ['name' => 'Tengah', 'start_time' => '11:00', 'end_time' => '18:00', 'weekdays' => [1, 2, 3, 4]],
        ], 'Initial pattern');
        $patterns->replace($owner, $outlet->id, [
            ['name' => 'Tengah', 'start_time' => '11:30', 'end_time' => '18:30', 'weekdays' => [1, 2, 3, 4, 5]],
        ], 'Adjusted pattern');

        $pattern = $patterns->list($owner, $outlet->id)[0];
        self::assertSame('11:30', $pattern['start']);
        self::assertSame('18:30', $pattern['end']);
        self::assertSame([1, 2, 3, 4, 5], $pattern['weekdays']);
        self::assertSame(1, DB::table('shift_template_versions')->count());
        self::assertSame(2, DB::table('scheduling_change_events')->where('resource_type', 'shift_template_version')->count());
    }

    public function test_outlet_staffing_report_uses_weekday_patterns_and_only_reports_set_targets(): void
    {
        $staffing = app(PlannerStaffingService::class);
        $settings = $staffing->settings([]);
        $settings['outlet_shifts'] = [
            1 => [
                ['version_id' => 41, 'name' => 'Tengah', 'target' => null],
                ['version_id' => 42, 'name' => 'Meja', 'target' => 2],
            ],
            5 => [
                ['version_id' => 43, 'name' => 'Weekend', 'target' => 1],
            ],
            6 => [
                ['version_id' => 43, 'name' => 'Weekend', 'target' => 1],
            ],
            7 => [
                ['version_id' => 43, 'name' => 'Weekend', 'target' => 1],
            ],
        ];
        $entries = [['work_date' => '2026-11-09', 'status' => 'work', 'employee_id' => 7, 'shift_template_version_id' => 42]];
        $report = $staffing->report(null, $entries, '2026-11-09', 1, null, 1, $settings);

        self::assertSame([], $report['conflicts']);
        self::assertSame(2, $report['days'][0]['targets']['shift_42']);
        self::assertSame(1, $report['days'][0]['counts']['shift_42']);
        self::assertSame(['work_date' => '2026-11-09', 'shift_id' => 42, 'role' => 'shift_42', 'name' => 'Meja',
            'required' => 2, 'assigned' => 1, 'missing' => 1], $report['deficits'][0]);
        self::assertSame(['shift_43'], array_keys($report['days'][4]['targets']));
        self::assertSame([], $report['days'][1]['targets']);
    }
}
