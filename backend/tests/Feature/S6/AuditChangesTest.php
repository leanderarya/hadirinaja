<?php

namespace Tests\Feature\S6;

use App\Models\ManagementChangeEvent;
use App\Models\User;
use App\Services\OrganizationService;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Tests\Support\BuildsTenantFixtures;
use Tests\TestCase;

class AuditChangesTest extends TestCase
{
    use BuildsTenantFixtures, RefreshDatabase;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_list_rows_and_detail_derive_changes_for_before_after_shapes(): void
    {
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner('Tenant changes A');
        $today = CarbonImmutable::today('UTC');
        Carbon::setTestNow($today->setTime(12, 0));
        $employee = app(OrganizationService::class)->registerEmployee($owner, 'Karyawan Changes');

        $beforeAfter = $this->managementChange($owner, [
            'before' => ['roles' => ['employee'], 'is_active' => true, 'outlet_ids' => [1, 2]],
            'after' => ['roles' => ['supervisor'], 'is_active' => true, 'outlet_ids' => [1, 2, 3]],
            'reason' => 'Promosi Supervisor.',
        ]);
        $oldNew = $this->managementChange($owner, [
            'old_radius_meters' => 50,
            'new_radius_meters' => 75,
            'old_attendance_mode' => 'kiosk',
            'new_attendance_mode' => 'hybrid',
            'reason' => 'Kebijakan radius baru.',
        ]);
        $secretOnly = $this->managementChange($owner, [
            'old_email_masked' => 'a***@example.test',
            'new_email_masked' => 'b***@example.test',
            'token_digest' => 'deadbeef',
            'reason' => 'Sensor kredensial.',
        ]);
        $noMapping = $this->managementChange($owner, ['membership_id' => 3, 'reason' => 'Tanpa pasangan nilai.']);

        $this->loginAs($ownerUser);
        $rows = $this->auditRows($today->toDateString(), 'management_change');
        $byId = collect($rows)->keyBy('source_id');

        $beforeAfterRow = $byId[$beforeAfter->getKey()];
        $this->assertSame([
            ['field' => 'outlet_ids', 'before' => '[1,2]', 'after' => '[1,2,3]'],
            ['field' => 'roles', 'before' => '["employee"]', 'after' => '["supervisor"]'],
        ], $this->sorted($beforeAfterRow['changes']));

        $oldNewRow = $byId[$oldNew->getKey()];
        $this->assertSame([
            ['field' => 'attendance_mode', 'before' => 'kiosk', 'after' => 'hybrid'],
            ['field' => 'radius_meters', 'before' => '50', 'after' => '75'],
        ], $this->sorted($oldNewRow['changes']));

        $secretRow = $byId[$secretOnly->getKey()];
        $this->assertSame([], $secretRow['changes'], 'Email/token fields must never surface as changes.');

        $emptyRow = $byId[$noMapping->getKey()];
        $this->assertSame([], $emptyRow['changes']);

        $detail = $this->browserRequest()->getJson($this->detailUrl('management_change', (int) $beforeAfter->getKey()))
            ->assertOk()->json('entry');
        $this->assertSame($this->sorted($beforeAfterRow['changes']), $this->sorted($detail['changes']));
        $this->assertArrayHasKey('details', $detail, 'The existing free-form details map must remain.');
    }

    public function test_schedule_change_detail_and_list_expose_changes(): void
    {
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner('Tenant changes B');
        $today = CarbonImmutable::today('UTC');
        Carbon::setTestNow($today->setTime(12, 0));
        $eventId = DB::table('scheduling_change_events')->insertGetId([
            'tenant_id' => $tenant->getKey(),
            'resource_type' => 'outlet_policy',
            'resource_id' => 1,
            'action' => 'created',
            'actor_user_id' => $ownerUser->getKey(),
            'reason' => 'Kebijakan baru.',
            'previous_values' => json_encode(['radius_meters' => 50, 'attendance_mode' => 'kiosk']),
            'new_values' => json_encode(['radius_meters' => 80, 'attendance_mode' => 'hybrid']),
            'created_at' => now('UTC'),
        ]);

        $this->loginAs($ownerUser);
        $rows = $this->auditRows($today->toDateString(), 'schedule_change');
        $row = collect($rows)->firstWhere('source_id', (int) $eventId);
        $this->assertNotNull($row);
        $this->assertSame([
            ['field' => 'attendance_mode', 'before' => 'kiosk', 'after' => 'hybrid'],
            ['field' => 'radius_meters', 'before' => '50', 'after' => '80'],
        ], $this->sorted($row['changes']));

        $detail = $this->browserRequest()->getJson($this->detailUrl('schedule_change', (int) $eventId))
            ->assertOk()->json('entry');
        $this->assertSame($this->sorted($row['changes']), $this->sorted($detail['changes']));
    }

    private function managementChange($owner, array $details): ManagementChangeEvent
    {
        return ManagementChangeEvent::query()->create([
            'tenant_id' => $owner->tenant_id,
            'actor_user_id' => $owner->user_id,
            'actor_membership_id' => $owner->getKey(),
            'subject_type' => 'membership',
            'subject_id' => 99,
            'action' => 'role_changed',
            'changed_fields' => ['roles'],
            'details' => $details,
            'occurred_at' => now('UTC'),
        ]);
    }

    private function auditRows(string $date, ?string $source = null): array
    {
        $query = ['from' => $date, 'to' => $date, 'per_page' => 50];
        if ($source !== null) {
            $query['source'] = $source;
        }

        return $this->browserRequest()->getJson('/api/v1/management/reports/audit?'.http_build_query($query))
            ->assertOk()->json('data');
    }

    private function detailUrl(string $source, int $id): string
    {
        $date = CarbonImmutable::today('UTC')->toDateString();

        return '/api/v1/management/reports/audit/'.$source.'/'.$id.'?'.http_build_query(['from' => $date, 'to' => $date]);
    }

    private function sorted(array $changes): array
    {
        usort($changes, fn (array $a, array $b): int => strcmp($a['field'], $b['field']));

        return array_map(fn (array $change): array => [
            'field' => $change['field'], 'before' => $change['before'], 'after' => $change['after'],
        ], $changes);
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
