<?php

namespace Tests\Feature\S1;

use App\Enums\TenantRole;
use App\Models\Employee;
use App\Models\TenantMembership;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Tests\Support\BuildsTenantFixtures;
use Tests\TestCase;

final class ProfileArchiveTest extends TestCase
{
    use BuildsTenantFixtures, RefreshDatabase;

    protected function tearDown(): void
    {
        CarbonImmutable::setTestNow();
        parent::tearDown();
    }

    public function test_owner_can_permanently_delete_a_profile_without_attendance_or_schedule_history(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'UTC'));
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        [$unit, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);
        $employeeId = $this->createEmployee($unit->getKey(), $outlet->getKey());

        $this->browserRequest()->getJson('/api/v1/management/employees/'.$employeeId.'/deletion-preview')
            ->assertOk()->assertJsonPath('mode', 'delete')->assertJsonPath('can_proceed', true);
        $this->browserRequest()->deleteJson('/api/v1/management/employees/'.$employeeId)
            ->assertOk()->assertJsonPath('deleted', true);

        $this->assertDatabaseMissing('employees', ['id' => $employeeId]);
        $this->assertDatabaseHas('management_change_events', [
            'subject_type' => 'employee', 'subject_id' => $employeeId, 'action' => 'permanently_deleted',
        ]);
    }

    public function test_pending_invitation_does_not_block_permanent_delete_but_accepted_invitation_requires_archive(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'UTC'));
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner();
        [$unit, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);

        $pendingEmployee = $this->createEmployee($unit->getKey(), $outlet->getKey());
        $pendingInviteId = $this->insertInvitation($tenant->getKey(), $owner->getKey(), $pendingEmployee, null);
        $this->browserRequest()->getJson('/api/v1/management/employees/'.$pendingEmployee.'/deletion-preview')
            ->assertOk()->assertJsonPath('mode', 'delete')->assertJsonPath('can_proceed', true);
        $this->browserRequest()->deleteJson('/api/v1/management/employees/'.$pendingEmployee)
            ->assertOk()->assertJsonPath('deleted', true);
        $this->assertDatabaseMissing('tenant_access_invitations', ['id' => $pendingInviteId]);
        $this->assertDatabaseMissing('employees', ['id' => $pendingEmployee]);
        $this->assertDatabaseHas('management_change_events', [
            'subject_type' => 'employee', 'subject_id' => $pendingEmployee, 'action' => 'permanently_deleted',
        ]);

        $acceptedEmployee = $this->createEmployee($unit->getKey(), $outlet->getKey());
        $this->insertInvitation($tenant->getKey(), $owner->getKey(), $acceptedEmployee, now());
        $this->browserRequest()->getJson('/api/v1/management/employees/'.$acceptedEmployee.'/deletion-preview')
            ->assertOk()->assertJsonPath('mode', 'archive')->assertJsonPath('history.invitations', 1);
    }

    public function test_archived_employee_disappears_from_active_list_and_keeps_reporting_history_after_restore(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'UTC'));
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner();
        [$unit, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);
        $employeeId = $this->createEmployee($unit->getKey(), $outlet->getKey());
        DB::table('attendance_sessions')->insert([
            'tenant_id' => $tenant->getKey(), 'employee_id' => $employeeId, 'outlet_id' => $outlet->getKey(),
            'work_date' => '2026-11-29', 'status' => 'closed', 'check_in_at' => '2026-11-29 08:00:00',
            'check_out_at' => '2026-11-29 17:00:00', 'schedule_snapshot' => '{}', 'policy_snapshot' => '{}',
            'assignment_snapshot' => '{}', 'review_indicators' => '[]', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $before = $this->browserRequest()->getJson('/api/v1/management/reports/attendance?from=2026-11-29&to=2026-11-29')
            ->assertOk()->json('data');

        $preview = $this->browserRequest()->getJson('/api/v1/management/employees/'.$employeeId.'/deletion-preview')
            ->assertOk()->assertJsonPath('mode', 'archive')->assertJsonPath('history.attendance_days', 1);
        $this->assertSame(['attendance_days' => 1], $preview->json('history'));
        $this->browserRequest()->postJson('/api/v1/management/employees/'.$employeeId.'/archive')
            ->assertOk()->assertJsonPath('archived', true);
        $this->browserRequest()->getJson('/api/v1/management/employees')->assertOk()
            ->assertJsonMissing(['id' => $employeeId]);
        $this->browserRequest()->getJson('/api/v1/management/employees?status=archived')->assertOk()
            ->assertJsonFragment(['id' => $employeeId, 'name' => 'Arsip QA']);
        $after = $this->browserRequest()->getJson('/api/v1/management/reports/attendance?from=2026-11-29&to=2026-11-29')
            ->assertOk()->json('data');
        $this->assertSame($before, $after);
        $this->assertDatabaseHas('attendance_sessions', ['employee_id' => $employeeId, 'work_date' => '2026-11-29']);

        $this->browserRequest()->postJson('/api/v1/management/employees/'.$employeeId.'/restore')
            ->assertOk()->assertJsonPath('restored', true);
        $this->browserRequest()->getJson('/api/v1/management/employees')->assertOk()
            ->assertJsonFragment(['id' => $employeeId, 'name' => 'Arsip QA']);
        // Restoring to the same outlet it had before the archive must reopen
        // the placement that the archive closed earlier the same day.
        $this->browserRequest()->getJson('/api/v1/management/employees/'.$employeeId)->assertOk()
            ->assertJsonPath('employee.outlet_id', null);
        $this->browserRequest()->putJson('/api/v1/management/employees/'.$employeeId, [
            'name' => 'Arsip QA', 'business_unit_id' => $unit->getKey(),
            'outlet_id' => $outlet->getKey(), 'effective_from' => '2026-11-30',
        ])->assertOk()->assertJsonPath('employee.outlet_id', (int) $outlet->getKey());
        $this->assertDatabaseHas('management_change_events', [
            'subject_type' => 'employee', 'subject_id' => $employeeId, 'action' => 'archived',
        ]);
        $this->assertDatabaseHas('management_change_events', [
            'subject_type' => 'employee', 'subject_id' => $employeeId, 'action' => 'restored',
        ]);
    }

    public function test_outlet_archive_preview_blocks_active_employee_and_owner_only_routes_reject_supervisor(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'UTC'));
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        [$unit, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);
        $employeeId = $this->createEmployee($unit->getKey(), $outlet->getKey());
        $this->browserRequest()->getJson('/api/v1/management/outlets/'.$outlet->getKey().'/deletion-preview')
            ->assertOk()->assertJsonPath('mode', 'archive')->assertJsonPath('can_proceed', false)
            ->assertJsonPath('active_employees.0.id', $employeeId);

        [$supervisorUser] = $this->membershipFor($owner, TenantRole::Supervisor);
        $this->loginAs($supervisorUser);
        $this->browserRequest()->getJson('/api/v1/management/outlets/'.$outlet->getKey().'/deletion-preview')->assertForbidden();
        $this->browserRequest()->postJson('/api/v1/management/outlets/'.$outlet->getKey().'/archive')->assertForbidden();
    }

    public function test_owner_moves_all_primary_employees_and_can_then_archive_the_outlet_without_changing_old_reports(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'UTC'));
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner();
        [$unit, $origin] = $this->unitWithOutlet($owner, 'Unit QA', 'Outlet Asal');
        [, $target] = $this->unitWithOutlet($owner, 'Unit QA', 'Outlet Tujuan');
        $this->loginAs($ownerUser);
        $employeeIds = [
            $this->createEmployee($unit->getKey(), $origin->getKey()),
            $this->createEmployee($unit->getKey(), $origin->getKey()),
            $this->createEmployee($unit->getKey(), $origin->getKey()),
        ];
        foreach ($employeeIds as $employeeId) {
            DB::table('attendance_sessions')->insert([
                'tenant_id' => $tenant->getKey(), 'employee_id' => $employeeId, 'outlet_id' => $origin->getKey(),
                'work_date' => '2026-11-29', 'status' => 'closed', 'check_in_at' => '2026-11-29 08:00:00',
                'check_out_at' => '2026-11-29 17:00:00', 'schedule_snapshot' => '{}', 'policy_snapshot' => '{}',
                'assignment_snapshot' => '{}', 'review_indicators' => '[]', 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $before = $this->browserRequest()->getJson('/api/v1/management/reports/attendance?from=2026-11-29&to=2026-11-29')
            ->assertOk()->json('data');

        $this->browserRequest()->postJson('/api/v1/management/outlets/'.$origin->getKey().'/move-employees', [
            'target_outlet_id' => $target->getKey(),
        ])->assertOk()->assertJsonPath('moved', 3)->assertJsonPath('target_outlet.id', $target->getKey());

        foreach ($employeeIds as $employeeId) {
            $this->assertDatabaseHas('employee_outlet_assignments', [
                'employee_id' => $employeeId, 'outlet_id' => $origin->getKey(), 'effective_until' => '2026-11-30 12:00:00',
            ]);
            $this->assertDatabaseHas('employee_outlet_assignments', [
                'employee_id' => $employeeId, 'outlet_id' => $target->getKey(), 'effective_from' => '2026-11-30 12:00:00',
            ]);
        }
        $this->assertDatabaseHas('management_change_events', [
            'subject_type' => 'outlet', 'subject_id' => $origin->getKey(), 'action' => 'employees_moved',
        ]);
        $preview = $this->browserRequest()->getJson('/api/v1/management/outlets/'.$origin->getKey().'/deletion-preview')
            ->assertOk()->assertJsonPath('can_proceed', true);
        $this->browserRequest()->postJson('/api/v1/management/outlets/'.$origin->getKey().'/archive')->assertOk();
        $after = $this->browserRequest()->getJson('/api/v1/management/reports/attendance?from=2026-11-29&to=2026-11-29')
            ->assertOk()->json('data');
        $this->assertSame($before, $after);
        $this->assertSame([], $preview->json('active_employees'));
    }

    public function test_move_employees_rejects_active_sessions_without_changing_assignments(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'UTC'));
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner();
        [$unit, $origin] = $this->unitWithOutlet($owner, 'Unit QA', 'Outlet Asal');
        [, $target] = $this->unitWithOutlet($owner, 'Unit QA', 'Outlet Tujuan');
        $this->loginAs($ownerUser);
        $employeeId = $this->createEmployee($unit->getKey(), $origin->getKey());
        DB::table('attendance_sessions')->insert([
            'tenant_id' => $tenant->getKey(), 'employee_id' => $employeeId, 'outlet_id' => $origin->getKey(),
            'work_date' => '2026-11-30', 'status' => 'active', 'check_in_at' => '2026-11-30 08:00:00',
            'check_out_at' => null, 'schedule_snapshot' => '{}', 'policy_snapshot' => '{}',
            'assignment_snapshot' => '{}', 'review_indicators' => '[]', 'created_at' => now(), 'updated_at' => now(),
        ]);

        $this->browserRequest()->postJson('/api/v1/management/outlets/'.$origin->getKey().'/move-employees', [
            'target_outlet_id' => $target->getKey(),
        ])->assertStatus(409);
        $this->assertDatabaseHas('employee_outlet_assignments', [
            'employee_id' => $employeeId, 'outlet_id' => $origin->getKey(), 'effective_until' => '9999-12-31 23:59:59',
        ]);
        $this->assertDatabaseMissing('employee_outlet_assignments', [
            'employee_id' => $employeeId, 'outlet_id' => $target->getKey(),
        ]);
    }

    public function test_move_employees_rejects_same_archived_and_foreign_target_outlets(): void
    {
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        [, $origin] = $this->unitWithOutlet($owner, 'Unit QA', 'Outlet Asal');
        [, $archived] = $this->unitWithOutlet($owner, 'Unit QA', 'Outlet Arsip');
        [, , $foreignOwner] = $this->tenantWithOwner('Foreign tenant');
        [, $foreignTarget] = $this->unitWithOutlet($foreignOwner, 'Unit QA', 'Outlet Lain');
        $this->loginAs($ownerUser);
        $archived->forceFill(['archived_at' => now()])->save();
        foreach ([(int) $origin->getKey(), (int) $archived->getKey(), (int) $foreignTarget->getKey()] as $targetId) {
            $this->browserRequest()->postJson('/api/v1/management/outlets/'.$origin->getKey().'/move-employees', [
                'target_outlet_id' => $targetId,
            ])->assertStatus(422);
        }
    }

    public function test_supervisor_and_foreign_tenant_cannot_use_any_profile_archive_endpoint(): void
    {
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        [$unit, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);
        $employeeId = $this->createEmployee($unit->getKey(), $outlet->getKey());
        [$supervisorUser] = $this->membershipFor($owner, TenantRole::Supervisor);
        [$foreignUser, , $foreignOwner] = $this->tenantWithOwner('Foreign tenant');
        [$foreignUnit, $foreignOutlet] = $this->unitWithOutlet($foreignOwner);
        $foreignEmployeeId = $this->createEmployeeAs($foreignOwner, $foreignUnit->getKey(), $foreignOutlet->getKey());

        $employeeRoutes = [
            fn (int $id) => $this->getJson('/api/v1/management/employees/'.$id.'/deletion-preview'),
            fn (int $id) => $this->deleteJson('/api/v1/management/employees/'.$id),
            fn (int $id) => $this->postJson('/api/v1/management/employees/'.$id.'/archive'),
            fn (int $id) => $this->postJson('/api/v1/management/employees/'.$id.'/restore'),
        ];
        $outletRoutes = [
            fn (int $id) => $this->getJson('/api/v1/management/outlets/'.$id.'/deletion-preview'),
            fn (int $id) => $this->deleteJson('/api/v1/management/outlets/'.$id),
            fn (int $id) => $this->postJson('/api/v1/management/outlets/'.$id.'/archive'),
            fn (int $id) => $this->postJson('/api/v1/management/outlets/'.$id.'/restore'),
        ];

        $this->loginAs($supervisorUser);
        foreach ($employeeRoutes as $route) $route($employeeId)->assertForbidden();
        foreach ($outletRoutes as $route) $route((int) $outlet->getKey())->assertForbidden();

        $this->loginAs($ownerUser);
        foreach ($employeeRoutes as $route) $route($foreignEmployeeId)->assertNotFound();
        foreach ($outletRoutes as $route) $route((int) $foreignOutlet->getKey())->assertNotFound();

        $this->loginAs($foreignUser);
        foreach ($employeeRoutes as $route) $route($employeeId)->assertNotFound();
        foreach ($outletRoutes as $route) $route((int) $outlet->getKey())->assertNotFound();
    }

    public function test_move_employees_is_owner_only_and_tenant_scoped(): void
    {
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        [, $origin] = $this->unitWithOutlet($owner, 'Unit QA', 'Outlet Asal');
        [, $target] = $this->unitWithOutlet($owner, 'Unit QA', 'Outlet Tujuan');
        [$supervisorUser] = $this->membershipFor($owner, TenantRole::Supervisor);
        [$foreignUser, , $foreignOwner] = $this->tenantWithOwner('Foreign tenant');
        [, $foreignOutlet] = $this->unitWithOutlet($foreignOwner, 'Unit QA', 'Outlet Lain');

        $this->loginAs($supervisorUser);
        $this->browserRequest()->postJson('/api/v1/management/outlets/'.$origin->getKey().'/move-employees', [
            'target_outlet_id' => $target->getKey(),
        ])->assertForbidden();

        $this->loginAs($ownerUser);
        $this->browserRequest()->postJson('/api/v1/management/outlets/'.$origin->getKey().'/move-employees', [
            'target_outlet_id' => $foreignOutlet->getKey(),
        ])->assertStatus(422);
        $this->browserRequest()->postJson('/api/v1/management/outlets/'.$foreignOutlet->getKey().'/move-employees', [
            'target_outlet_id' => $target->getKey(),
        ])->assertNotFound();

        $this->loginAs($foreignUser);
        $this->browserRequest()->postJson('/api/v1/management/outlets/'.$origin->getKey().'/move-employees', [
            'target_outlet_id' => $foreignOutlet->getKey(),
        ])->assertNotFound();
    }

    public function test_employee_delete_rejects_history_and_archived_profiles(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'UTC'));
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner();
        [$unit, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);
        $employeeId = $this->createEmployee($unit->getKey(), $outlet->getKey());
        DB::table('attendance_sessions')->insert([
            'tenant_id' => $tenant->getKey(), 'employee_id' => $employeeId, 'outlet_id' => $outlet->getKey(),
            'work_date' => '2026-11-29', 'status' => 'closed', 'check_in_at' => '2026-11-29 08:00:00',
            'check_out_at' => '2026-11-29 17:00:00', 'schedule_snapshot' => '{}', 'policy_snapshot' => '{}',
            'assignment_snapshot' => '{}', 'review_indicators' => '[]', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->browserRequest()->deleteJson('/api/v1/management/employees/'.$employeeId)->assertStatus(409);
        $this->browserRequest()->postJson('/api/v1/management/employees/'.$employeeId.'/archive')->assertOk();
        $this->browserRequest()->deleteJson('/api/v1/management/employees/'.$employeeId)->assertStatus(409);
        $this->assertDatabaseHas('attendance_sessions', ['employee_id' => $employeeId]);
    }

    public function test_outlet_archive_hides_from_active_list_restores_and_permanent_delete_cleans_unused_records(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'UTC'));
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner();
        [$unit, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);
        $employee = app(\App\Services\OrganizationService::class)->registerEmployee($owner, 'Historical employee');
        DB::table('employee_outlet_assignments')->insert([
            'tenant_id' => $tenant->getKey(), 'employee_id' => $employee->getKey(), 'outlet_id' => $outlet->getKey(),
            'assignment_type' => 'primary', 'effective_from' => '2026-11-01 00:00:00', 'effective_until' => '2026-11-29 00:00:00',
            'created_by_membership_id' => $owner->getKey(),
        ]);
        DB::table('attendance_sessions')->insert([
            'tenant_id' => $tenant->getKey(), 'employee_id' => $employee->getKey(), 'outlet_id' => $outlet->getKey(),
            'work_date' => '2026-11-29', 'status' => 'closed', 'check_in_at' => '2026-11-29 08:00:00',
            'check_out_at' => '2026-11-29 17:00:00', 'schedule_snapshot' => '{}', 'policy_snapshot' => '{}',
            'assignment_snapshot' => '{}', 'review_indicators' => '[]', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->browserRequest()->postJson('/api/v1/management/outlets/'.$outlet->getKey().'/archive')->assertOk();
        $this->browserRequest()->getJson('/api/v1/management/outlets')->assertJsonMissing(['id' => $outlet->getKey()]);
        $this->browserRequest()->getJson('/api/v1/management/outlets?status=archived')->assertJsonFragment(['id' => $outlet->getKey()]);
        $this->browserRequest()->postJson('/api/v1/management/outlets/'.$outlet->getKey().'/restore')->assertOk();
        $this->assertDatabaseHas('management_change_events', ['subject_type' => 'outlet', 'subject_id' => $outlet->getKey(), 'action' => 'restored']);

        [$unusedUnit, $unusedOutlet] = $this->unitWithOutlet($owner, 'Unused Unit', 'Unused Outlet');
        $this->browserRequest()->getJson('/api/v1/management/outlets/'.$unusedOutlet->getKey().'/deletion-preview')
            ->assertOk()->assertJsonPath('mode', 'delete')->assertJsonPath('can_proceed', true);
        $this->browserRequest()->deleteJson('/api/v1/management/outlets/'.$unusedOutlet->getKey())->assertOk();
        $this->assertDatabaseMissing('outlets', ['id' => $unusedOutlet->getKey()]);
        $this->assertDatabaseMissing('business_units', ['id' => $unusedUnit->getKey()]);
        $this->browserRequest()->deleteJson('/api/v1/management/outlets/'.$outlet->getKey())->assertStatus(409);
    }

    private function insertInvitation(int $tenantId, int $membershipId, int $employeeId, mixed $acceptedAt): int
    {
        return (int) DB::table('tenant_access_invitations')->insertGetId([
            'tenant_id' => $tenantId,
            'created_by_membership_id' => $membershipId,
            'employee_id' => $employeeId,
            'invitee_email' => 'qa-invite-'.$employeeId.'@example.test',
            'role' => 'employee',
            'token_digest' => hash('sha256', (string) $employeeId.'-invite'),
            'expires_at' => now()->addDays(7),
            'accepted_at' => $acceptedAt,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function createEmployeeAs(TenantMembership $owner, int $unitId, int $outletId): int
    {
        $employee = app(\App\Services\OrganizationService::class)->registerEmployee($owner, 'Foreign employee');
        DB::table('employee_outlet_assignments')->insert([
            'tenant_id' => $owner->tenant_id, 'employee_id' => $employee->getKey(), 'outlet_id' => $outletId,
            'assignment_type' => 'primary', 'effective_from' => '2026-11-01 00:00:00', 'effective_until' => '2027-01-01 00:00:00',
            'created_by_membership_id' => $owner->getKey(),
        ]);

        return (int) $employee->getKey();
    }

    private function createEmployee(int $unitId, int $outletId): int
    {
        $response = $this->browserRequest()->postJson('/api/v1/management/employees', [
            'name' => 'Arsip QA', 'business_unit_id' => $unitId, 'outlet_id' => $outletId, 'effective_from' => '2026-11-30',
        ])->assertCreated();

        return (int) $response->json('employee.id');
    }

    private function loginAs(User $user): void
    {
        $response = $this->browserRequest()->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'password'])->assertOk();
        $cookie = $response->getCookie(config('session.cookie'));
        if ($cookie) $this->withCookie(config('session.cookie'), $cookie->getValue());
        Auth::forgetGuards();
    }

    private function browserRequest(): static
    {
        return $this->withCredentials()->withHeaders(['Origin' => 'http://localhost:3000', 'Referer' => 'http://localhost:3000/']);
    }
}
