<?php

namespace Tests\Feature\S5;

use App\Data\AttendanceActor;
use App\Enums\TenantRole;
use App\Models\ApprovalRequest;
use App\Models\AttendanceSession;
use App\Models\User;
use App\Services\AttendancePolicyService;
use App\Services\AttendanceService;
use App\Services\EffectiveAttendanceProjectionService;
use App\Services\EmployeeOutletAssignmentService;
use App\Services\EmployeeScheduleService;
use App\Services\OrganizationService;
use App\Services\ShiftTemplateService;
use App\Services\TenantMembershipService;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\BuildsTenantFixtures;
use Tests\TestCase;

class ApprovalQueueStateTest extends TestCase
{
    use BuildsTenantFixtures, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['features.kiosk_enabled' => true]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_queue_is_not_finalized_then_finalized_with_fields_filled(): void
    {
        $fixture = $this->fixture();
        $today = $fixture['today'];
        $todayRequest = $this->overtimeRequest($fixture, $today->toDateString(), 'Permintaan lembur hari ini.');
        $tomorrowRequest = $this->overtimeRequest($fixture, $today->addDay()->toDateString(), 'Permintaan lembur besok.');

        $this->loginAs($fixture['ownerUser']);
        $row = $this->rowFor($this->queue(), (int) $todayRequest->getKey());
        $this->assertFalse($row['finalized']);
        $this->assertNull($row['finalization']);

        $outcome = $this->finalize($fixture, $today->toDateString());

        // Another request on a different work date must not inherit this finalization.
        $other = $this->rowFor($this->queue(), (int) $tomorrowRequest->getKey());
        $this->assertFalse($other['finalized']);

        $detail = $this->browserRequest()->getJson('/api/v1/management/approvals/'.$todayRequest->getKey())
            ->assertOk()->json('request');
        $this->assertTrue($detail['finalized']);
        $this->assertSame(1, $detail['finalization']['revision']);
        $this->assertSame($outcome, $detail['finalization']['outcome']);
        $this->assertSame('Hasil kehadiran ditinjau.', $detail['finalization']['reason']);
        $this->assertSame($fixture['ownerUser']->name, $detail['finalization']['finalized_by_name']);
        $this->assertNotEmpty($detail['finalization']['finalized_at']);
    }

    public function test_source_and_case_type_are_derived_for_each_shape(): void
    {
        $fixture = $this->fixture();
        $today = $fixture['today'];
        [$supervisorUser, $supervisor] = $this->membershipFor($fixture['owner'], TenantRole::Supervisor);
        app(TenantMembershipService::class)->assignSupervisorOutletScope($fixture['owner'], $supervisor, $fixture['outlet']);

        $employeeRequest = $this->overtimeRequest($fixture, $today->toDateString(), 'Lembur diajukan karyawan.');
        $supervisorRequest = $this->insertRequest($fixture, $supervisorUser, $supervisor, [
            'request_type' => 'attendance_correction', 'work_date' => $today->toDateString(),
            'details' => ['classification' => 'sensitive'],
        ]);
        $ownerRequest = $this->insertRequest($fixture, $fixture['ownerUser'], $fixture['owner'], [
            'request_type' => 'attendance_correction', 'work_date' => $today->toDateString(),
            'details' => ['classification' => 'sensitive'],
        ]);
        $systemRequest = ApprovalRequest::query()->create([
            'tenant_id' => $fixture['tenant']->getKey(),
            'employee_id' => $fixture['employee']->getKey(),
            'outlet_id' => $fixture['outlet']->getKey(),
            'requester_user_id' => null,
            'requester_membership_id' => null,
            'request_type' => 'attendance_review',
            'status' => 'pending',
            'work_date' => $today->toDateString(),
            'reason' => 'Review kehadiran: manual_review',
            'details' => ['case_type' => 'manual_review'],
            'review_key' => hash('sha256', 'queue-state-'.$fixture['tenant']->getKey()),
        ]);

        $this->loginAs($fixture['ownerUser']);
        $byId = collect($this->queue())->keyBy('id');

        $this->assertSame('employee_request', $byId[$employeeRequest->getKey()]['source']);
        $this->assertNull($byId[$employeeRequest->getKey()]['case_type']);
        $this->assertSame('supervisor_correction', $byId[$supervisorRequest->getKey()]['source']);
        $this->assertSame('owner_correction', $byId[$ownerRequest->getKey()]['source']);
        $this->assertSame('system', $byId[$systemRequest->getKey()]['source']);
        $this->assertSame('manual_review', $byId[$systemRequest->getKey()]['case_type']);
    }

    public function test_finalizations_are_loaded_once_per_page(): void
    {
        $fixture = $this->fixture();
        $today = $fixture['today'];
        for ($day = 0; $day <= 6; $day++) {
            $this->overtimeRequest($fixture, $today->addDays($day)->toDateString(), 'Lembur uji batas query '.$day.'.');
        }

        $this->loginAs($fixture['ownerUser']);
        DB::enableQueryLog();
        DB::flushQueryLog();

        $this->browserRequest()->getJson('/api/v1/management/approvals')->assertOk();

        $queries = DB::getQueryLog();
        DB::disableQueryLog();

        $finalizationReads = collect($queries)->filter(fn (array $query): bool => preg_match(
            '/\\bfrom\\s+`?attendance_finalizations`?/i',
            $query['query'],
        ) === 1)->count();

        $this->assertLessThanOrEqual(1, $finalizationReads, 'Finalizations must load in a single query per page, not once per row.');
    }

    private function queue(): array
    {
        return $this->browserRequest()->getJson('/api/v1/management/approvals')->assertOk()->json('requests');
    }

    private function finalize(array $fixture, string $workDate): string
    {
        $outcome = app(EffectiveAttendanceProjectionService::class)
            ->project((int) $fixture['tenant']->getKey(), (int) $fixture['employee']->getKey(), $workDate)['outcome'];
        $this->browserRequest()->postJson('/api/v1/management/attendance/finalizations', [
            'employee_id' => $fixture['employee']->getKey(),
            'work_date' => $workDate,
            'outcome' => $outcome,
            'reason' => 'Hasil kehadiran ditinjau.',
        ])->assertCreated();

        return $outcome;
    }

    private function insertRequest(array $fixture, User $user, $membership, array $overrides): ApprovalRequest
    {
        return ApprovalRequest::query()->create([
            'tenant_id' => $fixture['tenant']->getKey(),
            'employee_id' => $fixture['employee']->getKey(),
            'outlet_id' => $fixture['outlet']->getKey(),
            'requester_user_id' => $user->getKey(),
            'requester_membership_id' => $membership->getKey(),
            'status' => 'pending',
            'reason' => 'Permintaan uji sumber.',
            ...$overrides,
        ]);
    }

    private function overtimeRequest(array $fixture, string $workDate, string $reason): ApprovalRequest
    {
        return ApprovalRequest::query()->create([
            'tenant_id' => $fixture['tenant']->getKey(),
            'employee_id' => $fixture['employee']->getKey(),
            'outlet_id' => $fixture['outlet']->getKey(),
            'requester_user_id' => $fixture['employeeUser']->getKey(),
            'requester_membership_id' => $fixture['membership']->getKey(),
            'request_type' => 'overtime',
            'status' => 'pending',
            'work_date' => $workDate,
            'reason' => $reason,
            'details' => ['requested_minutes' => 60],
        ]);
    }

    private function rowFor(array $rows, int $requestId): array
    {
        $row = collect($rows)->firstWhere('id', $requestId);
        $this->assertNotNull($row, 'Approval request not present in queue.');

        return $row;
    }

    private function fixture(): array
    {
        $today = CarbonImmutable::today('UTC');
        Carbon::setTestNow($today->setTime(1, 0));
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner('S5 queue state tenant');
        [$unit, $outlet] = $this->unitWithOutlet($owner, 'Operations', 'S5 queue outlet');
        $employee = app(OrganizationService::class)->registerEmployee($owner, 'Karyawan Queue State');
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($owner, $employee, $outlet, now()->subDay());
        [$employeeUser, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);
        app(AttendancePolicyService::class)->createOutletVersion(
            $owner, $outlet, $today->toDateString(), [
                'attendance_mode' => 'hybrid',
                'personal_location_validation' => [
                    'required' => true, 'radius_meters' => 100, 'latitude' => -6.2, 'longitude' => 106.816666,
                ],
            ], 'S5 queue state fixture',
        );
        $shift = app(ShiftTemplateService::class)->create(
            $owner, 'Shift S5 queue state', '08:00:00', '16:00:00', false, $today->toDateString(), 'Jadwal uji queue state.',
        )->versions->firstOrFail();
        app(EmployeeScheduleService::class)->createWeeklyRule(
            $owner, (int) $employee->getKey(), (int) $outlet->getKey(),
            $today->isoWeekday(), (int) $shift->getKey(), $today->toDateString(), null, 'Jadwal uji queue state.',
        );
        $actor = AttendanceActor::personal($membership);
        $checkIn = app(AttendanceService::class)->checkIn(
            $actor, $employee, $outlet, (string) Str::uuid(),
            ['status' => 'provided', 'latitude' => -6.2, 'longitude' => 106.816666, 'accuracy_meters' => 20], null,
        );
        $this->assertSame(201, $checkIn['status']);
        $session = AttendanceSession::query()->findOrFail($checkIn['body']['session']['id']);
        Carbon::setTestNow($today->setTime(9, 0));
        $checkOut = app(AttendanceService::class)->checkOut(
            $actor, $employee, (string) Str::uuid(),
            ['status' => 'provided', 'latitude' => -6.2, 'longitude' => 106.816666, 'accuracy_meters' => 20], null,
        );
        $this->assertSame(200, $checkOut['status']);
        $session->refresh();

        return compact('today', 'ownerUser', 'tenant', 'owner', 'unit', 'outlet', 'employeeUser', 'membership', 'employee', 'session');
    }

    private function loginAs(User $user): void
    {
        $login = $this->browserRequest()->postJson('/api/v1/auth/login', [
            'identifier' => $user->email, 'password' => 'password',
        ])->assertOk();
        $cookie = $login->getCookie(config('session.cookie'));
        if ($cookie !== null) {
            $this->withCookie(config('session.cookie'), $cookie->getValue());
        }
        Auth::forgetGuards();
    }

    private function browserRequest(): static
    {
        return $this->withCredentials()->withHeaders([
            'Origin' => 'http://localhost:3000',
            'Referer' => 'http://localhost:3000/',
        ]);
    }
}
