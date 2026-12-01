<?php

namespace Tests\Feature\S1;

use App\Enums\TenantRole;
use App\Models\ManagementChangeEvent;
use App\Models\Tenant;
use App\Models\TenantAttendancePolicyVersion;
use App\Models\TenantMembership;
use App\Models\User;
use App\Services\ManagementChangeRecorder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\TestResponse;
use Tests\Support\BuildsTenantFixtures;
use Tests\TestCase;

class OrganizationEndpointTest extends TestCase
{
    use BuildsTenantFixtures, RefreshDatabase;

    public function test_tenant_creation_route_is_throttled(): void
    {
        $middleware = Route::getRoutes()->getByName('api.v1.auth.tenants.store')->gatherMiddleware();

        $this->assertContains('throttle:6,1', $middleware);
    }

    public function test_active_owner_can_create_tenant_with_owner_session_policy_and_audit(): void
    {
        [$user, $existingTenant] = $this->tenantWithOwner('Existing');
        $oldSessionId = $this->loginAs($user);

        $response = $this->browserRequest()->postJson('/api/v1/auth/tenants', [
            'name' => '  New organization  ',
            'attendance_policy' => [
                'attendance_mode' => 'personal',
                'require_personal_photo' => true,
                'auto_checkout_hours' => 12,
                'radius_meters' => 35,
            ],
        ])->assertCreated()->assertJsonPath('active_membership.tenant.name', 'New organization')
            ->assertJsonPath('active_membership.roles.0', TenantRole::Owner->value);
        $this->captureSessionCookie($response);

        $membershipId = (int) $response->json('active_membership.id');
        $membership = TenantMembership::query()->with('tenant')->findOrFail($membershipId);
        $this->assertNotSame($oldSessionId, $response->getCookie(config('session.cookie'))?->getValue());
        $response->assertSessionHas('active_membership_id', $membershipId);
        $this->assertSame(0, $membership->tenant->businessUnits()->count());
        $this->assertSame(1, TenantAttendancePolicyVersion::query()->where('tenant_id', $membership->tenant_id)->count());
        $policy = TenantAttendancePolicyVersion::query()->where('tenant_id', $membership->tenant_id)->firstOrFail()->configuration;
        $this->assertSame('personal', $policy['attendance_mode']);
        $this->assertTrue($policy['require_personal_photo']);
        $this->assertSame(12, $policy['auto_checkout_hours']);
        $this->assertSame(35, $policy['personal_location_validation']['radius_meters']);
        $this->assertDatabaseHas('management_change_events', [
            'tenant_id' => $membership->tenant_id,
            'actor_membership_id' => $membershipId,
            'subject_type' => 'tenant',
            'subject_id' => $membership->tenant_id,
            'action' => 'created',
        ]);
        $this->assertDatabaseHas('tenants', ['id' => $membership->tenant_id, 'name' => 'New organization']);
        $this->assertDatabaseHas('tenants', ['id' => $existingTenant->getKey(), 'name' => 'Existing']);
    }

    public function test_tenant_creation_rejects_kiosk_modes_when_the_feature_is_disabled(): void
    {
        config(['features.kiosk_enabled' => false]);
        [$user] = $this->tenantWithOwner('Existing');
        $this->loginAs($user);
        $beforeCount = Tenant::query()->count();

        $this->browserRequest()->postJson('/api/v1/auth/tenants', [
            'name' => 'Unavailable kiosk organization',
            'attendance_policy' => ['attendance_mode' => 'kiosk'],
        ])->assertUnprocessable()->assertJsonValidationErrors('attendance_policy.attendance_mode');

        $this->assertSame($beforeCount, Tenant::query()->count());
    }

    public function test_only_accounts_with_an_active_owner_membership_can_create_tenants(): void
    {
        [, , $owner] = $this->tenantWithOwner('Supervisor organization');
        [$supervisorUser] = $this->membershipFor($owner, TenantRole::Supervisor);
        $this->loginAs($supervisorUser);
        $this->browserRequest()->postJson('/api/v1/auth/tenants', ['name' => 'Denied'])->assertForbidden();

        [$ownerUser, , $ownerMembership] = $this->tenantWithOwner('Inactive owner');
        $this->loginAs($ownerUser);
        $ownerMembership->forceFill(['is_active' => false])->save();
        $beforeCount = Tenant::query()->count();
        $this->browserRequest()->postJson('/api/v1/auth/tenants', ['name' => 'Also denied'])->assertForbidden();
        $this->assertSame($beforeCount, Tenant::query()->count());
    }

    public function test_creation_rolls_back_tenant_membership_and_policy_if_audit_fails(): void
    {
        [$user] = $this->tenantWithOwner('Creator');
        $this->loginAs($user);
        $beforeCount = Tenant::query()->count();
        $beforePolicyCount = TenantAttendancePolicyVersion::query()->count();
        $recorder = $this->mock(ManagementChangeRecorder::class);
        $recorder->shouldReceive('record')->once()->andThrow(new \RuntimeException('Audit unavailable'));

        $this->browserRequest()->postJson('/api/v1/auth/tenants', ['name' => 'Rolled back'])->assertServerError();

        $this->assertSame($beforeCount, Tenant::query()->count());
        $this->assertDatabaseMissing('tenants', ['name' => 'Rolled back']);
        $this->assertSame($beforePolicyCount, TenantAttendancePolicyVersion::query()->count());
    }

    public function test_owner_can_rename_only_the_active_tenant_and_skips_audit_for_unchanged_name(): void
    {
        [$user, $tenant, $owner] = $this->tenantWithOwner('Before');
        [$unit, $outlet] = $this->unitWithOutlet($owner, 'Operations', 'Central');
        [, $foreignTenant, $foreignOwner] = $this->tenantWithOwner('Foreign');
        $this->unitWithOutlet($foreignOwner, 'Foreign unit', 'Foreign outlet');
        $this->loginAs($user);

        $this->browserRequest()->putJson('/api/v1/management/organization', ['name' => '  After  '])
            ->assertOk()->assertJsonPath('tenant.id', $tenant->getKey())->assertJsonPath('tenant.name', 'After');
        $eventCount = ManagementChangeEvent::query()->where('tenant_id', $tenant->getKey())->count();
        $this->browserRequest()->putJson('/api/v1/management/organization', ['name' => 'After'])->assertOk();

        $this->assertSame($eventCount, ManagementChangeEvent::query()->where('tenant_id', $tenant->getKey())->count());
        $this->assertSame('After', $tenant->fresh()->name);
        $this->assertSame($unit->getKey(), $outlet->fresh()->business_unit_id);
        $this->assertSame($foreignTenant->getKey(), Tenant::query()->where('name', 'Foreign')->value('id'));
        $this->assertDatabaseHas('management_change_events', [
            'tenant_id' => $tenant->getKey(), 'actor_membership_id' => $owner->getKey(),
            'subject_type' => 'tenant', 'subject_id' => $tenant->getKey(), 'action' => 'updated',
        ]);
        $this->assertSame(0, ManagementChangeEvent::query()->where('tenant_id', $foreignTenant->getKey())->count());
    }

    public function test_supervisor_cannot_rename_tenant_and_name_validation_is_enforced(): void
    {
        [, , $owner] = $this->tenantWithOwner('Protected');
        [$supervisor, $membership] = $this->membershipFor($owner, TenantRole::Supervisor);
        $this->loginAs($supervisor);
        $this->browserRequest()->putJson('/api/v1/management/organization', ['name' => 'Forbidden'])->assertForbidden();
        $this->assertSame('Protected', $owner->tenant->fresh()->name);
        $this->assertSame(0, ManagementChangeEvent::query()->where('tenant_id', $membership->tenant_id)->count());

        $this->loginAs($owner->user);
        $this->browserRequest()->putJson('/api/v1/management/organization', ['name' => str_repeat('A', 256)])
            ->assertUnprocessable()->assertJsonValidationErrors('name');
    }

    public function test_new_tenant_owner_can_create_outlet_without_business_unit_without_affecting_existing_tenant(): void
    {
        [$user, $existingTenant] = $this->tenantWithOwner('Existing');
        $this->loginAs($user);
        $created = $this->browserRequest()->postJson('/api/v1/auth/tenants', ['name' => 'New tenant'])
            ->assertCreated();
        $this->captureSessionCookie($created);
        $newTenantId = (int) $created->json('active_membership.tenant.id');
        $this->assertSame(0, Tenant::query()->findOrFail($existingTenant->getKey())->businessUnits()->count());

        $outletResponse = $this->browserRequest()->postJson('/api/v1/management/outlets', ['name' => 'First outlet'])
            ->assertCreated();
        $outletId = (int) $outletResponse->json('outlet.id');
        $this->assertDatabaseHas('outlets', ['id' => $outletId, 'tenant_id' => $newTenantId]);
        $this->assertSame(1, Tenant::query()->findOrFail($newTenantId)->businessUnits()->count());
        $this->assertSame(0, Tenant::query()->findOrFail($existingTenant->getKey())->businessUnits()->count());
        $this->assertSame(0, DB::table('outlets')->where('tenant_id', $existingTenant->getKey())->count());
    }

    public function test_outlet_audit_failure_rolls_back_default_business_unit(): void
    {
        [$user, $tenant] = $this->tenantWithOwner('Empty tenant');
        $this->loginAs($user);
        $recorder = \Mockery::mock(ManagementChangeRecorder::class)->makePartial();
        $recorder->shouldReceive('record')->once()
            ->withArgs(fn (...$arguments): bool => $arguments[1] === 'outlet')
            ->andThrow(new \RuntimeException('Audit unavailable'));
        $this->instance(ManagementChangeRecorder::class, $recorder);

        $this->browserRequest()->postJson('/api/v1/management/outlets', ['name' => 'First outlet'])->assertServerError();

        $this->assertSame(0, $tenant->businessUnits()->count());
        $this->assertSame(0, $tenant->outlets()->count());
        $this->assertSame(0, ManagementChangeEvent::query()->where('tenant_id', $tenant->getKey())->count());
    }

    public function test_two_first_outlet_requests_reuse_one_default_business_unit(): void
    {
        [$user, $tenant] = $this->tenantWithOwner('New tenant');
        $this->loginAs($user);

        $first = $this->browserRequest()->postJson('/api/v1/management/outlets', ['name' => 'First outlet'])
            ->assertCreated();
        $second = $this->browserRequest()->postJson('/api/v1/management/outlets', ['name' => 'Second outlet'])
            ->assertCreated();

        $this->assertSame(1, $tenant->businessUnits()->where('name', 'Umum')->count());
        $this->assertSame(2, $tenant->outlets()->count());
        $this->assertSame($first->json('outlet.business_unit_id'), $second->json('outlet.business_unit_id'));
    }

    private function loginAs(User $user): ?string
    {
        $response = $this->browserRequest()->postJson('/api/v1/auth/login', [
            'identifier' => $user->email, 'password' => 'password',
        ])->assertOk();
        $sessionId = $response->getCookie(config('session.cookie'))?->getValue();
        $this->captureSessionCookie($response);

        return $sessionId;
    }

    private function browserRequest(): static
    {
        return $this->withCredentials()->withHeaders([
            'Origin' => 'http://localhost:3000', 'Referer' => 'http://localhost:3000/',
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
