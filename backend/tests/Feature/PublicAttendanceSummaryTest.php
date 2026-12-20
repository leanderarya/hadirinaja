<?php

namespace Tests\Feature;

use App\Enums\EmployeeOutletAssignmentType;
use App\Models\AttendanceSession;
use App\Models\Employee;
use App\Models\EmployeeOutletAssignment;
use App\Models\Outlet;
use App\Models\Tenant;
use App\Services\AttendanceBoardService;
use App\Services\PublicAttendanceSummaryService;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Tests\Support\BuildsTenantFixtures;
use Tests\TestCase;

class PublicAttendanceSummaryTest extends TestCase
{
    use BuildsTenantFixtures, RefreshDatabase;

    private const ENDPOINT = '/api/v1/public/attendance-summary';

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        RateLimiter::clear('throttle');
        config(['public_attendance_summary.tenant_id' => null]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        CarbonImmutable::setTestNow();
        parent::tearDown();
    }

    public function test_returns_generic_404_when_unconfigured_or_invalid_or_unknown_tenant(): void
    {
        [$tenant] = $this->createTenantWithOutlet('Tenant A', 'Outlet A');
        $missingTenantId = $tenant->id + 9999;

        $responses = [];
        foreach ([null, '', '   ', 'abc', '0', 0, '-5', -5, '1.5', true, false, $missingTenantId] as $value) {
            config(['public_attendance_summary.tenant_id' => $value]);
            $response = $this->getJson(self::ENDPOINT);
            $response->assertNotFound();
            $response->assertHeaderMissing('Set-Cookie');
            $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
            $responses[] = $response->getContent();
        }

        // Unconfigured and missing-tenant responses must be indistinguishable.
        $this->assertCount(1, array_unique($responses));
    }

    public function test_returns_exact_schema_without_auth_and_leaks_no_pii_or_ids(): void
    {
        $this->travelToUtc('2026-12-20T04:41:00Z');
        [, , $owner] = $this->tenantWithOwner('Secret Coffee Group');
        [, $outletAlpha] = $this->unitWithOutlet($owner, 'Unit A', 'Alpha Outlet');
        [, $outletBeta] = $this->unitWithOutlet($owner, 'Unit B', 'Beta Outlet');

        $emp1 = $this->createEmployeeWithHome($owner->tenant_id, $outletAlpha->id, 'Budi Rahasia');
        $emp2 = $this->createEmployeeWithHome($owner->tenant_id, $outletAlpha->id, 'Siti Rahasia');
        $emp3 = $this->createEmployeeWithHome($owner->tenant_id, $outletAlpha->id, 'Andi Rahasia');

        $this->createSession($owner->tenant_id, $emp1->id, $outletAlpha->id, '2026-12-20', '2026-12-20 01:00:00', null);
        $this->createSession($owner->tenant_id, $emp2->id, $outletAlpha->id, '2026-12-20', '2026-12-20 01:10:00', '2026-12-20 04:00:00');

        config(['public_attendance_summary.tenant_id' => $owner->tenant_id]);

        $response = $this->getJson(self::ENDPOINT)->assertOk();
        $payload = $response->json();

        $this->assertExactSummaryShape($payload);
        $this->assertSame('2026-12-20', $payload['date']);
        $this->assertSame('2026-12-20T04:41:00Z', $payload['generated_at']);
        $this->assertSame([
            ['name' => 'Alpha Outlet', 'total' => 3, 'present' => 2, 'working' => 1, 'finished' => 1],
            ['name' => 'Beta Outlet', 'total' => 0, 'present' => 0, 'working' => 0, 'finished' => 0],
        ], $payload['outlets']);
        $this->assertInvariants($payload['outlets'], 3);

        $body = $response->getContent();
        foreach (['Budi', 'Siti', 'Andi', 'Rahasia', 'Secret Coffee Group'] as $forbidden) {
            $this->assertStringNotContainsString($forbidden, $body);
        }
        $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
        $response->assertHeaderMissing('Set-Cookie');
    }

    public function test_ignores_other_tenant_data_and_query_string_parameters(): void
    {
        $this->travelToUtc('2026-12-20T05:00:00Z');
        [, , $ownerA] = $this->tenantWithOwner('Tenant Alpha');
        [, $outletA] = $this->unitWithOutlet($ownerA, 'Unit A', 'Outlet Satu');
        $empA = $this->createEmployeeWithHome($ownerA->tenant_id, $outletA->id, 'Karyawan Satu');
        $this->createSession($ownerA->tenant_id, $empA->id, $outletA->id, '2026-12-20', '2026-12-20 02:00:00', null);

        [, , $ownerB] = $this->tenantWithOwner('Tenant Beta');
        [, $outletB] = $this->unitWithOutlet($ownerB, 'Unit B', 'Outlet Dua');
        $empB = $this->createEmployeeWithHome($ownerB->tenant_id, $outletB->id, 'Karyawan Dua');
        $this->createSession($ownerB->tenant_id, $empB->id, $outletB->id, '2026-12-20', '2026-12-20 02:00:00', null);

        config(['public_attendance_summary.tenant_id' => $ownerA->tenant_id]);

        $response = $this->getJson(
            self::ENDPOINT."?tenant_id={$ownerB->tenant_id}&outlet_id={$outletB->id}&date=2026-12-19"
        )->assertOk();

        $payload = $response->json();
        $this->assertExactSummaryShape($payload);
        $this->assertSame('2026-12-20', $payload['date']);
        $this->assertSame([
            ['name' => 'Outlet Satu', 'total' => 1, 'present' => 1, 'working' => 1, 'finished' => 0],
        ], $payload['outlets']);
        $this->assertInvariants($payload['outlets'], 1);
    }

    public function test_two_sessions_at_one_outlet_count_once_using_latest_session(): void
    {
        $this->travelToUtc('2026-12-20T06:00:00Z');
        [, , $owner] = $this->tenantWithOwner('Tenant Multi');
        [, $outlet] = $this->unitWithOutlet($owner, 'Unit A', 'Outlet Utama');
        $emp = $this->createEmployeeWithHome($owner->tenant_id, $outlet->id, 'Dina');

        // Earlier closed session, later open session -> counted once as working.
        $this->createSession($owner->tenant_id, $emp->id, $outlet->id, '2026-12-20', '2026-12-20 01:00:00', '2026-12-20 03:00:00');
        $this->createSession($owner->tenant_id, $emp->id, $outlet->id, '2026-12-20', '2026-12-20 04:00:00', null);

        config(['public_attendance_summary.tenant_id' => $owner->tenant_id]);

        $payload = $this->getJson(self::ENDPOINT)->assertOk()->json();
        $this->assertSame([
            ['name' => 'Outlet Utama', 'total' => 1, 'present' => 1, 'working' => 1, 'finished' => 0],
        ], $payload['outlets']);
        $this->assertInvariants($payload['outlets'], 1);
    }

    public function test_cross_outlet_check_in_moves_employee_count_from_home_to_checked_in_outlet(): void
    {
        $this->travelToUtc('2026-12-20T04:00:00Z');
        [, , $owner] = $this->tenantWithOwner('Tenant Cross');
        [, $kaliceret] = $this->unitWithOutlet($owner, 'Unit A', 'Kaliceret');
        [, $karangawen] = $this->unitWithOutlet($owner, 'Unit B', 'Karangawen');

        $emp1 = $this->createEmployeeWithHome($owner->tenant_id, $kaliceret->id, 'Emp One');
        $this->createEmployeeWithHome($owner->tenant_id, $kaliceret->id, 'Emp Two');
        $this->createEmployeeWithHome($owner->tenant_id, $karangawen->id, 'Emp Three');

        config(['public_attendance_summary.tenant_id' => $owner->tenant_id]);

        $before = $this->getJson(self::ENDPOINT)->assertOk()->json();
        $this->assertSame([
            ['name' => 'Kaliceret', 'total' => 2, 'present' => 0, 'working' => 0, 'finished' => 0],
            ['name' => 'Karangawen', 'total' => 1, 'present' => 0, 'working' => 0, 'finished' => 0],
        ], $before['outlets']);

        $this->createSession($owner->tenant_id, $emp1->id, $karangawen->id, '2026-12-20', '2026-12-20 02:00:00', null);
        Cache::flush();

        $after = $this->getJson(self::ENDPOINT)->assertOk()->json();
        $this->assertSame([
            ['name' => 'Kaliceret', 'total' => 1, 'present' => 0, 'working' => 0, 'finished' => 0],
            ['name' => 'Karangawen', 'total' => 2, 'present' => 1, 'working' => 1, 'finished' => 0],
        ], $after['outlets']);
        $this->assertInvariants($after['outlets'], 3);
    }

    public function test_employee_with_sessions_at_two_outlets_counts_only_at_latest_in_both_orders_open_and_closed(): void
    {
        $this->travelToUtc('2026-12-20T08:00:00Z');
        $cases = [
            'A then B, last open' => ['first' => 'A', 'second' => 'B', 'last_checkout' => null, 'expected' => 'B', 'working' => 1, 'finished' => 0],
            'A then B, last closed' => ['first' => 'A', 'second' => 'B', 'last_checkout' => '2026-12-20 07:00:00', 'expected' => 'B', 'working' => 0, 'finished' => 1],
            'B then A, last open' => ['first' => 'B', 'second' => 'A', 'last_checkout' => null, 'expected' => 'A', 'working' => 1, 'finished' => 0],
            'B then A, last closed' => ['first' => 'B', 'second' => 'A', 'last_checkout' => '2026-12-20 07:00:00', 'expected' => 'A', 'working' => 0, 'finished' => 1],
        ];

        foreach ($cases as $label => $case) {
            Cache::flush();
            [, , $owner] = $this->tenantWithOwner("Tenant {$label}");
            [, $outletA] = $this->unitWithOutlet($owner, 'Unit A', 'Outlet A');
            [, $outletB] = $this->unitWithOutlet($owner, 'Unit B', 'Outlet B');
            $outlets = ['A' => $outletA, 'B' => $outletB];

            $emp = $this->createEmployeeWithHome($owner->tenant_id, $outletA->id, 'Mover');
            $this->createSession($owner->tenant_id, $emp->id, $outlets[$case['first']]->id, '2026-12-20', '2026-12-20 01:00:00', '2026-12-20 03:00:00');
            $this->createSession($owner->tenant_id, $emp->id, $outlets[$case['second']]->id, '2026-12-20', '2026-12-20 04:00:00', $case['last_checkout']);

            config(['public_attendance_summary.tenant_id' => $owner->tenant_id]);
            $payload = $this->getJson(self::ENDPOINT)->assertOk()->json();

            $expectedOutlets = [];
            foreach (['A' => 'Outlet A', 'B' => 'Outlet B'] as $key => $name) {
                if ($key === $case['expected']) {
                    $expectedOutlets[] = [
                        'name' => $name,
                        'total' => 1,
                        'present' => 1,
                        'working' => $case['working'],
                        'finished' => $case['finished'],
                    ];
                } else {
                    $expectedOutlets[] = ['name' => $name, 'total' => 0, 'present' => 0, 'working' => 0, 'finished' => 0];
                }
            }

            $this->assertSame($expectedOutlets, $payload['outlets'], $label);
            $this->assertInvariants($payload['outlets'], 1);
        }
    }

    public function test_same_check_in_timestamp_breaks_tie_by_highest_session_id(): void
    {
        $this->travelToUtc('2026-12-20T06:00:00Z');
        [, , $owner] = $this->tenantWithOwner('Tenant Tie');
        [, $outletA] = $this->unitWithOutlet($owner, 'Unit A', 'Outlet A');
        [, $outletB] = $this->unitWithOutlet($owner, 'Unit B', 'Outlet B');
        $emp = $this->createEmployeeWithHome($owner->tenant_id, $outletA->id, 'Tie Emp');

        $this->createSession($owner->tenant_id, $emp->id, $outletA->id, '2026-12-20', '2026-12-20 02:00:00', '2026-12-20 04:00:00');
        $this->createSession($owner->tenant_id, $emp->id, $outletB->id, '2026-12-20', '2026-12-20 02:00:00', null);

        config(['public_attendance_summary.tenant_id' => $owner->tenant_id]);
        $payload = $this->getJson(self::ENDPOINT)->assertOk()->json();

        $this->assertSame([
            ['name' => 'Outlet A', 'total' => 0, 'present' => 0, 'working' => 0, 'finished' => 0],
            ['name' => 'Outlet B', 'total' => 1, 'present' => 1, 'working' => 1, 'finished' => 0],
        ], $payload['outlets']);
        $this->assertInvariants($payload['outlets'], 1);
    }

    public function test_archived_employees_and_archived_outlets_are_excluded(): void
    {
        $this->travelToUtc('2026-12-20T05:00:00Z');
        [, , $owner] = $this->tenantWithOwner('Tenant Archive');
        [, $activeOutlet] = $this->unitWithOutlet($owner, 'Unit A', 'Active Outlet');
        [, $archivedOutlet] = $this->unitWithOutlet($owner, 'Unit B', 'Archived Outlet');
        $archivedOutlet->forceFill(['archived_at' => CarbonImmutable::parse('2026-12-19 00:00:00', 'UTC')])->save();

        // Active employee at active outlet.
        $this->createEmployeeWithHome($owner->tenant_id, $activeOutlet->id, 'Active Emp');

        // Archived employee with session today at active outlet.
        $archivedEmp = $this->createEmployeeWithHome($owner->tenant_id, $activeOutlet->id, 'Archived Emp');
        $archivedEmp->forceFill(['archived_at' => CarbonImmutable::parse('2026-12-19 00:00:00', 'UTC')])->save();
        $this->createSession($owner->tenant_id, $archivedEmp->id, $activeOutlet->id, '2026-12-20', '2026-12-20 01:00:00', null);

        // Active employee whose home is the archived outlet.
        $this->createEmployeeWithHome($owner->tenant_id, $archivedOutlet->id, 'Archived Home Emp');

        // Active employee with home at active outlet, but latest session today at archived outlet.
        $crossArchivedEmp = $this->createEmployeeWithHome($owner->tenant_id, $activeOutlet->id, 'Cross Archived Emp');
        $this->createSession($owner->tenant_id, $crossArchivedEmp->id, $archivedOutlet->id, '2026-12-20', '2026-12-20 01:00:00', null);

        config(['public_attendance_summary.tenant_id' => $owner->tenant_id]);
        $payload = $this->getJson(self::ENDPOINT)->assertOk()->json();

        $this->assertSame([
            ['name' => 'Active Outlet', 'total' => 1, 'present' => 0, 'working' => 0, 'finished' => 0],
        ], $payload['outlets']);
        $this->assertInvariants($payload['outlets'], 1);
    }

    public function test_employee_moved_to_another_outlet_today_and_overlapping_assignments_pick_newest_then_highest_id(): void
    {
        $this->travelToUtc('2026-12-20T05:00:00Z');
        [, , $owner] = $this->tenantWithOwner('Tenant Move');
        [, $outletA] = $this->unitWithOutlet($owner, 'Unit A', 'Outlet A');
        [, $outletB] = $this->unitWithOutlet($owner, 'Unit B', 'Outlet B');
        [, $outletC] = $this->unitWithOutlet($owner, 'Unit C', 'Outlet C');

        // Moved from A to B earlier today (effective_from in past, A ended before now).
        $moved = Employee::query()->create(['tenant_id' => $owner->tenant_id, 'name' => 'Moved Emp']);
        $this->assign($owner->tenant_id, $moved->id, $outletA->id, '2026-12-01 00:00:00', '2026-12-20 03:00:00');
        $this->assign($owner->tenant_id, $moved->id, $outletB->id, '2026-12-20 03:00:00', '2099-12-31 23:59:59');

        // Overlapping assignments with different effective_from -> newest effective_from (C) wins.
        $overlap = Employee::query()->create(['tenant_id' => $owner->tenant_id, 'name' => 'Overlap Emp']);
        $this->assign($owner->tenant_id, $overlap->id, $outletA->id, '2026-12-01 00:00:00', '2099-12-31 23:59:59');
        $this->assign($owner->tenant_id, $overlap->id, $outletC->id, '2026-12-15 00:00:00', '2099-12-31 23:59:59');

        // Overlapping assignments with same effective_from -> highest id (B) wins.
        $tie = Employee::query()->create(['tenant_id' => $owner->tenant_id, 'name' => 'Tie Emp']);
        $this->assign($owner->tenant_id, $tie->id, $outletA->id, '2026-12-10 00:00:00', '2099-12-31 23:59:59');
        $this->assign($owner->tenant_id, $tie->id, $outletB->id, '2026-12-10 00:00:00', '2099-12-31 23:59:59');

        config(['public_attendance_summary.tenant_id' => $owner->tenant_id]);
        $payload = $this->getJson(self::ENDPOINT)->assertOk()->json();

        $this->assertSame([
            ['name' => 'Outlet A', 'total' => 0, 'present' => 0, 'working' => 0, 'finished' => 0],
            ['name' => 'Outlet B', 'total' => 2, 'present' => 0, 'working' => 0, 'finished' => 0],
            ['name' => 'Outlet C', 'total' => 1, 'present' => 0, 'working' => 0, 'finished' => 0],
        ], $payload['outlets']);
        $this->assertInvariants($payload['outlets'], 3);
    }

    public function test_jakarta_day_boundary_and_yesterday_overnight_shift(): void
    {
        [, , $owner] = $this->tenantWithOwner('Tenant Boundary');
        [, $outlet] = $this->unitWithOutlet($owner, 'Unit A', 'Outlet Malam');
        $emp = $this->createEmployeeWithHome($owner->tenant_id, $outlet->id, 'Night Worker');

        // Open shift started yesterday (work_date 2026-12-19) keeps yesterday's work date.
        $this->createSession($owner->tenant_id, $emp->id, $outlet->id, '2026-12-19', '2026-12-19 15:00:00', null);

        config(['public_attendance_summary.tenant_id' => $owner->tenant_id]);

        // 2026-12-19 16:59:59 UTC is 2026-12-19 23:59:59 WIB.
        $this->travelToUtc('2026-12-19T16:59:59Z');
        $beforeMidnight = $this->getJson(self::ENDPOINT)->assertOk()->json();
        $this->assertSame('2026-12-19', $beforeMidnight['date']);
        $this->assertSame([
            ['name' => 'Outlet Malam', 'total' => 1, 'present' => 1, 'working' => 1, 'finished' => 0],
        ], $beforeMidnight['outlets']);

        // 2026-12-19 17:00:00 UTC is 2026-12-20 00:00:00 WIB.
        $this->travelToUtc('2026-12-19T17:00:00Z');
        $afterMidnight = $this->getJson(self::ENDPOINT)->assertOk()->json();
        $this->assertSame('2026-12-20', $afterMidnight['date']);
        $this->assertSame([
            ['name' => 'Outlet Malam', 'total' => 1, 'present' => 0, 'working' => 0, 'finished' => 0],
        ], $afterMidnight['outlets']);
    }

    public function test_query_count_does_not_grow_with_employee_count(): void
    {
        $this->travelToUtc('2026-12-20T04:00:00Z');
        [, , $owner] = $this->tenantWithOwner('Tenant Scale');
        [, $outlet] = $this->unitWithOutlet($owner, 'Unit A', 'Outlet Scale');
        $emp1 = $this->createEmployeeWithHome($owner->tenant_id, $outlet->id, 'Scale 1');
        $this->createSession($owner->tenant_id, $emp1->id, $outlet->id, '2026-12-20', '2026-12-20 01:00:00', null);

        config(['public_attendance_summary.tenant_id' => $owner->tenant_id]);

        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->getJson(self::ENDPOINT)->assertOk();
        $smallCount = count(DB::getQueryLog());
        DB::disableQueryLog();

        for ($i = 2; $i <= 30; $i++) {
            $emp = $this->createEmployeeWithHome($owner->tenant_id, $outlet->id, "Scale {$i}");
            if ($i % 2 === 0) {
                $this->createSession($owner->tenant_id, $emp->id, $outlet->id, '2026-12-20', '2026-12-20 01:00:00', null);
            }
        }
        Cache::flush();

        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->getJson(self::ENDPOINT)->assertOk();
        $largeCount = count(DB::getQueryLog());
        DB::disableQueryLog();

        $this->assertSame($smallCount, $largeCount);
    }

    public function test_no_set_cookie_even_with_stateful_origin_and_referer(): void
    {
        $this->travelToUtc('2026-12-20T04:00:00Z');
        config(['sanctum.stateful' => ['localhost:3000']]);
        [, , $owner] = $this->tenantWithOwner('Tenant Cookie');
        $this->unitWithOutlet($owner, 'Unit A', 'Outlet Cookie');
        config(['public_attendance_summary.tenant_id' => $owner->tenant_id]);

        $response = $this->withHeaders([
            'Origin' => 'http://localhost:3000',
            'Referer' => 'http://localhost:3000/dashboard',
        ])->getJson(self::ENDPOINT);

        $response->assertOk();
        $response->assertHeaderMissing('Set-Cookie');
    }

    public function test_throttles_after_30_requests_per_minute_per_ip(): void
    {
        $this->travelToUtc('2026-12-20T04:00:00Z');
        [, , $owner] = $this->tenantWithOwner('Tenant Throttle');
        $this->unitWithOutlet($owner, 'Unit A', 'Outlet Throttle');
        config(['public_attendance_summary.tenant_id' => $owner->tenant_id]);

        for ($i = 1; $i <= 30; $i++) {
            $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.10'])
                ->getJson(self::ENDPOINT)
                ->assertOk();
        }

        $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.10'])
            ->getJson(self::ENDPOINT)
            ->assertStatus(429);

        // A different IP has its own bucket.
        $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.11'])
            ->getJson(self::ENDPOINT)
            ->assertOk();
    }

    public function test_caches_finished_counts_for_60_seconds_and_refreshes_after(): void
    {
        $this->travelToUtc('2026-12-20T04:00:00Z');
        [, , $owner] = $this->tenantWithOwner('Tenant Cache');
        [, $outlet] = $this->unitWithOutlet($owner, 'Unit A', 'Outlet Cache');
        $emp = $this->createEmployeeWithHome($owner->tenant_id, $outlet->id, 'Cache Secret Name');
        config(['public_attendance_summary.tenant_id' => $owner->tenant_id]);

        $first = $this->getJson(self::ENDPOINT)->assertOk()->json();
        $this->assertSame('2026-12-20T04:00:00Z', $first['generated_at']);
        $this->assertSame(0, $first['outlets'][0]['present']);

        // Confirm only the anonymous summary array is cached.
        $cacheKey = "public_attendance_summary:{$owner->tenant_id}:2026-12-20";
        $cached = Cache::get($cacheKey);
        $this->assertSame($first, $cached);
        $this->assertStringNotContainsString('Cache Secret Name', json_encode($cached, JSON_THROW_ON_ERROR));

        // Add attendance and advance 59 s -> still cached.
        $this->createSession($owner->tenant_id, $emp->id, $outlet->id, '2026-12-20', '2026-12-20 03:30:00', null);
        $this->travelToUtc('2026-12-20T04:00:59Z');
        $withinTtl = $this->getJson(self::ENDPOINT)->assertOk()->json();
        $this->assertSame('2026-12-20T04:00:00Z', $withinTtl['generated_at']);
        $this->assertSame(0, $withinTtl['outlets'][0]['present']);

        // Advance past 60 s -> recomputed.
        $this->travelToUtc('2026-12-20T04:01:01Z');
        $afterTtl = $this->getJson(self::ENDPOINT)->assertOk()->json();
        $this->assertSame('2026-12-20T04:01:01Z', $afterTtl['generated_at']);
        $this->assertSame(1, $afterTtl['outlets'][0]['present']);
        $this->assertSame(1, $afterTtl['outlets'][0]['working']);
    }

    public function test_does_not_mutate_business_tables(): void
    {
        $this->travelToUtc('2026-12-20T04:00:00Z');
        [, , $owner] = $this->tenantWithOwner('Tenant Readonly');
        [, $outlet] = $this->unitWithOutlet($owner, 'Unit A', 'Outlet RO');
        $emp = $this->createEmployeeWithHome($owner->tenant_id, $outlet->id, 'RO Emp');
        $this->createSession($owner->tenant_id, $emp->id, $outlet->id, '2026-12-20', '2026-12-20 01:00:00', null);
        config(['public_attendance_summary.tenant_id' => $owner->tenant_id]);

        $tables = ['tenants', 'business_units', 'outlets', 'employees', 'employee_outlet_assignments', 'attendance_sessions'];
        $before = [];
        foreach ($tables as $table) {
            $before[$table] = DB::table($table)->count();
        }

        $this->getJson(self::ENDPOINT)->assertOk();
        $this->getJson(self::ENDPOINT)->assertOk();

        $after = [];
        foreach ($tables as $table) {
            $after[$table] = DB::table($table)->count();
        }

        $this->assertSame($before, $after);
    }

    public function test_reports_differences_against_attendance_board_service_on_edge_fixtures(): void
    {
        $this->travelToUtc('2026-12-20T08:00:00Z');
        [, , $owner] = $this->tenantWithOwner('Tenant Compare');
        [, $kaliceret] = $this->unitWithOutlet($owner, 'Unit A', 'Kaliceret');
        [, $karangawen] = $this->unitWithOutlet($owner, 'Unit B', 'Karangawen');

        // 1. Cross-outlet double session: home Kaliceret, earlier session Kaliceret (closed), later session Karangawen (open).
        $empDouble = $this->createEmployeeWithHome($owner->tenant_id, $kaliceret->id, 'Double Outlet');
        $this->createSession($owner->tenant_id, $empDouble->id, $kaliceret->id, '2026-12-20', '2026-12-20 01:00:00', '2026-12-20 03:00:00');
        $this->createSession($owner->tenant_id, $empDouble->id, $karangawen->id, '2026-12-20', '2026-12-20 04:00:00', null);

        // 2. Archived employee with home at Kaliceret (no session).
        $empArchived = $this->createEmployeeWithHome($owner->tenant_id, $kaliceret->id, 'Archived Worker');
        $empArchived->forceFill(['archived_at' => CarbonImmutable::parse('2026-12-18 00:00:00', 'UTC')])->save();

        // 3. Employee moved earlier today (A ended 02:00 UTC, B started 02:00 UTC).
        $empMoved = Employee::query()->create(['tenant_id' => $owner->tenant_id, 'name' => 'Moved Worker']);
        $this->assign($owner->tenant_id, $empMoved->id, $kaliceret->id, '2026-12-01 00:00:00', '2026-12-20 02:00:00');
        $this->assign($owner->tenant_id, $empMoved->id, $karangawen->id, '2026-12-20 02:00:00', '2099-12-31 23:59:59');

        config(['public_attendance_summary.tenant_id' => $owner->tenant_id]);
        $widget = app(PublicAttendanceSummaryService::class)->summary();
        $board = app(AttendanceBoardService::class)->build(
            $owner->tenant_id,
            [$kaliceret, $karangawen],
            '2026-12-20',
            null,
        );

        $boardCounts = [];
        foreach ([$kaliceret, $karangawen] as $outlet) {
            $rows = array_values(array_filter(
                $board['employees'],
                static fn (array $row): bool => $row['outlet_id'] === $outlet->id,
            ));
            $working = count(array_filter($rows, static fn (array $r): bool => $r['state'] === 'bekerja'));
            $finished = count(array_filter($rows, static fn (array $r): bool => $r['state'] === 'pulang'));
            $boardCounts[$outlet->name] = [
                'total' => count($rows),
                'present' => $working + $finished,
                'working' => $working,
                'finished' => $finished,
            ];
        }

        // Widget: only empDouble (Karangawen, working) and empMoved (Karangawen, absent).
        $this->assertSame([
            ['name' => 'Kaliceret', 'total' => 0, 'present' => 0, 'working' => 0, 'finished' => 0],
            ['name' => 'Karangawen', 'total' => 2, 'present' => 1, 'working' => 1, 'finished' => 0],
        ], $widget['outlets']);

        // Hari ini board counts empDouble at both outlets, includes archived employee, and includes moved employee at both outlets.
        $this->assertSame([
            'Kaliceret' => ['total' => 3, 'present' => 1, 'working' => 0, 'finished' => 1],
            'Karangawen' => ['total' => 2, 'present' => 1, 'working' => 1, 'finished' => 0],
        ], $boardCounts);
    }

    /** @return array{0: Tenant, 1: Outlet} */
    private function createTenantWithOutlet(string $tenantName, string $outletName): array
    {
        [, , $owner] = $this->tenantWithOwner($tenantName);
        [, $outlet] = $this->unitWithOutlet($owner, 'Unit A', $outletName);

        return [Tenant::query()->findOrFail($owner->tenant_id), $outlet];
    }

    private function createEmployeeWithHome(int $tenantId, int $outletId, string $name): Employee
    {
        $employee = Employee::query()->create(['tenant_id' => $tenantId, 'name' => $name]);
        $this->assign($tenantId, $employee->id, $outletId, '2026-12-01 00:00:00', '2099-12-31 23:59:59');

        return $employee;
    }

    private function assign(int $tenantId, int $employeeId, int $outletId, string $fromUtc, string $untilUtc): void
    {
        EmployeeOutletAssignment::query()->create([
            'tenant_id' => $tenantId,
            'employee_id' => $employeeId,
            'outlet_id' => $outletId,
            'assignment_type' => EmployeeOutletAssignmentType::Primary,
            'effective_from' => $fromUtc,
            'effective_until' => $untilUtc,
        ]);
    }

    private function createSession(
        int $tenantId,
        int $employeeId,
        int $outletId,
        string $workDate,
        string $checkInAtUtc,
        ?string $checkOutAtUtc,
    ): AttendanceSession {
        return AttendanceSession::query()->create([
            'tenant_id' => $tenantId,
            'employee_id' => $employeeId,
            'outlet_id' => $outletId,
            'home_outlet_id' => null,
            'work_date' => $workDate,
            'status' => $checkOutAtUtc === null ? 'active' : 'closed',
            'check_in_at' => $checkInAtUtc,
            'check_out_at' => $checkOutAtUtc,
            'schedule_snapshot' => [],
            'policy_snapshot' => [],
            'assignment_snapshot' => [],
            'review_indicators' => [],
        ]);
    }

    private function travelToUtc(string $isoUtc): void
    {
        $now = CarbonImmutable::parse($isoUtc, 'UTC');
        Carbon::setTestNow($now);
        CarbonImmutable::setTestNow($now);
    }

    /** @param array<string, mixed> $payload */
    private function assertExactSummaryShape(array $payload): void
    {
        $this->assertSame(['date', 'generated_at', 'outlets'], array_keys($payload));
        $this->assertIsString($payload['date']);
        $this->assertIsString($payload['generated_at']);
        $this->assertIsArray($payload['outlets']);

        foreach ($payload['outlets'] as $outlet) {
            $this->assertSame(['name', 'total', 'present', 'working', 'finished'], array_keys($outlet));
            $this->assertIsString($outlet['name']);
            $this->assertIsInt($outlet['total']);
            $this->assertIsInt($outlet['present']);
            $this->assertIsInt($outlet['working']);
            $this->assertIsInt($outlet['finished']);
        }
    }

    /** @param list<array{name: string, total: int, present: int, working: int, finished: int}> $outlets */
    private function assertInvariants(array $outlets, int $expectedTotal): void
    {
        $totalSum = 0;
        foreach ($outlets as $outlet) {
            $this->assertLessThanOrEqual($outlet['total'], $outlet['present']);
            $this->assertSame($outlet['present'], $outlet['working'] + $outlet['finished']);
            $totalSum += $outlet['total'];
        }
        $this->assertSame($expectedTotal, $totalSum);
    }
}
