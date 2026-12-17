<?php

namespace Tests\Feature\S3;

use App\Enums\TenantRole;
use App\Models\User;
use App\Services\EffectiveScheduleResolver;
use App\Services\EmployeeOutletAssignmentService;
use App\Services\OrganizationService;
use App\Services\ShiftTemplateService;
use App\Services\TenantMembershipService;
use App\Support\SchedulingDefaults;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\Support\BuildsTenantFixtures;
use Tests\TestCase;

class SchedulingPolicyTest extends TestCase
{
    use BuildsTenantFixtures, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['features.kiosk_enabled' => true]);
    }

    public function test_owner_can_resolve_published_planner_schedules_with_effective_policy_overrides(): void
    {
        [$user, , $owner] = $this->tenantWithOwner('Schedule tenant');
        [, $outlet] = $this->unitWithOutlet($owner, 'Operations', 'Central');
        $employee = app(OrganizationService::class)->registerEmployee($owner, 'Rani');
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($owner, $employee, $outlet, now()->subDay());
        $workDate = CarbonImmutable::today('UTC')->addDay();
        $shift = app(ShiftTemplateService::class)->create(
            $owner, 'Pagi', '09:00:00', '17:00:00', false, $workDate->toDateString(), 'Shift awal',
        )->versions->first();
        $this->publishTestSchedule($owner, $outlet, [[
            'employee_id' => (int) $employee->getKey(),
            'work_date' => $workDate->toDateString(),
            'status' => 'work',
            'shift_template_version_id' => (int) $shift->getKey(),
        ]]);
        $this->loginAs($user);

        $futurePolicyDate = $workDate->addDay()->toDateString();
        $this->browserRequest()->postJson('/api/v1/management/scheduling/policies/tenant', [
            'effective_from' => $workDate->toDateString(),
            'reason' => 'Pembaruan toleransi tenant.',
            'configuration' => [
                'late_tolerance_minutes' => 9,
                'check_in_window' => ['early_minutes' => 60, 'late_minutes' => 60],
                'attendance_mode' => 'kiosk',
                'personal_location_validation' => ['required' => true, 'radius_meters' => 100],
                'retroactive_request_limit_days' => 7,
                'operational_review' => ['schedule_change_reason_required' => true, 'minimum_notice_hours' => 24],
            ],
        ])->assertCreated();
        $this->browserRequest()->postJson('/api/v1/management/scheduling/outlets/'.$outlet->getKey().'/policy', [
            'effective_from' => $futurePolicyDate,
            'reason' => 'Toleransi outlet khusus.',
            'overrides' => [
                'late_tolerance_minutes' => 12,
                'require_personal_photo' => true,
                'auto_checkout_hours' => 10,
            ],
        ])->assertCreated();

        $this->browserRequest()->getJson('/api/v1/management/scheduling/policies?outlet_id='.$outlet->getKey().'&effective_date='.$workDate->toDateString())
            ->assertOk()->assertJsonPath('effective.configuration.late_tolerance_minutes', 9)
            ->assertJsonPath('effective.configuration.check_in_window.early_minutes', 60)
            ->assertJsonPath('effective.outlet_version_id', null);
        $this->browserRequest()->getJson('/api/v1/management/scheduling/policies?outlet_id='.$outlet->getKey().'&effective_date='.$futurePolicyDate)
            ->assertOk()->assertJsonPath('effective.configuration.late_tolerance_minutes', 12)
            ->assertJsonPath('effective.configuration.require_personal_photo', true)
            ->assertJsonPath('effective.configuration.auto_checkout_hours', 10)
            ->assertJsonPath('effective.configuration.check_in_window.early_minutes', 60);

        $resolved = app(EffectiveScheduleResolver::class)->resolve(
            (int) $owner->tenant_id, (int) $employee->getKey(), $workDate->toDateString(), (int) $outlet->getKey(),
        )->toArray();
        $this->assertSame('scheduled', $resolved['status']);
        $this->assertSame('Pagi', $resolved['shift']['name']);
        $this->assertSame('Asia/Jakarta', $resolved['timezone']);
        $this->assertSame(9, $resolved['policy']['effective']['late_tolerance_minutes']);
        $this->assertSame([], $resolved['conflicts']);
        $this->assertStringContainsString('+07:00', (string) $resolved['scheduled_start']);

        $exceptionDate = $workDate->addDays(7);
        $this->publishTestSchedule($owner, $outlet, [[
            'employee_id' => (int) $employee->getKey(),
            'work_date' => $exceptionDate->toDateString(),
            'status' => 'rest',
        ]]);
        $exceptionResolved = app(EffectiveScheduleResolver::class)->resolve(
            (int) $owner->tenant_id, (int) $employee->getKey(), $exceptionDate->toDateString(), (int) $outlet->getKey(),
        )->toArray();
        $this->assertSame('rest', $exceptionResolved['status']);
        $this->assertSame('published_roster', $exceptionResolved['provenance']['source']);
        $this->assertSame([], $exceptionResolved['conflicts']);

        $this->assertDatabaseCount('scheduling_change_events', 3);
    }

    public function test_owner_can_revise_effective_policy_versions_without_creating_duplicate_rows(): void
    {
        [$user, , $owner] = $this->tenantWithOwner('Policy revision tenant');
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($user);
        $tenantPolicyCount = DB::table('tenant_attendance_policy_versions')->count();
        $outletPolicyCount = DB::table('outlet_attendance_policy_versions')->count();
        $effectiveFrom = CarbonImmutable::today('Asia/Jakarta')->addDay()->toDateString();
        $configuration = [
            'late_tolerance_minutes' => 5,
            'check_in_window' => ['early_minutes' => 60, 'late_minutes' => 60],
            'attendance_mode' => 'kiosk',
            'personal_location_validation' => ['required' => true, 'radius_meters' => 100],
            'retroactive_request_limit_days' => 7,
            'operational_review' => [
                'schedule_change_reason_required' => true,
                'minimum_notice_hours' => 24,
            ],
        ];

        $tenantPolicy = $this->browserRequest()->postJson('/api/v1/management/scheduling/policies/tenant', [
            'effective_from' => $effectiveFrom,
            'reason' => 'Kebijakan awal.',
            'configuration' => $configuration,
        ])->assertCreated();
        $configuration['late_tolerance_minutes'] = 11;
        $this->browserRequest()->postJson('/api/v1/management/scheduling/policies/tenant', [
            'effective_from' => $effectiveFrom,
            'reason' => 'Revisi toleransi.',
            'revise_existing' => true,
            'configuration' => $configuration,
        ])->assertCreated()->assertJsonPath('version.id', $tenantPolicy->json('version.id'))
            ->assertJsonPath('version.revised', true);

        $outletPolicy = $this->browserRequest()->postJson('/api/v1/management/scheduling/outlets/'.$outlet->getKey().'/policy', [
            'effective_from' => $effectiveFrom,
            'reason' => 'Override awal.',
            'overrides' => ['late_tolerance_minutes' => 8],
        ])->assertCreated();
        $this->browserRequest()->postJson('/api/v1/management/scheduling/outlets/'.$outlet->getKey().'/policy', [
            'effective_from' => $effectiveFrom,
            'reason' => 'Revisi override.',
            'revise_existing' => true,
            'overrides' => ['late_tolerance_minutes' => 13],
        ])->assertCreated()->assertJsonPath('version.id', $outletPolicy->json('version.id'));

        $this->assertDatabaseCount('tenant_attendance_policy_versions', $tenantPolicyCount + 1);
        $this->assertDatabaseCount('outlet_attendance_policy_versions', $outletPolicyCount + 1);
        $this->browserRequest()->getJson(
            '/api/v1/management/scheduling/policies?outlet_id='.$outlet->getKey().'&effective_date='.$effectiveFrom,
        )->assertOk()->assertJsonPath('effective.configuration.late_tolerance_minutes', 13);
        $this->assertDatabaseCount('scheduling_change_events', 4);

        $this->browserRequest()->postJson('/api/v1/management/scheduling/policies/tenant', [
            'effective_from' => CarbonImmutable::today('Asia/Jakarta')->addDays(2)->toDateString(),
            'reason' => 'Lokasi personal wajib dikonfigurasi.',
            'configuration' => [
                ...$configuration,
                'attendance_mode' => 'personal',
                'personal_location_validation' => ['required' => true, 'radius_meters' => 100],
            ],
        ])->assertUnprocessable()->assertJsonValidationErrors([
            'configuration.personal_location_validation.latitude',
            'configuration.personal_location_validation.longitude',
        ]);
        $this->assertDatabaseCount('tenant_attendance_policy_versions', $tenantPolicyCount + 1);
    }

    public function test_personal_organization_rule_needs_its_own_point_only_for_outlets_without_one(): void
    {
        [$user, , $owner] = $this->tenantWithOwner('Personal rule tenant');
        $this->loginAs($user);
        $configuration = [
            ...SchedulingDefaults::attendancePolicy(),
            'attendance_mode' => 'personal',
            'personal_location_validation' => ['required' => true, 'radius_meters' => 100],
        ];
        $submit = fn (int $days) => $this->browserRequest()->postJson('/api/v1/management/scheduling/policies/tenant', [
            'effective_from' => CarbonImmutable::today('Asia/Jakarta')->addDays($days)->toDateString(),
            'reason' => 'Aturan organisasi personal.',
            'configuration' => $configuration,
        ]);

        // No Outlet yet: nothing would be left without a point.
        $submit(1)->assertCreated();

        [, $outlet] = $this->unitWithOutlet($owner, 'Operations', 'Outlet Tanpa Titik');
        $submit(2)->assertUnprocessable()
            ->assertJsonValidationErrors(['configuration.personal_location_validation.latitude'])
            ->assertJsonPath('errors', fn (array $errors): bool => str_contains(
                $errors['configuration.personal_location_validation.latitude'][0], 'Outlet Tanpa Titik',
            ));

        $this->browserRequest()->postJson('/api/v1/management/scheduling/outlets/'.$outlet->getKey().'/policy', [
            'effective_from' => CarbonImmutable::today('Asia/Jakarta')->addDays(3)->toDateString(),
            'reason' => 'Titik outlet.',
            'overrides' => ['personal_location_validation' => [
                'required' => true, 'radius_meters' => 50, 'latitude' => -7.05, 'longitude' => 110.59,
            ]],
        ])->assertCreated();
        $submit(4)->assertCreated();
    }

    public function test_disabled_location_check_returns_a_readable_message(): void
    {
        [$user, , $owner] = $this->tenantWithOwner('Accepted message tenant');
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($user);

        $this->browserRequest()->postJson('/api/v1/management/scheduling/outlets/'.$outlet->getKey().'/policy', [
            'effective_from' => CarbonImmutable::today('Asia/Jakarta')->addDay()->toDateString(),
            'reason' => 'Coba matikan validasi lokasi.',
            'overrides' => ['personal_location_validation' => ['required' => false, 'radius_meters' => 100]],
        ])->assertUnprocessable()->assertJsonValidationErrors([
            'overrides.personal_location_validation.required' => 'Validasi lokasi absen harus tetap aktif.',
        ])->assertJsonMissing(['validation.accepted']);
    }

    public function test_policy_history_exposes_actor_name_without_changing_existing_fields(): void
    {
        [$user, , $owner] = $this->tenantWithOwner('Policy actor tenant');
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($user);
        $effectiveFrom = CarbonImmutable::today('Asia/Jakarta')->addDay()->toDateString();
        $this->browserRequest()->postJson('/api/v1/management/scheduling/policies/tenant', [
            'effective_from' => $effectiveFrom,
            'reason' => 'Kebijakan aktor.',
            'configuration' => [
                'late_tolerance_minutes' => 5,
                'check_in_window' => ['early_minutes' => 60, 'late_minutes' => 60],
                'attendance_mode' => 'kiosk',
                'personal_location_validation' => ['required' => true, 'radius_meters' => 100],
                'retroactive_request_limit_days' => 7,
                'operational_review' => ['schedule_change_reason_required' => true, 'minimum_notice_hours' => 24],
            ],
        ])->assertCreated();
        $this->browserRequest()->postJson('/api/v1/management/scheduling/outlets/'.$outlet->getKey().'/policy', [
            'effective_from' => $effectiveFrom,
            'reason' => 'Override aktor.',
            'overrides' => ['late_tolerance_minutes' => 8],
        ])->assertCreated();

        DB::enableQueryLog();
        DB::flushQueryLog();
        $payload = $this->browserRequest()->getJson(
            '/api/v1/management/scheduling/policies?outlet_id='.$outlet->getKey().'&effective_date='.$effectiveFrom,
        )->assertOk()->json();
        $queries = DB::getQueryLog();
        DB::disableQueryLog();

        $tenantVersion = collect($payload['history']['tenant_versions'])
            ->firstWhere('reason', 'Kebijakan aktor.');
        $outletVersion = collect($payload['history']['outlet_versions'])
            ->firstWhere('reason', 'Override aktor.');
        $this->assertNotNull($tenantVersion);
        $this->assertNotNull($outletVersion);
        $this->assertSame($user->getKey(), $tenantVersion['actor_user_id']);
        $this->assertSame($user->name, $tenantVersion['actor_name']);
        $this->assertSame('Kebijakan aktor.', $tenantVersion['reason']);
        $this->assertArrayHasKey('configuration', $tenantVersion);
        $this->assertSame($user->getKey(), $outletVersion['actor_user_id']);
        $this->assertSame($user->name, $outletVersion['actor_name']);
        $this->assertSame('Override aktor.', $outletVersion['reason']);
        $this->assertArrayHasKey('overrides', $outletVersion);

        $nameReads = collect($queries)->filter(fn (array $query): bool => preg_match(
            '/\\bfrom\\s+`?users`?\\b/i',
            $query['query'],
        ) === 1 && str_contains($query['query'], '`id` in'))->count();
        $this->assertSame(1, $nameReads, 'Policy history actor names must be resolved in one query.');
    }

    public function test_geofence_coordinates_require_a_complete_pair_without_partial_policy_writes(): void
    {
        [$user, , $owner] = $this->tenantWithOwner('Geofence validation tenant');
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($user);
        $tenantPolicyCount = DB::table('tenant_attendance_policy_versions')->count();

        $startDate = CarbonImmutable::today('UTC')->addDay();
        $configuration = static fn (array $coordinates): array => [
            'late_tolerance_minutes' => 5,
            'check_in_window' => ['early_minutes' => 60, 'late_minutes' => 60],
            'attendance_mode' => 'kiosk',
            'personal_location_validation' => [
                'required' => true,
                'radius_meters' => 100,
                ...$coordinates,
            ],
            'retroactive_request_limit_days' => 7,
            'operational_review' => [
                'schedule_change_reason_required' => true,
                'minimum_notice_hours' => 24,
            ],
        ];
        $submitTenantPolicy = fn (int $dayOffset, array $coordinates) => $this->browserRequest()->postJson(
            '/api/v1/management/scheduling/policies/tenant',
            [
                'effective_from' => $startDate->addDays($dayOffset)->toDateString(),
                'reason' => 'Validasi pasangan koordinat.',
                'configuration' => $configuration($coordinates),
            ],
        );

        $submitTenantPolicy(0, ['latitude' => 0, 'longitude' => 0])->assertCreated();
        $submitTenantPolicy(1, ['latitude' => 90, 'longitude' => 180])->assertCreated();
        $submitTenantPolicy(2, [])->assertCreated();
        $submitTenantPolicy(3, ['latitude' => null, 'longitude' => null])->assertCreated();
        $this->assertDatabaseCount('tenant_attendance_policy_versions', $tenantPolicyCount + 4);

        $invalidCoordinates = [
            [['latitude' => -6.2], ['configuration.personal_location_validation']],
            [['longitude' => 106.8], ['configuration.personal_location_validation']],
            [
                ['latitude' => 'not-a-coordinate', 'longitude' => 106.8],
                ['configuration.personal_location_validation.latitude'],
            ],
            [
                ['latitude' => 91, 'longitude' => 181],
                [
                    'configuration.personal_location_validation.latitude',
                    'configuration.personal_location_validation.longitude',
                ],
            ],
        ];

        foreach ($invalidCoordinates as $index => [$coordinates, $fields]) {
            $submitTenantPolicy(4 + $index, $coordinates)
                ->assertUnprocessable()
                ->assertJsonValidationErrors($fields);
        }
        $this->assertDatabaseCount('tenant_attendance_policy_versions', $tenantPolicyCount + 4);

        $outletDate = $startDate->addDays(1)->toDateString();
        $this->browserRequest()->postJson('/api/v1/management/scheduling/outlets/'.$outlet->getKey().'/policy', [
            'effective_from' => $outletDate,
            'reason' => 'Koordinat outlet yang valid.',
            'overrides' => [
                'personal_location_validation' => ['latitude' => 0, 'longitude' => 0],
            ],
        ])->assertCreated();
        $this->assertDatabaseCount('outlet_attendance_policy_versions', 1);

        $invalidOutletDate = $startDate->addDays(8)->toDateString();
        $this->browserRequest()->postJson('/api/v1/management/scheduling/outlets/'.$outlet->getKey().'/policy', [
            'effective_from' => $invalidOutletDate,
            'reason' => 'Koordinat parsial harus ditolak.',
            'overrides' => [
                'personal_location_validation' => ['latitude' => -6.2],
            ],
        ])->assertUnprocessable()->assertJsonValidationErrors('overrides.personal_location_validation');

        $this->assertDatabaseCount('outlet_attendance_policy_versions', 1);
        $effectivePolicy = $this->browserRequest()->getJson(
            '/api/v1/management/scheduling/policies?outlet_id='.$outlet->getKey().'&effective_date='.$invalidOutletDate,
        )->assertOk();
        $this->assertSame(
            0.0,
            (float) $effectivePolicy->json('effective.configuration.personal_location_validation.latitude'),
        );
        $this->assertSame(
            0.0,
            (float) $effectivePolicy->json('effective.configuration.personal_location_validation.longitude'),
        );
    }

    public function test_outlet_radius_accepts_ten_meters_and_rejects_smaller(): void
    {
        [$user, , $owner] = $this->tenantWithOwner('Small radius tenant');
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($user);
        $startDate = CarbonImmutable::today('UTC')->addDay();
        $submit = fn (int $dayOffset, int $radius) => $this->browserRequest()->postJson('/api/v1/management/scheduling/outlets/'.$outlet->getKey().'/policy', [
            'effective_from' => $startDate->addDays($dayOffset)->toDateString(),
            'reason' => 'Radius kecil untuk toko kecil.',
            'overrides' => ['personal_location_validation' => ['radius_meters' => $radius, 'latitude' => -6.2, 'longitude' => 106.8]],
        ]);

        $submit(0, 9)->assertUnprocessable()->assertJsonValidationErrors('overrides.personal_location_validation.radius_meters');
        $this->assertDatabaseCount('outlet_attendance_policy_versions', 0);
        $submit(0, 10)->assertCreated();
        $this->assertDatabaseCount('outlet_attendance_policy_versions', 1);
        $this->assertSame(10, SchedulingDefaults::MIN_GEOFENCE_METERS);
    }

    public function test_tenant_isolation_supervisor_outlet_scopes_and_employee_read_only_access_are_enforced(): void
    {
        [, , $ownerA] = $this->tenantWithOwner('Tenant A');
        [, $outletA] = $this->unitWithOutlet($ownerA, 'Unit A', 'Outlet A');
        [, $outletB] = $this->unitWithOutlet($ownerA, 'Unit B', 'Outlet B');
        $employee = app(OrganizationService::class)->registerEmployee($ownerA, 'Employee A');
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($ownerA, $employee, $outletA, now()->subDay());
        [, , $ownerB] = $this->tenantWithOwner('Tenant B');
        [, $foreignOutlet] = $this->unitWithOutlet($ownerB, 'Unit B', 'Outlet B');
        $date = CarbonImmutable::today('UTC')->addDays(2);
        $foreignShift = app(ShiftTemplateService::class)->create(
            $ownerB, 'Shift sama', '09:00:00', '17:00:00', false, $date->toDateString(), 'Shift tenant B',
        )->versions->first();
        $localShift = app(ShiftTemplateService::class)->create(
            $ownerA, 'Shift sama', '09:00:00', '17:00:00', false, $date->toDateString(), 'Shift tenant A',
        )->versions->first();
        $this->assertNotSame($foreignShift->getKey(), $localShift->getKey());

        [$supervisorUser, $supervisor] = $this->membershipFor($ownerA, TenantRole::Supervisor);
        app(TenantMembershipService::class)->assignSupervisorOutletScope($ownerA, $supervisor, $outletA);
        $this->loginAs($supervisorUser);
        $this->browserRequest()->getJson('/api/v1/management/scheduling/context')->assertOk()
            ->assertJsonCount(1, 'outlets')->assertJsonPath('outlets.0.id', $outletA->getKey());
        $weekStart = $date->startOfWeek()->toDateString();
        $this->browserRequest()->withHeader('Idempotency-Key', 'sup-unscoped')->putJson(
            '/api/v1/management/scheduling/planner/outlets/'.$outletB->getKey().'/weeks/'.$weekStart.'/draft',
            ['expected_version' => 0, 'entries' => [], 'reason' => 'Tidak berwenang.'],
        )->assertForbidden();
        $this->browserRequest()->putJson('/api/v1/management/scheduling/outlets/'.$outletA->getKey().'/min-staff', [
            'min_staff' => ['1' => 2], 'reason' => 'Tidak berwenang.',
        ])->assertForbidden();
        $this->browserRequest()->postJson('/api/v1/management/scheduling/policies/tenant', [
            'effective_from' => $date->toDateString(), 'reason' => 'Tidak berwenang.',
            'configuration' => [],
        ])->assertForbidden();
        $this->browserRequest()->postJson('/api/v1/management/scheduling/outlets/'.$foreignOutlet->getKey().'/policy', [
            'effective_from' => $date->toDateString(), 'reason' => 'Tenant asing.', 'overrides' => ['late_tolerance_minutes' => 10],
        ])->assertForbidden();

        [$employeeUser, $employeeMembership] = $this->membershipFor($ownerA, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($ownerA, $employeeMembership, $employee);
        $this->loginAs($employeeUser);
        $this->browserRequest()->getJson('/api/v1/management/scheduling/me/week?week_start='.$weekStart)
            ->assertOk()->assertJsonPath('days.0.employee_id', $employee->getKey());
        $this->browserRequest()->withHeader('Idempotency-Key', 'emp-draft')->putJson(
            '/api/v1/management/scheduling/planner/outlets/'.$outletA->getKey().'/weeks/'.$weekStart.'/draft',
            ['expected_version' => 0, 'entries' => [], 'reason' => 'Karyawan tidak dapat mengubah jadwal.'],
        )->assertForbidden();
        $this->browserRequest()->putJson('/api/v1/management/scheduling/outlets/'.$outletA->getKey().'/min-staff', [
            'min_staff' => ['1' => 2], 'reason' => 'Karyawan tidak dapat mengubah target.',
        ])->assertForbidden();
    }

    public function test_holiday_reference_does_not_close_outlet_and_closure_conflict_is_reported(): void
    {
        [$user, , $owner] = $this->tenantWithOwner('Calendar tenant');
        [, $outlet] = $this->unitWithOutlet($owner);
        $employee = app(OrganizationService::class)->registerEmployee($owner, 'Calendar employee');
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($owner, $employee, $outlet, now()->subDay());
        $workDate = CarbonImmutable::today('UTC')->addDays(2);
        $shift = app(ShiftTemplateService::class)->create(
            $owner, 'Siang', '10:00:00', '18:00:00', false, $workDate->toDateString(), 'Shift kalender',
        )->versions->first();
        $this->publishTestSchedule($owner, $outlet, [[
            'employee_id' => (int) $employee->getKey(),
            'work_date' => $workDate->toDateString(),
            'status' => 'work',
            'shift_template_version_id' => (int) $shift->getKey(),
        ]]);
        $this->loginAs($user);
        $holiday = $this->browserRequest()->postJson('/api/v1/management/scheduling/holidays', [
            'holiday_date' => $workDate->toDateString(), 'name' => 'Hari Referensi', 'region' => 'Nasional',
        ])->assertCreated()->json('holiday_reference');
        $this->browserRequest()->getJson('/api/v1/management/scheduling/holidays?from='.$workDate->toDateString().'&to='.$workDate->toDateString())
            ->assertOk()
            ->assertJsonCount(1, 'holidays')
            ->assertJsonPath('holidays.0.name', 'Hari Referensi');

        $beforeClosure = app(EffectiveScheduleResolver::class)->resolve(
            (int) $owner->tenant_id, (int) $employee->getKey(), $workDate->toDateString(), (int) $outlet->getKey(),
        )->toArray();
        $this->assertTrue($beforeClosure['outlet_operating']);
        $this->assertSame('Hari Referensi', $beforeClosure['holiday_references'][0]['name']);
        $this->assertSame([], $beforeClosure['conflicts']);

        $this->browserRequest()->postJson('/api/v1/management/scheduling/calendar/exceptions', [
            'outlet_id' => $outlet->getKey(), 'calendar_date' => $workDate->toDateString(),
            'status' => 'closed', 'holiday_reference_id' => $holiday['id'], 'reason' => 'Outlet tutup pada tanggal ini.',
        ])->assertCreated();
        $afterClosure = app(EffectiveScheduleResolver::class)->resolve(
            (int) $owner->tenant_id, (int) $employee->getKey(), $workDate->toDateString(), (int) $outlet->getKey(),
        )->toArray();
        $this->assertFalse($afterClosure['outlet_operating']);
        $this->assertSame('outlet_closed', $afterClosure['conflicts'][0]);
    }

    public function test_overnight_shift_cannot_overlap_the_next_workday_and_invalid_durations_are_rejected(): void
    {
        [$user, , $owner] = $this->tenantWithOwner('Overnight tenant');
        [, $outlet] = $this->unitWithOutlet($owner);
        $employee = app(OrganizationService::class)->registerEmployee($owner, 'Night employee');
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($owner, $employee, $outlet, now()->subDay());
        $sunday = CarbonImmutable::today('UTC')->addDay();
        while ((int) $sunday->isoWeekday() !== 7) {
            $sunday = $sunday->addDay();
        }
        $nightShift = app(ShiftTemplateService::class)->create(
            $owner, 'Malam', '20:00:00', '04:00:00', true, $sunday->toDateString(), 'Shift lintas hari',
        )->versions->first();
        $morningShift = app(ShiftTemplateService::class)->create(
            $owner, 'Dini hari', '03:30:00', '09:00:00', false, $sunday->toDateString(), 'Shift pagi',
        )->versions->first();
        $this->loginAs($user);
        $nextMonday = $sunday->addDay();
        $this->publishTestSchedule($owner, $outlet, [[
            'employee_id' => (int) $employee->getKey(),
            'work_date' => $sunday->toDateString(),
            'status' => 'work',
            'shift_template_version_id' => (int) $nightShift->getKey(),
        ]]);
        $url = '/api/v1/management/scheduling/planner/outlets/'.$outlet->getKey().'/weeks/'.$nextMonday->toDateString();
        $this->browserRequest()->withHeader('Idempotency-Key', 'overnight-draft')->putJson($url.'/draft', [
            'expected_version' => 0,
            'entries' => [[
                'employee_id' => $employee->getKey(),
                'work_date' => $nextMonday->toDateString(),
                'status' => 'work',
                'shift_template_version_id' => $morningShift->getKey(),
            ]],
            'reason' => 'Shift Senin dini hari.',
        ])->assertOk();
        $this->browserRequest()->withHeader('Idempotency-Key', 'overnight-publish')->postJson($url.'/publish', [
            'expected_version' => 1,
            'expected_published_revision_id' => null,
            'reason' => 'Tolak tabrakan lintas malam.',
        ])->assertUnprocessable()->assertJsonValidationErrors('entries');
        $this->browserRequest()->postJson('/api/v1/management/scheduling/shifts', [
            'name' => 'Durasi nol', 'start_time' => '09:00', 'end_time' => '09:00',
            'crosses_midnight' => false, 'effective_from' => $sunday->toDateString(), 'reason' => 'Uji batas durasi.',
        ])->assertUnprocessable()->assertJsonValidationErrors('end_time');
        $this->assertDatabaseMissing('shift_templates', [
            'tenant_id' => $owner->tenant_id,
            'name' => 'Durasi nol',
        ]);
    }

    private function loginAs(User $user): void
    {
        $login = $this->browserRequest()->postJson('/api/v1/auth/login', [
            'identifier' => $user->email, 'password' => 'password',
        ])->assertOk();
        $this->captureSessionCookie($login);
    }

    private function browserRequest(): static
    {
        return $this->withCredentials()->withHeaders([
            'Origin' => 'http://localhost:3000',
            'Referer' => 'http://localhost:3000/',
        ]);
    }

    private function captureSessionCookie(TestResponse $response): void
    {
        $sessionCookie = $response->getCookie(config('session.cookie'));
        if ($sessionCookie !== null) {
            $this->withCookie(config('session.cookie'), $sessionCookie->getValue());
        }
        Auth::forgetGuards();
    }
}
