<?php

namespace Tests\Feature\S6;

use App\Models\ManagementChangeEvent;
use App\Models\User;
use App\Services\EmployeeOutletAssignmentService;
use App\Services\OrganizationService;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Tests\Support\BuildsTenantFixtures;
use Tests\TestCase;

/**
 * The audit list and detail must emit `occurred_at` as ISO-8601 with an offset.
 * A bare "Y-m-d H:i:s" makes browsers read the UTC clock as local wall time,
 * which is how the activity feed showed 01.00 for an 08.00 WIB check-in.
 */
class AuditTimestampFormatTest extends TestCase
{
    use BuildsTenantFixtures, RefreshDatabase;

    private const ISO_OFFSET = '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/';

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_list_and_detail_return_occurred_at_with_an_explicit_utc_offset(): void
    {
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner('Tenant format waktu');
        $today = CarbonImmutable::parse('2026-11-28', 'UTC');
        Carbon::setTestNow($today->setTime(1, 0, 0));
        app(OrganizationService::class)->registerEmployee($owner, 'Karyawan format waktu');

        $event = ManagementChangeEvent::query()->create([
            'tenant_id' => $owner->tenant_id,
            'actor_user_id' => $owner->user_id,
            'actor_membership_id' => $owner->getKey(),
            'subject_type' => 'membership',
            'subject_id' => 10,
            'action' => 'role_changed',
            'changed_fields' => ['roles'],
            'details' => ['reason' => 'Uji format waktu.'],
            'occurred_at' => '2026-11-28 01:00:00',
        ]);

        $this->loginAs($ownerUser);
        $date = $today->toDateString();
        $data = $this->browserRequest()
            ->getJson('/api/v1/management/reports/audit?'.http_build_query([
                'from' => $date, 'to' => $date, 'source' => 'management_change',
            ]))->assertOk()->json('data');

        $row = collect($data)->firstWhere('source_id', (int) $event->getKey());
        $this->assertNotNull($row, 'The seeded audit row must appear in the list.');
        $this->assertMatchesRegularExpression(self::ISO_OFFSET, (string) $row['occurred_at']);
        // 2026-11-28 01:00:00 written in stored UTC stays that instant.
        $this->assertSame('2026-11-28T01:00:00+00:00', $row['occurred_at']);

        $detail = $this->browserRequest()
            ->getJson('/api/v1/management/reports/audit/management_change/'.$event->getKey()
                .'?'.http_build_query(['from' => $date, 'to' => $date]))
            ->assertOk()->json('entry');
        $this->assertMatchesRegularExpression(self::ISO_OFFSET, (string) $detail['occurred_at']);
        $this->assertSame($row['occurred_at'], $detail['occurred_at']);
    }

    public function test_every_source_type_emits_an_offset_timestamp(): void
    {
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner('Tenant format semua sumber');
        $today = CarbonImmutable::parse('2026-11-28', 'UTC');
        Carbon::setTestNow($today->setTime(8, 30));
        [, $outlet] = $this->unitWithOutlet($owner, 'Unit format', 'Outlet format');
        $employee = app(OrganizationService::class)->registerEmployee($owner, 'Karyawan semua sumber');
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet(
            $owner, $employee, $outlet, $today->subDay(),
        );

        ManagementChangeEvent::query()->create([
            'tenant_id' => $owner->tenant_id,
            'actor_user_id' => $owner->user_id,
            'actor_membership_id' => $owner->getKey(),
            'employee_id' => $employee->getKey(),
            'outlet_id' => $outlet->getKey(),
            'subject_type' => 'membership',
            'subject_id' => (int) $owner->getKey(),
            'action' => 'role_changed',
            'changed_fields' => ['roles'],
            'details' => ['reason' => 'Uji format semua sumber.'],
            'occurred_at' => $today->setTime(8, 0),
        ]);
        DB::table('report_export_events')->insert([
            'tenant_id' => $tenant->getKey(),
            'actor_user_id' => $ownerUser->getKey(),
            'actor_membership_id' => $owner->getKey(),
            'report_type' => 'attendance_detail_csv',
            'filters' => json_encode(['from' => $today->toDateString(), 'to' => $today->toDateString()]),
            'row_count' => 3,
            'generated_at' => $today->setTime(8, 15),
        ]);

        $this->loginAs($ownerUser);
        $date = $today->toDateString();
        $data = $this->browserRequest()
            ->getJson('/api/v1/management/reports/audit?'.http_build_query([
                'from' => $date, 'to' => $date, 'per_page' => 50,
            ]))->assertOk()->json('data');

        $sources = array_unique(array_column($data, 'source_type'));
        $this->assertContains('management_change', $sources);
        $this->assertContains('employee_assignment', $sources);
        $this->assertContains('report_export', $sources);
        foreach ($data as $row) {
            $this->assertMatchesRegularExpression(
                self::ISO_OFFSET,
                (string) $row['occurred_at'],
                'occurred_at must carry an offset for source '.$row['source_type']
            );
        }
    }

    public function test_list_rows_expose_a_decoded_context_object(): void
    {
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner('Tenant konteks audit');
        $today = CarbonImmutable::parse('2026-11-28', 'UTC');
        Carbon::setTestNow($today->setTime(9, 0));

        $event = ManagementChangeEvent::query()->create([
            'tenant_id' => $owner->tenant_id,
            'actor_user_id' => $owner->user_id,
            'actor_membership_id' => $owner->getKey(),
            'subject_type' => 'membership',
            'subject_id' => 11,
            'action' => 'role_changed',
            'changed_fields' => ['roles'],
            'details' => ['reason' => 'Uji konteks.'],
            'occurred_at' => $today->setTime(9, 0),
        ]);

        $this->loginAs($ownerUser);
        $date = $today->toDateString();
        $data = $this->browserRequest()
            ->getJson('/api/v1/management/reports/audit?'.http_build_query([
                'from' => $date, 'to' => $date, 'source' => 'management_change',
            ]))->assertOk()->json('data');

        $row = collect($data)->firstWhere('source_id', (int) $event->getKey());
        $this->assertIsArray($row['context']);
        $this->assertSame('membership', $row['context']['subject_type']);
        $this->assertSame('role_changed', $row['context']['subject_action']);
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
