<?php

namespace Tests\Feature\S6;

use App\Data\AttendanceActor;
use App\Enums\TenantRole;
use App\Models\AttendanceEvidence;
use App\Models\Employee;
use App\Models\Outlet;
use App\Models\TenantMembership;
use App\Models\User;
use App\Services\AttendancePolicyService;
use App\Services\AttendanceService;
use App\Services\EmployeeOutletAssignmentService;
use App\Services\OrganizationService;
use App\Services\TenantMembershipService;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\BuildsTenantFixtures;
use Tests\TestCase;

class AttendanceBoardTest extends TestCase
{
    use BuildsTenantFixtures, RefreshDatabase;

    private const POLICY_LAT = -6.2;

    private const POLICY_LNG = 106.816666;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_owner_sees_every_outlet_with_the_full_roster_including_belum(): void
    {
        $today = CarbonImmutable::today('Asia/Jakarta')->toDateString();
        [$ownerUser, , $owner] = $this->tenantWithOwner('Papan tenant owner');
        [, $outletA] = $this->unitWithOutlet($owner, 'Unit A', 'Outlet A');
        [, $outletB] = $this->unitWithOutlet($owner, 'Unit B', 'Outlet B');
        $this->policyFor($owner, $outletA, $today);
        $this->policyFor($owner, $outletB, $today);
        $employeeA = $this->employeeAt($owner, $outletA, 'Karyawan A');
        $employeeB = $this->employeeAt($owner, $outletB, 'Karyawan B');

        $this->loginAs($ownerUser);
        $board = $this->browserRequest()->getJson('/api/v1/management/attendance/board?date='.$today)->assertOk();

        $this->assertSame($today, $board->json('date'));
        $this->assertEqualsCanonicalizing(
            [(int) $outletA->getKey(), (int) $outletB->getKey()],
            array_column($board->json('outlets'), 'id'),
        );
        $this->assertSame('Papan tenant owner', DB::table('tenants')->where('id', $owner->tenant_id)->value('name'));
        $employeeIds = array_column($board->json('employees'), 'employee_id');
        $this->assertEqualsCanonicalizing(
            [(int) $employeeA->getKey(), (int) $employeeB->getKey()],
            $employeeIds,
        );
        foreach ($board->json('employees') as $row) {
            $this->assertSame('belum', $row['state']);
            $this->assertNull($row['session']);
            $this->assertNull($row['photo_url']);
        }
        // Outlet point/radius come from the effective policy, not the outlet row.
        foreach ($board->json('outlets') as $outlet) {
            $this->assertSame(100, $outlet['radius_meters']);
            $this->assertEqualsWithDelta(self::POLICY_LAT, $outlet['latitude'], 0.0000001);
            $this->assertEqualsWithDelta(self::POLICY_LNG, $outlet['longitude'], 0.0000001);
        }
    }

    public function test_supervisor_sees_only_scoped_outlets_and_is_forbidden_out_of_scope(): void
    {
        $today = CarbonImmutable::today('Asia/Jakarta')->toDateString();
        [, , $owner] = $this->tenantWithOwner('Papan tenant supervisor');
        [, $outletA] = $this->unitWithOutlet($owner, 'Unit A', 'Outlet A');
        [, $outletB] = $this->unitWithOutlet($owner, 'Unit B', 'Outlet B');
        $this->policyFor($owner, $outletA, $today);
        $this->policyFor($owner, $outletB, $today);
        $employeeA = $this->employeeAt($owner, $outletA, 'Karyawan A');
        $this->employeeAt($owner, $outletB, 'Karyawan B');
        [$supervisorUser, $supervisor] = $this->membershipFor($owner, TenantRole::Supervisor);
        app(TenantMembershipService::class)->assignSupervisorOutletScope($owner, $supervisor, $outletA);

        $this->loginAs($supervisorUser);
        $board = $this->browserRequest()->getJson('/api/v1/management/attendance/board?date='.$today)->assertOk();
        $this->assertSame([(int) $outletA->getKey()], array_column($board->json('outlets'), 'id'));
        $this->assertSame([(int) $employeeA->getKey()], array_column($board->json('employees'), 'employee_id'));

        $this->browserRequest()->getJson('/api/v1/management/attendance/board?date='.$today.'&outlet_ids[]='.$outletB->getKey())
            ->assertForbidden();
        $this->browserRequest()->getJson('/api/v1/management/attendance/board?date='.$today.'&outlet_ids[]='.$outletA->getKey())
            ->assertOk()->assertJsonCount(1, 'outlets');
    }

    public function test_employee_role_cannot_read_the_board(): void
    {
        $today = CarbonImmutable::today('Asia/Jakarta')->toDateString();
        [, , $owner] = $this->tenantWithOwner('Papan tenant karyawan');
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->policyFor($owner, $outlet, $today);
        [$employeeUser] = $this->membershipFor($owner, TenantRole::Employee);

        $this->loginAs($employeeUser);
        $this->browserRequest()->getJson('/api/v1/management/attendance/board?date='.$today)->assertForbidden();
    }

    public function test_states_transition_from_belum_to_bekerja_to_pulang(): void
    {
        $today = CarbonImmutable::today('Asia/Jakarta');
        $date = $today->toDateString();
        [$ownerUser, , $owner] = $this->tenantWithOwner('Papan tenant status');
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->policyFor($owner, $outlet, $date);
        $employee = $this->employeeAt($owner, $outlet, 'Karyawan Status');
        [$employeeUser, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);
        $this->loginAs($ownerUser);
        $state = fn (): string => $this->stateOf(
            $this->browserRequest()->getJson('/api/v1/management/attendance/board?date='.$date)->assertOk(),
            $employee,
        );
        $this->assertSame('belum', $state());

        Carbon::setTestNow($today->setTime(8, 0));
        app(AttendanceService::class)->checkIn(
            AttendanceActor::personal($membership), $employee, $outlet, (string) Str::uuid(),
            $this->location(self::POLICY_LAT, self::POLICY_LNG), null,
        );
        $this->assertSame('bekerja', $state());

        Carbon::setTestNow($today->setTime(17, 0));
        app(AttendanceService::class)->checkOut(
            AttendanceActor::personal($membership), $employee, (string) Str::uuid(),
            $this->location(self::POLICY_LAT, self::POLICY_LNG), null,
        );
        $this->assertSame('pulang', $state());
    }

    public function test_distance_is_measured_against_the_effective_policy_point(): void
    {
        $today = CarbonImmutable::today('Asia/Jakarta');
        $date = $today->toDateString();
        [$ownerUser, , $owner] = $this->tenantWithOwner('Papan tenant jarak');
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->policyFor($owner, $outlet, $date);
        $employee = $this->employeeAt($owner, $outlet, 'Karyawan Jarak');
        [, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);

        // ~55.6 m north of the policy point (0.0005 degree of latitude), still inside the
        // 100 m radius so the check-in is accepted.
        $offsetLatitude = self::POLICY_LAT + 0.0005;
        Carbon::setTestNow($today->setTime(8, 0));
        app(AttendanceService::class)->checkIn(
            AttendanceActor::personal($membership), $employee, $outlet, (string) Str::uuid(),
            $this->location($offsetLatitude, self::POLICY_LNG), null,
        );

        $this->loginAs($ownerUser);
        $board = $this->browserRequest()->getJson('/api/v1/management/attendance/board?date='.$date)->assertOk();
        $row = $this->employeeRow($board, $employee);
        $this->assertNotNull($row['session']['check_in']);
        $this->assertEqualsWithDelta(55.6, $row['session']['check_in']['distance_meters'], 0.5);
        $this->assertEqualsWithDelta(10.0, $row['session']['check_in']['accuracy_meters'], 0.01);
        $this->assertArrayNotHasKey('latitude', $row['session']['check_in']);
        $this->assertArrayNotHasKey('longitude', $row['session']['check_in']);
        $this->assertNull($row['session']['check_out']);

        // The outlet point is legitimate, but the employee's GPS position is never exposed.
        $employeesPayload = json_encode($board->json('employees'), JSON_THROW_ON_ERROR);
        $this->assertStringNotContainsString('latitude', $employeesPayload);
        $this->assertStringNotContainsString('longitude', $employeesPayload);
    }

    public function test_expired_photo_reports_photo_available_false(): void
    {
        Storage::fake('local');
        $today = CarbonImmutable::today('Asia/Jakarta');
        $date = $today->toDateString();
        [$ownerUser, , $owner] = $this->tenantWithOwner('Papan tenant foto');
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->policyFor($owner, $outlet, $date);
        $employee = $this->employeeAt($owner, $outlet, 'Karyawan Foto');
        [, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);

        Carbon::setTestNow($today->setTime(8, 0));
        app(AttendanceService::class)->checkIn(
            AttendanceActor::personal($membership), $employee, $outlet, (string) Str::uuid(),
            $this->location(self::POLICY_LAT, self::POLICY_LNG), $this->photo(),
        );
        $evidence = AttendanceEvidence::query()->sole();
        $this->assertNotNull($evidence->expires_at);

        $this->loginAs($ownerUser);
        $board = fn () => $this->employeeRow(
            $this->browserRequest()->getJson('/api/v1/management/attendance/board?date='.$date)->assertOk(),
            $employee,
        );
        $this->assertTrue($board()['session']['check_in']['photo_available']);

        Carbon::setTestNow(CarbonImmutable::instance($evidence->expires_at)->addMinute());
        $row = $board();
        $this->assertFalse($row['session']['check_in']['photo_available']);
        $this->assertNotNull($row['session']['check_in']['expires_at']);
    }

    public function test_wib_date_boundary_keeps_a_late_evening_event_on_the_same_day(): void
    {
        // 23:30 WIB on 2026-11-28 is 16:30 UTC the same day and must stay on 2026-11-28.
        $wibDate = '2026-11-28';
        Carbon::setTestNow(CarbonImmutable::parse('2026-11-28T23:30:00+07:00'));
        [, , $owner] = $this->tenantWithOwner('Papan tenant batas');
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->policyFor($owner, $outlet, $wibDate);
        $employee = $this->employeeAt($owner, $outlet, 'Karyawan Malam');
        [, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);
        app(AttendanceService::class)->checkIn(
            AttendanceActor::personal($membership), $employee, $outlet, (string) Str::uuid(),
            $this->location(self::POLICY_LAT, self::POLICY_LNG), null,
        );

        // The board's default date (today in Asia/Jakarta) must equal the WIB day.
        $this->loginAs($owner->user);
        $board = $this->browserRequest()->getJson('/api/v1/management/attendance/board')->assertOk();
        $this->assertSame($wibDate, $board->json('date'));
        $row = $this->employeeRow($board, $employee);
        $this->assertSame('bekerja', $row['state']);
        $this->assertSame('2026-11-28T16:30:00+00:00', $row['session']['check_in']['recorded_at']);
    }

    public function test_query_count_is_bounded_regardless_of_employee_count(): void
    {
        $today = CarbonImmutable::today('Asia/Jakarta')->toDateString();
        [$ownerUser, , $owner] = $this->tenantWithOwner('Papan tenant efisiensi');
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->policyFor($owner, $outlet, $today);
        for ($index = 1; $index <= 12; $index++) {
            $this->employeeAt($owner, $outlet, 'Karyawan Efisiensi '.$index);
        }

        $this->loginAs($ownerUser);
        DB::enableQueryLog();
        DB::flushQueryLog();
        $board = $this->browserRequest()->getJson('/api/v1/management/attendance/board?date='.$today)->assertOk();
        $queries = DB::getQueryLog();
        DB::disableQueryLog();

        $this->assertCount(12, $board->json('employees'));
        $this->assertLessThanOrEqual(60, count($queries), 'Board reads must not add queries per employee.');
    }

    public function test_management_index_exposes_evidence_metadata(): void
    {
        Storage::fake('local');
        $today = CarbonImmutable::today('Asia/Jakarta');
        $date = $today->toDateString();
        [$ownerUser, , $owner] = $this->tenantWithOwner('Papan tenant metadata');
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->policyFor($owner, $outlet, $date);
        $employee = $this->employeeAt($owner, $outlet, 'Karyawan Metadata');
        [, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);

        $offsetLatitude = self::POLICY_LAT + 0.0005;
        Carbon::setTestNow($today->setTime(8, 0));
        app(AttendanceService::class)->checkIn(
            AttendanceActor::personal($membership), $employee, $outlet, (string) Str::uuid(),
            $this->location($offsetLatitude, self::POLICY_LNG), $this->photo(),
        );
        Carbon::setTestNow($today->setTime(17, 0));
        app(AttendanceService::class)->checkOut(
            AttendanceActor::personal($membership), $employee, (string) Str::uuid(),
            $this->location(self::POLICY_LAT, self::POLICY_LNG), null,
        );

        $this->loginAs($ownerUser);

        $indexUrl = '/api/v1/management/attendance?outlet_id='.$outlet->getKey().'&from='.$date.'&to='.$date;
        $events = $this->browserRequest()->getJson($indexUrl)->assertOk()->json('sessions.0.events');
        $this->assertCount(2, $events);
        $checkIn = collect($events)->firstWhere('type', 'check_in');
        $this->assertArrayHasKey('has_evidence', $checkIn, 'Legacy field must remain.');
        $this->assertTrue($checkIn['available']);
        $this->assertArrayHasKey('expires_at', $checkIn);
        $this->assertTrue($checkIn['has_evidence']);
        $this->assertEqualsWithDelta(55.6, $checkIn['distance_meters'], 0.5);
        $this->assertEqualsWithDelta(10.0, $checkIn['accuracy_meters'], 0.01);
        $this->assertArrayNotHasKey('storage_path', $checkIn);
        $this->assertArrayNotHasKey('latitude', $checkIn);
        $this->assertArrayNotHasKey('longitude', $checkIn);
        $eventsPayload = json_encode($events, JSON_THROW_ON_ERROR);
        $this->assertStringNotContainsString('latitude', $eventsPayload);
        $this->assertStringNotContainsString('longitude', $eventsPayload);
    }

    public function test_report_rows_expose_evidence_metadata(): void
    {
        Storage::fake('local');
        $today = CarbonImmutable::today('Asia/Jakarta');
        $date = $today->toDateString();
        [$ownerUser, , $owner] = $this->tenantWithOwner('Papan tenant laporan');
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->policyFor($owner, $outlet, $date);
        $employee = $this->employeeAt($owner, $outlet, 'Karyawan Laporan');
        [, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);

        $offsetLatitude = self::POLICY_LAT + 0.0005;
        Carbon::setTestNow($today->setTime(8, 0));
        app(AttendanceService::class)->checkIn(
            AttendanceActor::personal($membership), $employee, $outlet, (string) Str::uuid(),
            $this->location($offsetLatitude, self::POLICY_LNG), $this->photo(),
        );
        Carbon::setTestNow($today->setTime(17, 0));
        app(AttendanceService::class)->checkOut(
            AttendanceActor::personal($membership), $employee, (string) Str::uuid(),
            $this->location(self::POLICY_LAT, self::POLICY_LNG), null,
        );

        $this->loginAs($ownerUser);
        $reportUrl = '/api/v1/management/reports/attendance?from='.$date.'&to='.$date;
        $row = $this->browserRequest()->getJson($reportUrl)->assertOk()->json('data.0');
        $rowEvents = $row['sessions'][0]['events'];
        $this->assertCount(2, $rowEvents);
        $reportCheckIn = collect($rowEvents)->firstWhere('type', 'check_in');
        $this->assertSame([
            'id', 'type', 'origin', 'recorded_at', 'available', 'expires_at',
            'accuracy_meters', 'distance_meters',
        ], array_keys($reportCheckIn));
        $this->assertTrue($reportCheckIn['available']);
        $this->assertEqualsWithDelta(55.6, $reportCheckIn['distance_meters'], 0.5);
        $this->assertStringNotContainsString('storage_path', json_encode($row, JSON_THROW_ON_ERROR));
        $this->assertStringNotContainsString('latitude', json_encode($rowEvents, JSON_THROW_ON_ERROR));
        $this->assertStringNotContainsString('longitude', json_encode($rowEvents, JSON_THROW_ON_ERROR));
    }

    public function test_board_places_cross_outlet_checkin_under_target_outlet_with_origin_and_respects_scope(): void
    {
        Storage::fake('local');
        $today = CarbonImmutable::today('Asia/Jakarta');
        $date = $today->toDateString();
        [$ownerUser, , $owner] = $this->tenantWithOwner('Papan lintas outlet');
        [, $outletA] = $this->unitWithOutlet($owner, 'Unit A', 'Outlet A');
        [, $outletB] = $this->unitWithOutlet($owner, 'Unit B', 'Outlet B');
        $this->policyFor($owner, $outletA, $date);
        $this->policyFor($owner, $outletB, $date);
        $employee = $this->employeeAt($owner, $outletA, 'Karyawan Bantu');
        [, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);

        Carbon::setTestNow($today->setTime(8, 0));
        $checkIn = app(AttendanceService::class)->checkIn(
            AttendanceActor::personal($membership),
            $employee,
            $outletB,
            (string) Str::uuid(),
            $this->location(self::POLICY_LAT, self::POLICY_LNG),
            $this->photo(),
            'bantu_outlet',
        );
        $this->assertSame(201, $checkIn['status']);

        $this->loginAs($ownerUser);
        $board = $this->browserRequest()->getJson('/api/v1/management/attendance/board?date='.$date)->assertOk();
        $rowsForEmployee = collect($board->json('employees'))->where('employee_id', (int) $employee->getKey())->values();
        $this->assertCount(1, $rowsForEmployee, 'Employee should appear once at target outlet rather than duplicated as belum at home.');
        $row = $rowsForEmployee->first();
        $this->assertSame((int) $outletB->getKey(), $row['outlet_id']);
        $this->assertSame('bekerja', $row['state']);
        $this->assertSame(['id' => (int) $outletA->getKey(), 'name' => 'Outlet A'], $row['session']['home_outlet']);
        $this->assertSame('bantu_outlet', $row['session']['cross_outlet_reason']);
        $this->assertNull($row['session']['cross_outlet_note']);
        $this->assertContains('cross_outlet_checkin', $row['session']['review_indicators']);

        // Supervisor scoped only to Outlet B sees the cross-outlet session.
        [$supervisorBUser, $supervisorB] = $this->membershipFor($owner, TenantRole::Supervisor);
        app(TenantMembershipService::class)->assignSupervisorOutletScope($owner, $supervisorB, $outletB);
        $this->loginAs($supervisorBUser);
        $boardB = $this->browserRequest()->getJson('/api/v1/management/attendance/board?date='.$date)->assertOk();
        $this->assertSame((int) $outletB->getKey(), $this->employeeRow($boardB, $employee)['outlet_id']);

        // Supervisor scoped only to Outlet A does not leak Outlet B's cross-outlet session.
        [$supervisorAUser, $supervisorA] = $this->membershipFor($owner, TenantRole::Supervisor);
        app(TenantMembershipService::class)->assignSupervisorOutletScope($owner, $supervisorA, $outletA);
        $this->loginAs($supervisorAUser);
        $boardA = $this->browserRequest()->getJson('/api/v1/management/attendance/board?date='.$date)->assertOk();
        $rowA = $this->employeeRow($boardA, $employee);
        $this->assertSame((int) $outletA->getKey(), $rowA['outlet_id']);
        $this->assertSame('belum', $rowA['state']);
        $this->assertNull($rowA['session']);
    }

    private function employeeRow(TestResponse $board, Employee $employee): array
    {
        $row = collect($board->json('employees'))->firstWhere('employee_id', (int) $employee->getKey());
        $this->assertNotNull($row, 'Employee must appear on the board.');

        return $row;
    }

    private function stateOf(TestResponse $board, Employee $employee): string
    {
        return $this->employeeRow($board, $employee)['state'];
    }

    private function policyFor(TenantMembership $owner, Outlet $outlet, string $date): void
    {
        app(AttendancePolicyService::class)->createOutletVersion($owner, $outlet, $date, [
            'attendance_mode' => 'hybrid',
            'personal_location_validation' => [
                'required' => true,
                'radius_meters' => 100,
                'latitude' => self::POLICY_LAT,
                'longitude' => self::POLICY_LNG,
            ],
        ], 'Fixture papan kehadiran');
    }

    private function employeeAt(TenantMembership $owner, Outlet $outlet, string $name): Employee
    {
        $employee = app(OrganizationService::class)->registerEmployee($owner, $name);
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet(
            $owner, $employee, $outlet, CarbonImmutable::now('UTC')->subDay(),
        );

        return $employee;
    }

    /** @return array{status: string, latitude: float, longitude: float, accuracy_meters: float} */
    private function location(float $latitude, float $longitude): array
    {
        return ['status' => 'provided', 'latitude' => $latitude, 'longitude' => $longitude, 'accuracy_meters' => 10];
    }

    private function photo(): UploadedFile
    {
        return UploadedFile::fake()->image('board-evidence.jpg', 640, 480);
    }

    private function loginAs(User $user): void
    {
        $login = $this->browserRequest()->postJson('/api/v1/auth/login', [
            'identifier' => $user->email,
            'password' => 'password',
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
        $cookie = $response->getCookie(config('session.cookie'));
        if ($cookie !== null) {
            $this->withCookie(config('session.cookie'), $cookie->getValue());
        }
        Auth::forgetGuards();
    }
}
