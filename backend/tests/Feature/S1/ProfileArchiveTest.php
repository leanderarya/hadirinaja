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
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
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

    public function test_invitation_only_profile_can_be_permanently_deleted(): void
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
        $acceptedInviteId = $this->insertInvitation($tenant->getKey(), $owner->getKey(), $acceptedEmployee, now());
        $this->browserRequest()->getJson('/api/v1/management/employees/'.$acceptedEmployee.'/deletion-preview')
            ->assertOk()->assertJsonPath('mode', 'delete')->assertJsonPath('can_proceed', true);
        $this->browserRequest()->deleteJson('/api/v1/management/employees/'.$acceptedEmployee)
            ->assertOk()->assertJsonPath('deleted', true);
        $this->assertDatabaseMissing('tenant_access_invitations', ['id' => $acceptedInviteId]);
        $this->assertDatabaseMissing('employees', ['id' => $acceptedEmployee]);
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

    public function test_owner_can_delete_identity_without_changing_historical_report_totals(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'UTC'));
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner();
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);
        $employeeId = $this->createEmployee((int) $outlet->business_unit_id, (int) $outlet->getKey());
        DB::table('attendance_sessions')->insert([
            'tenant_id' => $tenant->getKey(), 'employee_id' => $employeeId, 'outlet_id' => $outlet->getKey(),
            'work_date' => '2026-11-29', 'status' => 'closed', 'check_in_at' => '2026-11-29 08:00:00',
            'check_out_at' => '2026-11-29 17:00:00', 'schedule_snapshot' => '{}', 'policy_snapshot' => '{}',
            'assignment_snapshot' => '{}', 'review_indicators' => '[]', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $before = $this->browserRequest()->getJson('/api/v1/management/reports/attendance?from=2026-11-29&to=2026-11-29')
            ->assertOk()->json('totals');
        $this->browserRequest()->getJson('/api/v1/management/employees/'.$employeeId.'/deletion-preview')
            ->assertOk()->assertJsonPath('mode', 'archive')->assertJsonPath('can_delete_identity', true)
            ->assertJsonPath('identity_history.attendance_days', 1)
            ->assertJsonPath('history_dates.attendance_days.first_date', '2026-11-29')
            ->assertJsonPath('history_dates.attendance_days.last_date', '2026-11-29');
        $this->browserRequest()->postJson('/api/v1/management/employees/'.$employeeId.'/delete-identity', ['confirm_name' => 'wrong'])
            ->assertUnprocessable();
        $this->browserRequest()->postJson('/api/v1/management/employees/'.$employeeId.'/delete-identity', ['confirm_name' => 'Arsip QA'])
            ->assertOk()->assertJsonPath('deleted', true);
        $after = $this->browserRequest()->getJson('/api/v1/management/reports/attendance?from=2026-11-29&to=2026-11-29')
            ->assertOk()->assertJsonPath('data.0.employee.name', 'Karyawan terhapus')->assertJsonPath('data.0.employee.identity_deleted', true)
            ->json('totals');
        $this->assertSame($before, $after);
        $this->browserRequest()->getJson('/api/v1/management/employees')->assertOk()->assertJsonMissing(['id' => $employeeId]);
        $this->browserRequest()->getJson('/api/v1/management/employees?status=archived')->assertOk()->assertJsonMissing(['id' => $employeeId]);
        $this->browserRequest()->postJson('/api/v1/management/employees/'.$employeeId.'/restore')->assertStatus(409);
        $this->assertDatabaseHas('employees', ['id' => $employeeId, 'name' => 'Karyawan terhapus']);
        $this->assertDatabaseHas('management_change_events', [
            'subject_type' => 'employee', 'subject_id' => $employeeId, 'action' => 'identity_deleted',
        ]);
        $this->browserRequest()->postJson('/api/v1/management/employees/'.$employeeId.'/delete-identity', ['confirm_name' => 'Karyawan terhapus'])
            ->assertOk()->assertJsonPath('deleted', true);
        $this->assertSame(1, DB::table('management_change_events')->where('action', 'identity_deleted')->where('subject_id', $employeeId)->count());
        $audit = DB::table('management_change_events')->where('action', 'identity_deleted')->first();
        $this->assertStringNotContainsString('Arsip QA', (string) $audit->changed_fields);
    }

    public function test_deleted_identity_rejects_corrections_reconstructions_and_finalizations(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'UTC'));
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner();
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);
        $employeeId = $this->createEmployee((int) $outlet->business_unit_id, (int) $outlet->getKey());
        $sessionId = (int) DB::table('attendance_sessions')->insertGetId([
            'tenant_id' => $tenant->getKey(), 'employee_id' => $employeeId, 'outlet_id' => $outlet->getKey(),
            'work_date' => '2026-11-29', 'status' => 'closed', 'check_in_at' => '2026-11-29 08:00:00',
            'check_out_at' => '2026-11-29 17:00:00', 'schedule_snapshot' => '{}', 'policy_snapshot' => '{}',
            'assignment_snapshot' => '{}', 'review_indicators' => '[]', 'created_at' => now(), 'updated_at' => now(),
        ]);

        $this->browserRequest()->postJson('/api/v1/management/employees/'.$employeeId.'/delete-identity', ['confirm_name' => 'Arsip QA'])
            ->assertOk();
        $this->browserRequest()->withHeader('Idempotency-Key', (string) Str::uuid())
            ->postJson('/api/v1/management/attendance/sessions/'.$sessionId.'/corrections', [
            'effective_check_out_at' => '2026-11-29T17:00:00+00:00', 'reason' => 'QA correction rejection',
        ])->assertStatus(409)->assertJsonPath('code', 'employee_identity_deleted');
        $this->browserRequest()->withHeader('Idempotency-Key', (string) Str::uuid())
            ->postJson('/api/v1/management/attendance/reconstructions', [
            'employee_id' => $employeeId, 'work_date' => '2026-11-29',
            'effective_check_in_at' => '2026-11-29T08:00:00+00:00',
            'effective_check_out_at' => '2026-11-29T17:00:00+00:00',
            'effective_outlet_id' => $outlet->getKey(), 'reason' => 'QA reconstruction rejection',
        ])->assertStatus(409)->assertJsonPath('code', 'employee_identity_deleted');
        $this->browserRequest()->postJson('/api/v1/management/attendance/finalizations', [
            'employee_id' => $employeeId, 'work_date' => '2026-11-29',
            'outcome' => 'present', 'reason' => 'QA finalization rejection',
        ])->assertStatus(409)->assertJsonPath('code', 'employee_identity_deleted');
    }

    public function test_identity_deletion_preserves_attendance_foreign_keys_and_anonymizes_a_referenced_user(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'UTC'));
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner();
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);
        $employeeId = $this->createEmployee((int) $outlet->business_unit_id, (int) $outlet->getKey());
        [$employeeUser, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(\App\Services\TenantMembershipService::class)->linkEmployee(
            $owner, $membership, Employee::query()->findOrFail($employeeId),
        );
        $oldEmail = $employeeUser->email;
        $evidence = $this->insertClosedEvidence($tenant->getKey(), $membership->getKey(), $employeeId, $outlet->getKey());

        $this->browserRequest()->postJson('/api/v1/management/employees/'.$employeeId.'/delete-identity', ['confirm_name' => 'Arsip QA'])
            ->assertOk();

        $this->assertDatabaseHas('tenant_memberships', [
            'id' => $membership->getKey(), 'is_active' => false, 'revoked_at' => now(),
        ]);
        $this->assertDatabaseHas('employee_user_links', [
            'tenant_id' => $tenant->getKey(), 'tenant_membership_id' => $membership->getKey(), 'employee_id' => $employeeId,
        ]);
        $this->assertDatabaseHas('attendance_events', ['id' => $evidence['event_id']]);
        $this->assertDatabaseHas('attendance_idempotency_records', ['id' => $evidence['idempotency_id']]);
        $this->assertSame(2, DB::table('information_schema.REFERENTIAL_CONSTRAINTS')
            ->where('CONSTRAINT_SCHEMA', DB::getDatabaseName())->whereIn('CONSTRAINT_NAME', [
                'attendance_event_employee_link_foreign', 'attendance_idem_employee_link_foreign',
            ])->count());
        $this->assertDatabaseMissing('users', ['email' => $oldEmail]);
        $this->assertDatabaseHas('users', [
            'id' => $employeeUser->getKey(), 'name' => 'Karyawan terhapus',
            'email' => 'deleted-'.$employeeUser->getKey().'@invalid.hadirinaja',
            'phone' => null, 'email_verified_at' => null, 'remember_token' => null,
        ]);
        $this->assertDatabaseMissing('sessions', ['user_id' => $employeeUser->getKey()]);
        $this->browserRequest()->postJson('/api/v1/auth/login', ['identifier' => $oldEmail, 'password' => 'password'])
            ->assertUnauthorized();
    }

    public function test_identity_deletion_fully_removes_unreferenced_employee_link_membership_and_user(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'UTC'));
        [$ownerUser, , $owner] = $this->tenantWithOwner();
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);
        $employeeId = $this->createEmployee((int) $outlet->business_unit_id, (int) $outlet->getKey());
        [$employeeUser, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(\App\Services\TenantMembershipService::class)->linkEmployee(
            $owner, $membership, Employee::query()->findOrFail($employeeId),
        );

        $this->browserRequest()->postJson('/api/v1/management/employees/'.$employeeId.'/delete-identity', ['confirm_name' => 'Arsip QA'])
            ->assertOk();

        $this->assertDatabaseMissing('employee_user_links', ['tenant_membership_id' => $membership->getKey()]);
        $this->assertDatabaseMissing('tenant_memberships', ['id' => $membership->getKey()]);
        $this->assertDatabaseMissing('users', ['id' => $employeeUser->getKey()]);
    }

    public function test_linked_user_with_membership_elsewhere_keeps_login_after_identity_deletion(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'UTC'));
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner();
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);
        $employeeId = $this->createEmployee((int) $outlet->business_unit_id, (int) $outlet->getKey());
        [$accountUser, $employeeMembership] = $this->membershipFor($owner, TenantRole::Employee);
        app(\App\Services\TenantMembershipService::class)->linkEmployee(
            $owner, $employeeMembership, Employee::query()->findOrFail($employeeId),
        );
        [$foreignOwnerUser, $foreignTenant, $foreignOwner] = $this->tenantWithOwner('Another organization');
        $foreignMembership = app(\App\Services\TenantMembershipService::class)->addMembership($foreignOwner, $accountUser);
        app(\App\Services\TenantMembershipService::class)->assignRole($foreignOwner, $foreignMembership, TenantRole::Employee);
        DB::table('attendance_sessions')->insert([
            'tenant_id' => $tenant->getKey(), 'employee_id' => $employeeId, 'outlet_id' => $outlet->getKey(),
            'work_date' => '2026-11-29', 'status' => 'closed', 'check_in_at' => '2026-11-29 08:00:00',
            'check_out_at' => '2026-11-29 17:00:00', 'schedule_snapshot' => '{}', 'policy_snapshot' => '{}',
            'assignment_snapshot' => '{}', 'review_indicators' => '[]', 'created_at' => now(), 'updated_at' => now(),
        ]);

        $this->browserRequest()->postJson('/api/v1/management/employees/'.$employeeId.'/delete-identity', ['confirm_name' => 'Arsip QA'])
            ->assertOk();
        $this->assertDatabaseHas('users', ['id' => $accountUser->getKey()]);
        $this->assertDatabaseHas('tenant_memberships', [
            'id' => $foreignMembership->getKey(), 'tenant_id' => $foreignTenant->getKey(), 'user_id' => $accountUser->getKey(), 'is_active' => true,
        ]);

        $this->loginAs($accountUser);
        $this->browserRequest()->postJson('/api/v1/auth/tenant', ['membership_id' => $foreignMembership->getKey()])
            ->assertOk()->assertJsonPath('active_membership.id', (int) $foreignMembership->getKey());
        $this->assertNotSame((int) $ownerUser->getKey(), (int) $foreignOwnerUser->getKey());
    }

    public function test_identity_deletion_respects_legal_hold_and_removes_unheld_photo_files(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'UTC'));
        Storage::fake('local');
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner();
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);

        $heldEmployeeId = $this->createEmployee((int) $outlet->business_unit_id, (int) $outlet->getKey());
        [$heldUser, $heldMembership] = $this->membershipFor($owner, TenantRole::Employee);
        app(\App\Services\TenantMembershipService::class)->linkEmployee(
            $owner, $heldMembership, Employee::query()->findOrFail($heldEmployeeId),
        );
        $heldEvidence = $this->insertClosedEvidence($tenant->getKey(), $heldMembership->getKey(), $heldEmployeeId, $outlet->getKey());
        DB::table('attendance_evidence_legal_hold_events')->insert([
            'tenant_id' => $tenant->getKey(), 'attendance_evidence_id' => $heldEvidence['id'],
            'attendance_event_id' => $heldEvidence['event_id'], 'hold_reference' => 'qa-legal-hold',
            'action' => 'placed', 'actor_membership_id' => $owner->getKey(), 'occurred_at' => now('UTC'),
        ]);
        $this->browserRequest()->postJson('/api/v1/management/employees/'.$heldEmployeeId.'/delete-identity', ['confirm_name' => 'Arsip QA'])
            ->assertStatus(409)->assertJsonPath('code', 'employee_evidence_legal_hold');
        Storage::disk('local')->assertExists($heldEvidence['path']);
        $this->assertDatabaseHas('attendance_evidence', ['id' => $heldEvidence['id'], 'lifecycle_state' => 'available']);
        $this->assertDatabaseHas('employees', ['id' => $heldEmployeeId, 'identity_deleted_at' => null]);

        $freeEmployeeId = $this->createEmployee((int) $outlet->business_unit_id, (int) $outlet->getKey());
        [, $freeMembership] = $this->membershipFor($owner, TenantRole::Employee);
        app(\App\Services\TenantMembershipService::class)->linkEmployee(
            $owner, $freeMembership, Employee::query()->findOrFail($freeEmployeeId),
        );
        $freeEvidence = $this->insertClosedEvidence($tenant->getKey(), $freeMembership->getKey(), $freeEmployeeId, $outlet->getKey());
        $this->browserRequest()->postJson('/api/v1/management/employees/'.$freeEmployeeId.'/delete-identity', ['confirm_name' => 'Arsip QA'])
            ->assertOk();
        Storage::disk('local')->assertMissing($freeEvidence['path']);
        $this->assertDatabaseHas('attendance_evidence', ['id' => $freeEvidence['id'], 'lifecycle_state' => 'purged', 'storage_path' => null]);
        $this->assertDatabaseHas('attendance_evidence_audit_events', [
            'attendance_evidence_id' => $freeEvidence['id'], 'action' => 'deletion', 'outcome' => 'success',
        ]);
        $this->assertDatabaseHas('tenant_memberships', ['id' => $heldMembership->getKey(), 'is_active' => true]);
        $this->assertDatabaseHas('users', ['id' => $heldUser->getKey()]);
    }

    public function test_identity_deletion_blocks_active_sessions_and_management_accounts(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'UTC'));
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner();
        [, $outlet] = $this->unitWithOutlet($owner);
        $this->loginAs($ownerUser);
        $activeEmployeeId = $this->createEmployee((int) $outlet->business_unit_id, (int) $outlet->getKey());
        $activeSessionId = (int) DB::table('attendance_sessions')->insertGetId([
            'tenant_id' => $tenant->getKey(), 'employee_id' => $activeEmployeeId, 'outlet_id' => $outlet->getKey(),
            'work_date' => '2026-11-30', 'status' => 'active', 'check_in_at' => '2026-11-30 08:00:00',
            'check_out_at' => null, 'schedule_snapshot' => '{}', 'policy_snapshot' => '{}',
            'assignment_snapshot' => '{}', 'review_indicators' => '[]', 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('attendance_active_session_owners')->insert([
            'tenant_id' => $tenant->getKey(), 'employee_id' => $activeEmployeeId,
            'attendance_session_id' => $activeSessionId, 'created_at' => now(),
        ]);
        $this->browserRequest()->getJson('/api/v1/management/employees/'.$activeEmployeeId.'/deletion-preview')
            ->assertOk()->assertJsonPath('can_delete_identity', false)
            ->assertJsonPath('identity_blocked_reason', 'Selesaikan absen keluar dulu');
        $this->browserRequest()->postJson('/api/v1/management/employees/'.$activeEmployeeId.'/delete-identity', ['confirm_name' => 'Arsip QA'])
            ->assertStatus(409)->assertJsonPath('code', 'employee_active_session');
        $this->assertDatabaseHas('employees', ['id' => $activeEmployeeId, 'name' => 'Arsip QA', 'identity_deleted_at' => null]);

        $supervisorEmployeeId = $this->createEmployee((int) $outlet->business_unit_id, (int) $outlet->getKey());
        [$supervisorUser, $supervisor] = $this->membershipFor($owner, TenantRole::Supervisor);
        DB::table('employee_user_links')->insert([
            'tenant_id' => $tenant->getKey(), 'tenant_membership_id' => $supervisor->getKey(),
            'employee_id' => $supervisorEmployeeId, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->browserRequest()->getJson('/api/v1/management/employees/'.$supervisorEmployeeId.'/deletion-preview')
            ->assertOk()->assertJsonPath('can_delete_identity', false)
            ->assertJsonPath('identity_blocked_reason', 'Cabut peran Owner/Supervisor dulu');
        $this->browserRequest()->postJson('/api/v1/management/employees/'.$supervisorEmployeeId.'/delete-identity', ['confirm_name' => 'Arsip QA'])
            ->assertStatus(409)->assertJsonPath('code', 'employee_management_role');
        $this->assertDatabaseHas('employees', ['id' => $supervisorEmployeeId, 'name' => 'Arsip QA', 'identity_deleted_at' => null]);
        $this->loginAs($supervisorUser);
        $this->browserRequest()->postJson('/api/v1/management/employees/'.$supervisorEmployeeId.'/delete-identity', ['confirm_name' => 'Arsip QA'])
            ->assertForbidden();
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

    private function insertClosedEvidence(int $tenantId, int $membershipId, int $employeeId, int $outletId): array
    {
        $sessionId = (int) DB::table('attendance_sessions')->insertGetId([
            'tenant_id' => $tenantId, 'employee_id' => $employeeId, 'outlet_id' => $outletId,
            'work_date' => '2026-11-29', 'status' => 'closed', 'check_in_at' => '2026-11-29 08:00:00',
            'check_out_at' => '2026-11-29 17:00:00', 'schedule_snapshot' => '{}', 'policy_snapshot' => '{}',
            'assignment_snapshot' => '{}', 'review_indicators' => '[]', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $key = (string) Str::uuid();
        $idempotencyId = (int) DB::table('attendance_idempotency_records')->insertGetId([
            'tenant_id' => $tenantId, 'employee_id' => $employeeId, 'tenant_membership_id' => $membershipId,
            'operation' => 'check_in', 'idempotency_key' => $key, 'request_hash' => hash('sha256', $key),
            'status' => 'completed', 'response_status' => 201, 'response_body' => '{}', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $eventId = (int) DB::table('attendance_events')->insertGetId([
            'tenant_id' => $tenantId, 'employee_id' => $employeeId, 'attendance_session_id' => $sessionId,
            'idempotency_record_id' => $idempotencyId, 'outlet_id' => $outletId,
            'tenant_membership_id' => $membershipId, 'event_type' => 'check_in', 'origin' => 'personal',
            'recorded_at' => '2026-11-29 08:00:00', 'location_capture_status' => 'not_requested',
            'context_snapshot' => '{}', 'created_at' => now(),
        ]);
        $path = 'attendance-evidence/'.$tenantId.'/'.Str::uuid().'.jpg';
        Storage::disk('local')->put($path, 'test-evidence');
        $evidenceId = (int) DB::table('attendance_evidence')->insertGetId([
            'tenant_id' => $tenantId, 'attendance_session_id' => $sessionId, 'attendance_event_id' => $eventId,
            'evidence_type' => 'check_in', 'storage_path' => $path, 'detected_mime_type' => 'image/jpeg',
            'stored_mime_type' => 'image/jpeg', 'stored_size_bytes' => 13, 'image_width' => 1, 'image_height' => 1,
            'sha256' => hash('sha256', 'test-evidence'), 'validation_status' => 'accepted',
            'received_at' => now('UTC'), 'created_at' => now('UTC'),
        ]);

        return ['id' => $evidenceId, 'event_id' => $eventId, 'idempotency_id' => $idempotencyId, 'path' => $path];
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
