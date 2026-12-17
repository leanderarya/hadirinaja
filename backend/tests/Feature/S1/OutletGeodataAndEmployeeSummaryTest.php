<?php

namespace Tests\Feature\S1;

use App\Data\AttendanceActor;
use App\Enums\TenantRole;
use App\Models\Employee;
use App\Models\Outlet;
use App\Models\TenantAttendancePolicyVersion;
use App\Models\TenantMembership;
use App\Models\User;
use App\Services\AttendancePolicyService;
use App\Services\AttendanceService;
use App\Services\EmployeeOutletAssignmentService;
use App\Services\OrganizationService;
use App\Services\OwnerPasswordResetService;
use App\Services\ShiftTemplateService;
use App\Services\TenantMembershipService;
use App\Support\SchedulingDefaults;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\BuildsTenantFixtures;
use Tests\TestCase;

class OutletGeodataAndEmployeeSummaryTest extends TestCase
{
    use BuildsTenantFixtures, RefreshDatabase;

    protected function tearDown(): void
    {
        CarbonImmutable::setTestNow();
        parent::tearDown();
    }

    public function test_organization_outlets_expose_effective_geodata_and_employee_count(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-28 03:00:00', 'UTC'));
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        [$unit, $inherited] = $this->unitWithOutlet($owner, 'Ops', 'Inherited');
        $overridden = app(OrganizationService::class)->createOutlet($owner, $unit, 'Overridden');
        $empty = app(OrganizationService::class)->createOutlet($owner, $unit, 'Empty');

        $this->setTenantPolicy($owner, [
            'personal_location_validation' => ['required' => true, 'radius_meters' => 120, 'latitude' => -6.2, 'longitude' => 106.8],
        ]);
        $this->setOutletPolicy($owner, $overridden, [
            'personal_location_validation' => ['required' => true, 'radius_meters' => 80, 'latitude' => -7.0, 'longitude' => 110.4],
        ]);

        $this->assignEmployee($owner, $inherited, 'Karyawan Inherited A');
        $this->assignEmployee($owner, $inherited, 'Karyawan Inherited B');
        $this->assignEmployee($owner, $overridden, 'Karyawan Overridden');

        $this->loginAs($ownerUser);
        $outlets = collect($this->browserRequest()->getJson('/api/v1/management/organization')->assertOk()->json('outlets'))
            ->keyBy('id');

        $inheritedPayload = $outlets->get((int) $inherited->getKey());
        $this->assertSame(120, $inheritedPayload['radius_meters']);
        $this->assertEqualsWithDelta(-6.2, $inheritedPayload['latitude'], 0.000001);
        $this->assertEqualsWithDelta(106.8, $inheritedPayload['longitude'], 0.000001);
        $this->assertSame(2, $inheritedPayload['employee_count']);

        $overriddenPayload = $outlets->get((int) $overridden->getKey());
        $this->assertSame(80, $overriddenPayload['radius_meters']);
        $this->assertEqualsWithDelta(-7.0, $overriddenPayload['latitude'], 0.000001);
        $this->assertSame(1, $overriddenPayload['employee_count']);

        $emptyPayload = $outlets->get((int) $empty->getKey());
        $this->assertSame(120, $emptyPayload['radius_meters']);
        $this->assertSame(0, $emptyPayload['employee_count']);
        $this->assertArrayNotHasKey('policy_source', $inheritedPayload);
    }

    public function test_outlet_detail_scopes_owner_supervisor_employee_and_cross_tenant_access(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-28 03:00:00', 'UTC'));
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        [$unit, $scopedOutlet] = $this->unitWithOutlet($owner, 'Ops', 'Scoped');
        $outletOutsideScope = app(OrganizationService::class)->createOutlet($owner, $unit, 'Outside');
        $this->setTenantPolicy($owner, [
            'personal_location_validation' => ['required' => true, 'radius_meters' => 150, 'latitude' => -6.1, 'longitude' => 106.7],
        ]);

        [$supervisorUser, $supervisor] = $this->membershipFor($owner, TenantRole::Supervisor);
        app(TenantMembershipService::class)->assignSupervisorOutletScope($owner, $supervisor, $scopedOutlet);
        [$employeeUser, $employeeMembership] = $this->membershipFor($owner, TenantRole::Employee);
        $employee = $this->assignEmployee($owner, $scopedOutlet, 'Karyawan Scoped');
        app(TenantMembershipService::class)->linkEmployee($owner, $employeeMembership, $employee);

        [, , $foreignOwner] = $this->tenantWithOwner('Foreign');
        [, $foreignOutlet] = $this->unitWithOutlet($foreignOwner);

        $this->loginAs($ownerUser);
        $this->browserRequest()->getJson('/api/v1/management/outlets/'.$scopedOutlet->getKey())
            ->assertOk()
            ->assertJsonPath('outlet.id', (int) $scopedOutlet->getKey())
            ->assertJsonPath('outlet.radius_meters', 150)
            ->assertJsonPath('outlet.policy_source', 'organization')
            ->assertJsonPath('outlet.employee_count', 1);
        $this->browserRequest()->getJson('/api/v1/management/outlets/'.$foreignOutlet->getKey())->assertNotFound();

        $this->loginAs($supervisorUser);
        $this->browserRequest()->getJson('/api/v1/management/outlets/'.$scopedOutlet->getKey())->assertOk();
        $this->browserRequest()->getJson('/api/v1/management/outlets/'.$outletOutsideScope->getKey())->assertNotFound();

        $this->loginAs($employeeUser);
        $this->browserRequest()->getJson('/api/v1/management/outlets/'.$scopedOutlet->getKey())->assertNotFound();
    }

    public function test_outlet_create_defaults_single_business_unit_and_requires_a_choice_for_many(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-28 03:00:00', 'UTC'));
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        [$singleUnit] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);

        $createsWithoutUnit = $this->browserRequest()->postJson('/api/v1/management/outlets', ['name' => 'Tanpa Unit'])
            ->assertCreated();
        $this->assertSame((int) $singleUnit->getKey(), (int) DB::table('outlets')->where('id', $createsWithoutUnit->json('outlet.id'))->value('business_unit_id'));

        app(OrganizationService::class)->createBusinessUnit($owner, 'Retail');
        $this->browserRequest()->postJson('/api/v1/management/outlets', ['name' => 'Ambigu'])->assertUnprocessable()
            ->assertJsonValidationErrors('business_unit_id');

        $this->browserRequest()->postJson('/api/v1/management/outlets', [
            'name' => 'Pilih Unit', 'business_unit_id' => $singleUnit->getKey(),
        ])->assertCreated();
    }

    public function test_outlet_create_with_geodata_produces_an_effective_policy_visible_in_both_reads(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-28 03:00:00', 'UTC'));
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        [$unit] = $this->unitWithOutlet($owner);
        $this->setTenantPolicy($owner, [
            'personal_location_validation' => ['required' => true, 'radius_meters' => 100, 'latitude' => -6.2, 'longitude' => 106.8],
        ]);
        $this->loginAs($ownerUser);

        $created = $this->browserRequest()->postJson('/api/v1/management/outlets', [
            'name' => 'Outlet Berkoordinat',
            'latitude' => -6.9175,
            'longitude' => 107.6191,
            'radius_meters' => 60,
        ])->assertCreated()
            ->assertJsonPath('outlet.radius_meters', 60)
            ->assertJsonPath('outlet.policy_source', 'outlet');
        $outletId = (int) $created->json('outlet.id');
        $this->assertEqualsWithDelta(-6.9175, $created->json('outlet.latitude'), 0.000001);

        $this->assertDatabaseHas('outlet_attendance_policy_versions', [
            'tenant_id' => $owner->tenant_id,
            'outlet_id' => $outletId,
            'effective_from' => '2026-11-28 00:00:00',
        ]);

        $organization = collect($this->browserRequest()->getJson('/api/v1/management/organization')->assertOk()->json('outlets'))
            ->firstWhere('id', $outletId);
        $this->assertSame(60, $organization['radius_meters']);
        $this->assertEqualsWithDelta(107.6191, $organization['longitude'], 0.000001);
    }

    public function test_outlet_create_validates_radius_bounds_and_coordinate_pairs(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-28 03:00:00', 'UTC'));
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);

        foreach ([9, 501] as $invalidRadius) {
            $this->browserRequest()->postJson('/api/v1/management/outlets', [
                'name' => 'Radius '.$invalidRadius,
                'latitude' => -6.2,
                'longitude' => 106.8,
                'radius_meters' => $invalidRadius,
            ])->assertUnprocessable()->assertJsonValidationErrors('radius_meters');
        }

        $this->browserRequest()->postJson('/api/v1/management/outlets', [
            'name' => 'Radius tanpa titik', 'radius_meters' => 60,
        ])->assertUnprocessable()->assertJsonValidationErrors('latitude');
        $this->assertSame(0, Outlet::query()->where('name', 'Radius tanpa titik')->count());

        $this->browserRequest()->postJson('/api/v1/management/outlets', [
            'name' => 'Titik tanpa radius', 'latitude' => -6.2, 'longitude' => 106.8,
        ])->assertCreated()->assertJsonPath('outlet.radius_meters', 100);

        $this->browserRequest()->postJson('/api/v1/management/outlets', [
            'name' => 'Koordinat timpang', 'latitude' => -6.2,
        ])->assertUnprocessable()->assertJsonValidationErrors('longitude');
    }

    public function test_employee_create_defaults_single_business_unit_and_requires_a_choice_for_many(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-28 03:00:00', 'UTC'));
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        [$unit, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);

        $this->browserRequest()->postJson('/api/v1/management/employees', [
            'name' => 'Karyawan Tanpa Unit', 'outlet_id' => $outlet->getKey(), 'effective_from' => '2026-11-28',
        ])->assertCreated()->assertJsonPath('employee.business_unit_id', (int) $unit->getKey());

        app(OrganizationService::class)->createBusinessUnit($owner, 'Retail');
        $this->browserRequest()->postJson('/api/v1/management/employees', [
            'name' => 'Karyawan Ambigu', 'outlet_id' => $outlet->getKey(), 'effective_from' => '2026-11-28',
        ])->assertUnprocessable()->assertJsonValidationErrors('business_unit_id');
    }

    public function test_employee_summary_matches_the_report_and_honours_wib_month_boundary(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-10-01 01:00:00', 'UTC'));
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        [, $outlet] = $this->unitWithOutlet($owner, 'Ops', 'Pagi');
        $this->setTenantPolicy($owner, [
            'attendance_mode' => 'personal',
            'personal_location_validation' => ['required' => true, 'radius_meters' => 100, 'latitude' => -6.2, 'longitude' => 106.8],
        ]);
        $employee = $this->assignEmployee($owner, $outlet, 'Karyawan Ringkasan');
        [$employeeUser, $employeeMembership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $employeeMembership, $employee);
        $this->scheduleEveryDay($owner, $employee, $outlet, '2026-10-01');
        // Dec 1 test records 00:30-04:30 WIB to verify the WIB month boundary; match that day's shift.
        $decShift = app(ShiftTemplateService::class)->create(
            $owner, 'S1 Dec Early', '00:00:00', '08:00:00', false, '2026-12-01', 'Shift dini hari Desember',
        )->versions->firstOrFail();
        $this->publishTestSchedule($owner, $outlet, [[
            'employee_id' => (int) $employee->getKey(),
            'work_date' => '2026-12-01',
            'status' => 'work',
            'shift_template_version_id' => (int) $decShift->getKey(),
        ]]);

        $actor = AttendanceActor::personal($employeeMembership);
        $location = ['status' => 'provided', 'latitude' => -6.2, 'longitude' => 106.8, 'accuracy_meters' => 15];

        // 2026-11-05 WIB 08:00 -> 12:00 (4h = 240m) = 2026-11-05 01:00 -> 05:00 UTC.
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-05 01:00:00', 'UTC'));
        $this->recordSession($actor, $employee, $outlet, $location, '2026-11-05 05:00:00');
        // 2026-11-12 WIB 08:00 -> 10:30 (2.5h = 150m) = 2026-11-12 01:00 -> 03:30 UTC.
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-12 01:00:00', 'UTC'));
        $this->recordSession($actor, $employee, $outlet, $location, '2026-11-12 03:30:00');
        // 2026-12-01 00:30 WIB (= 2026-11-30 17:30 UTC) belongs to December, not November.
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 17:30:00', 'UTC'));
        $this->recordSession($actor, $employee, $outlet, $location, '2026-11-30 21:30:00');

        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-01 02:00:00', 'UTC'));
        $this->loginAs($ownerUser);

        $summary = $this->browserRequest()->getJson('/api/v1/management/employees/'.$employee->getKey().'/summary?month=2026-11')->assertOk();
        $report = $this->browserRequest()->getJson('/api/v1/management/reports/attendance?'.http_build_query([
            'from' => '2026-11-01', 'to' => '2026-11-30', 'employee_id' => (int) $employee->getKey(), 'per_page' => 100,
        ]))->assertOk();
        // Rekap loads a month in pages of 500; 501 stays rejected.
        $this->browserRequest()->getJson('/api/v1/management/reports/attendance?'.http_build_query([
            'from' => '2026-11-01', 'to' => '2026-11-30', 'per_page' => 500,
        ]))->assertOk()->assertJsonPath('pagination.per_page', 500);
        $this->browserRequest()->getJson('/api/v1/management/reports/attendance?'.http_build_query([
            'from' => '2026-11-01', 'to' => '2026-11-30', 'per_page' => 501,
        ]))->assertUnprocessable();

        $reportSessions = collect($report->json('data'))->flatMap(fn (array $row): array => $row['sessions']);
        $this->assertSame(2, $summary->json('days_present'));
        $this->assertSame(2, $reportSessions->count());
        $reportMinutes = intdiv((int) $reportSessions->sum('effective_duration_seconds'), 60);
        $this->assertSame($reportMinutes, $summary->json('worked_minutes'));
        $this->assertSame(390, $summary->json('worked_minutes'));
        $this->assertSame((int) $employee->getKey(), $summary->json('employee_id'));
        $this->assertSame('2026-11', $summary->json('month'));
        $this->assertStringStartsWith('2026-11-30T17:30', (string) $summary->json('last_attendance_at'));

        $december = $this->browserRequest()->getJson('/api/v1/management/employees/'.$employee->getKey().'/summary?month=2026-12')->assertOk();
        $this->assertSame(1, $december->json('days_present'));
        $this->assertSame(240, $december->json('worked_minutes'));

        $this->browserRequest()->getJson('/api/v1/management/employees/'.$employee->getKey().'/summary?month=2026-13')
            ->assertUnprocessable()->assertJsonValidationErrors('month');
    }

    public function test_employee_summary_defaults_month_from_the_wib_calendar(): void
    {
        // 2026-12-01 00:30 WIB is still 2026-11-30 in UTC; the default month must be December.
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 17:30:00', 'UTC'));
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        [, $outlet] = $this->unitWithOutlet($owner);
        $employee = $this->assignEmployee($owner, $outlet, 'Karyawan Bulan Berjalan');
        $this->loginAs($ownerUser);

        $this->browserRequest()->getJson('/api/v1/management/employees/'.$employee->getKey().'/summary')
            ->assertOk()->assertJsonPath('month', '2026-12')->assertJsonPath('days_present', 0)
            ->assertJsonPath('worked_minutes', 0)->assertJsonPath('last_attendance_at', null);
    }

    public function test_employee_summary_permissions_follow_employee_scope(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-28 03:00:00', 'UTC'));
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        [, $scopedOutlet] = $this->unitWithOutlet($owner, 'Ops', 'Scoped');
        [, $outsideOutlet] = $this->unitWithOutlet($owner, 'Ops', 'Outside');
        $scopedEmployee = $this->assignEmployee($owner, $scopedOutlet, 'Karyawan Scoped');
        $outsideEmployee = $this->assignEmployee($owner, $outsideOutlet, 'Karyawan Outside');

        [$supervisorUser, $supervisor] = $this->membershipFor($owner, TenantRole::Supervisor);
        app(TenantMembershipService::class)->assignSupervisorOutletScope($owner, $supervisor, $scopedOutlet);
        [$employeeUser, $employeeMembership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $employeeMembership, $scopedEmployee);

        $this->loginAs($supervisorUser);
        $this->browserRequest()->getJson('/api/v1/management/employees/'.$scopedEmployee->getKey().'/summary')->assertOk();
        $this->browserRequest()->getJson('/api/v1/management/employees/'.$outsideEmployee->getKey().'/summary')->assertNotFound();

        $this->loginAs($employeeUser);
        $this->browserRequest()->getJson('/api/v1/management/employees/'.$scopedEmployee->getKey().'/summary')->assertForbidden();

        [, , $foreignOwner] = $this->tenantWithOwner('Foreign');
        [, $foreignOutlet] = $this->unitWithOutlet($foreignOwner);
        $foreignEmployee = $this->assignEmployee($foreignOwner, $foreignOutlet, 'Karyawan Foreign');
        $this->loginAs($ownerUser);
        $this->browserRequest()->getJson('/api/v1/management/employees/'.$foreignEmployee->getKey().'/summary')->assertNotFound();
    }

    public function test_access_member_data_exposes_active_password_reset_without_the_token(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-28 03:00:00', 'UTC'));
        config(['session.driver' => 'database', 'session.table' => 'sessions', 'session.connection' => null]);
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        [$targetUser, $target] = $this->membershipFor($owner, TenantRole::Employee);
        $this->loginAs($ownerUser);

        $this->browserRequest()->getJson('/api/v1/management/access')
            ->assertOk()->assertJsonPath('members.1.active_password_reset', null);

        $issued = app(OwnerPasswordResetService::class)->issue($owner, (int) $target->getKey(), 'password');
        $response = $this->browserRequest()->getJson('/api/v1/management/access')->assertOk();
        $member = collect($response->json('members'))->firstWhere('id', (int) $target->getKey());
        $this->assertSame((int) $targetUser->getKey(), $member['user_id']);
        $this->assertNotNull($member['active_password_reset']);
        $this->assertSame((int) $issued['reset_id'], $member['active_password_reset']['id']);
        $this->assertSame($issued['expires_at'], $member['active_password_reset']['expires_at']);
        $this->assertArrayHasKey('created_at', $member['active_password_reset']);
        $this->assertArrayNotHasKey('token_digest', $member['active_password_reset']);
        $payload = json_encode($response->json('members'), JSON_THROW_ON_ERROR);
        $this->assertStringNotContainsString($issued['reset_token'], $payload);
        $this->assertStringNotContainsString(hash('sha256', $issued['reset_token']), $payload);
        $this->assertStringNotContainsString('token_digest', $payload);

        app(OwnerPasswordResetService::class)->revoke($owner, (int) $issued['reset_id'], 'password');
        $revoked = collect($this->browserRequest()->getJson('/api/v1/management/access')->assertOk()->json('members'))
            ->firstWhere('id', (int) $target->getKey());
        $this->assertNull($revoked['active_password_reset']);

        app(OwnerPasswordResetService::class)->issue($owner, (int) $target->getKey(), 'password');
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-28 05:00:00', 'UTC'));
        $expired = collect($this->browserRequest()->getJson('/api/v1/management/access')->assertOk()->json('members'))
            ->firstWhere('id', (int) $target->getKey());
        $this->assertNull($expired['active_password_reset']);
    }

    public function test_access_member_data_resolves_active_resets_in_one_query(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-28 03:00:00', 'UTC'));
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        $expectedResets = [];
        for ($index = 1; $index <= 5; $index++) {
            [, $target] = $this->membershipFor($owner, TenantRole::Employee);
            $issued = app(OwnerPasswordResetService::class)->issue($owner, (int) $target->getKey(), 'password');
            $expectedResets[(int) $target->getKey()] = (int) $issued['reset_id'];
        }

        $this->loginAs($ownerUser);
        DB::enableQueryLog();
        DB::flushQueryLog();
        $members = $this->browserRequest()->getJson('/api/v1/management/access')->assertOk()->json('members');
        $queries = DB::getQueryLog();
        DB::disableQueryLog();

        $resetReads = collect($queries)->filter(fn (array $query): bool => preg_match(
            '/\\bfrom\\s+`?owner_password_resets`?/i',
            $query['query'],
        ) === 1)->count();
        $this->assertSame(1, $resetReads, 'Active resets must be resolved in one query, not per member.');

        foreach ($members as $member) {
            if (! isset($expectedResets[$member['id']])) {
                continue;
            }
            $this->assertSame($expectedResets[$member['id']], $member['active_password_reset']['id']);
        }
    }

    /** @param array<string, mixed> $overrides */
    private function setTenantPolicy(TenantMembership $owner, array $overrides): void
    {
        $today = CarbonImmutable::now(SchedulingDefaults::TIMEZONE)->toDateString();
        $configuration = array_replace_recursive($this->tenantPolicyConfiguration(), $overrides);
        $policies = app(AttendancePolicyService::class);
        if (TenantAttendancePolicyVersion::query()->forTenant((int) $owner->tenant_id)->where('effective_from', $today)->exists()) {
            $policies->reviseTenantVersion($owner, $today, $configuration, 'Kebijakan organisasi uji.');

            return;
        }
        $policies->createTenantVersion($owner, $today, $configuration, 'Kebijakan organisasi uji.');
    }

    /** @param array<string, mixed> $overrides */
    private function setOutletPolicy(TenantMembership $owner, Outlet $outlet, array $overrides): void
    {
        $today = CarbonImmutable::now(SchedulingDefaults::TIMEZONE)->toDateString();
        app(AttendancePolicyService::class)->createOutletVersion($owner, $outlet, $today, $overrides, 'Kebijakan Outlet uji.');
    }

    /** @return array<string, mixed> */
    private function tenantPolicyConfiguration(): array
    {
        return [
            'late_tolerance_minutes' => 5,
            'check_in_window' => ['early_minutes' => 60, 'late_minutes' => 60],
            'attendance_mode' => 'kiosk',
            'personal_location_validation' => ['required' => true, 'radius_meters' => 100],
            'retroactive_request_limit_days' => 7,
            'operational_review' => ['schedule_change_reason_required' => true, 'minimum_notice_hours' => 24],
        ];
    }

    private function assignEmployee(TenantMembership $owner, Outlet $outlet, string $name): Employee
    {
        $employee = app(OrganizationService::class)->registerEmployee($owner, $name);
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet(
            $owner, $employee, $outlet, CarbonImmutable::parse('2026-10-01 00:00:00', 'UTC'),
        );

        return $employee;
    }

    private function scheduleEveryDay(TenantMembership $owner, Employee $employee, Outlet $outlet, string $from): void
    {
        $shift = app(ShiftTemplateService::class)->create(
            $owner, 'S1 '.$employee->getKey(), '08:00:00', '16:00:00', false, $from, 'Jadwal uji ringkasan',
        )->versions->firstOrFail();
        $start = CarbonImmutable::parse($from, 'UTC');
        $entries = [];
        for ($offset = 0; $offset < 68; $offset++) {
            $entries[] = [
                'employee_id' => (int) $employee->getKey(),
                'work_date' => $start->addDays($offset)->toDateString(),
                'status' => 'work',
                'shift_template_version_id' => (int) $shift->getKey(),
            ];
        }
        $this->publishTestSchedule($owner, $outlet, $entries);
    }

    /** @param array<string, mixed> $location */
    private function recordSession(AttendanceActor $actor, Employee $employee, Outlet $outlet, array $location, string $checkOutAt): void
    {
        $checkIn = app(AttendanceService::class)->checkIn($actor, $employee, $outlet, (string) Str::uuid(), $location, null);
        $this->assertSame(201, $checkIn['status']);
        CarbonImmutable::setTestNow(CarbonImmutable::parse($checkOutAt, 'UTC'));
        $checkOut = app(AttendanceService::class)->checkOut($actor, $employee, (string) Str::uuid(), $location, null);
        $this->assertSame(200, $checkOut['status']);
    }

    private function loginAs(User $user): void
    {
        $response = $this->browserRequest()->postJson('/api/v1/auth/login', [
            'identifier' => $user->email, 'password' => 'password',
        ])->assertOk();
        $this->captureSessionCookie($response);
    }

    private function browserRequest(): static
    {
        return $this->withCredentials()->withHeaders([
            'Origin' => 'http://localhost:3000', 'Referer' => 'http://localhost:3000/',
        ]);
    }

    private function captureSessionCookie(TestResponse $response): void
    {
        $cookie = $response->getCookie(config('session.cookie'));
        if ($cookie !== null) {
            $this->withCookie(config('session.cookie'), $cookie->getValue());
        }
        Auth::forgetGuards();
    }
}
