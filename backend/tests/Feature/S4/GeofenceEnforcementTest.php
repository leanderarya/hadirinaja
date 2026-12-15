<?php

namespace Tests\Feature\S4;

use App\Data\AttendanceActor;
use App\Enums\TenantRole;
use App\Models\AttendanceEvent;
use App\Models\AttendanceIdempotencyRecord;
use App\Models\AttendanceSession;
use App\Models\KioskDevice;
use App\Models\User;
use App\Services\AttendancePolicyService;
use App\Services\AttendanceService;
use App\Services\EmployeeOutletAssignmentService;
use App\Services\EmployeePinService;
use App\Services\KioskPairingService;
use App\Services\OrganizationService;
use App\Services\TenantMembershipService;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\Support\BuildsTenantFixtures;
use Tests\TestCase;

class GeofenceEnforcementTest extends TestCase
{
    use BuildsTenantFixtures, RefreshDatabase;

    public static function locations(): array
    {
        $valid = ['status' => 'provided', 'latitude' => 0, 'longitude' => 0, 'accuracy_meters' => 10];
        $cases = [];
        foreach ([0, 100, 100.01, 101, 150.01, 1000] as $meters) {
            // Without photo, only strict verified (a <= 50 && d <= 100) is accepted.
            $cases[$meters.' meters'] = [[...$valid, 'latitude' => rad2deg($meters / 6371000)], $meters <= 100];
        }

        return [...$cases,
            'missing' => [null, false],
            'denied' => [['status' => 'permission_denied'], false],
            'unavailable' => [['status' => 'unavailable'], false],
            'above default max accuracy without photo' => [[...$valid, 'accuracy_meters' => 50.001], false],
            'above hard accuracy cap' => [[...$valid, 'accuracy_meters' => 150.001], false],
            'default accuracy boundary' => [[...$valid, 'accuracy_meters' => 50], true],
            'invalid latitude' => [[...$valid, 'latitude' => 91], false],
            'invalid longitude' => [[...$valid, 'longitude' => -181], false],
            'missing coordinate' => [['status' => 'provided', 'latitude' => 0, 'accuracy_meters' => 10], false],
            'nonnumeric' => [[...$valid, 'latitude' => 'bad'], false],
            'zero accuracy' => [[...$valid, 'accuracy_meters' => 0], false],
        ];
    }

    public function test_25_meter_boundary_and_tenant_required_photos(): void
    {
        config(['attendance_evidence.require_personal_photo' => false]);
        Storage::fake('local');
        $f = $this->fixture(25, true);
        $location = ['status' => 'provided', 'latitude' => rad2deg(25 / 6371000), 'longitude' => 0, 'accuracy_meters' => 25];
        $call = fn ($operation, $body) => $this->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/'.$operation, $body, ['Accept' => 'application/json']);
        $this->getJson('/api/v1/attendance/me')->assertOk()
            ->assertJsonPath('require_personal_photo', true)->assertJsonPath('personal_location.radius_meters', 25)
            ->assertJsonPath('personal_location.max_accuracy_meters', 50)
            ->assertJsonPath('personal_location.geofence_configured', true);
        $in = ['outlet_id' => $f['outlet']->id, 'location' => $location];
        $call('check-in', $in)->assertUnprocessable()->assertJsonPath('code', 'photo_required');
        $call('check-in', [...$in, 'location' => [...$location, 'latitude' => rad2deg(50.01 / 6371000)],
            'photo' => UploadedFile::fake()->image('outside.jpg', 640, 480)->size(20)])->assertUnprocessable()->assertJsonPath('code', 'location_outside_range');
        $call('check-in', [...$in, 'location' => [...$location, 'accuracy_meters' => 150.001],
            'photo' => UploadedFile::fake()->image('inaccurate.jpg', 640, 480)->size(20)])
            ->assertUnprocessable()
            ->assertJsonPath('code', 'location_low_accuracy')
            ->assertJsonPath('message', 'Sinyal lokasi terlalu lemah. Pindah dekat pintu atau jendela, lalu coba lagi.');
        $call('check-in', [...$in, 'photo' => UploadedFile::fake()->image('arrival.jpg', 640, 480)->size(20)])->assertCreated();
        $call('check-out', ['location' => $location])->assertUnprocessable()->assertJsonPath('code', 'photo_required');
        $this->assertDatabaseHas('attendance_sessions', ['tenant_id' => $f['tenant']->id, 'status' => 'active']);
        $call('check-out', ['location' => $location, 'photo' => UploadedFile::fake()->image('departure.jpg', 648, 480)->size(20)])->assertOk();
        $this->assertDatabaseCount('attendance_evidence', 2);
    }

    public function test_10_meter_minimum_radius_is_a_configured_geofence(): void
    {
        config(['attendance_evidence.require_personal_photo' => false]);
        Storage::fake('local');
        $f = $this->fixture(10);
        $location = ['status' => 'provided', 'latitude' => rad2deg(10 / 6371000), 'longitude' => 0, 'accuracy_meters' => 10];
        $call = fn ($operation, $body) => $this->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/'.$operation, $body, ['Accept' => 'application/json']);
        $this->getJson('/api/v1/attendance/me')->assertOk()
            ->assertJsonPath('personal_location.radius_meters', 10)
            ->assertJsonPath('personal_location.max_accuracy_meters', 50)
            ->assertJsonPath('personal_location.geofence_configured', true);
        $in = ['outlet_id' => $f['outlet']->id, 'location' => $location];
        $call('check-in', [...$in, 'location' => [...$location, 'latitude' => rad2deg(20.01 / 6371000)]])
            ->assertUnprocessable()->assertJsonPath('code', 'location_outside_range');
        $call('check-in', [...$in, 'location' => [...$location, 'accuracy_meters' => 150.001]])
            ->assertUnprocessable()->assertJsonPath('code', 'location_low_accuracy');
        $call('check-in', [...$in, 'location' => [...$location, 'latitude' => rad2deg(15 / 6371000)]])
            ->assertUnprocessable()
            ->assertJsonPath('code', 'photo_required')
            ->assertJsonPath('message', 'Foto wajib saat sinyal lokasi lemah.');
        $call('check-in', $in)->assertCreated();
    }

    #[DataProvider('locations')]
    public function test_check_in_enforces_location_before_any_attendance_write(?array $location, bool $allowed): void
    {
        $f = $this->fixture();
        $payload = ['outlet_id' => $f['outlet']->id];
        if ($location !== null) {
            $payload['location'] = $location;
        }
        $key = (string) Str::uuid();
        $response = $this->withHeader('Idempotency-Key', $key)->postJson('/api/v1/attendance/me/check-in', $payload);
        $response->assertStatus($allowed ? 201 : 422);
        $this->assertDatabaseCount('attendance_sessions', $allowed ? 1 : 0);
        $this->assertDatabaseCount('attendance_events', $allowed ? 1 : 0);
        $this->assertDatabaseCount('attendance_active_session_owners', $allowed ? 1 : 0);
        $this->assertDatabaseCount('attendance_evidence', 0);
        if (! $allowed && isset($response->json()['code'])) {
            $this->withHeader('Idempotency-Key', $key)->postJson('/api/v1/attendance/me/check-in', $payload)
                ->assertStatus(422)->assertJsonPath('code', $response->json('code'));
            $this->assertDatabaseMissing('attendance_idempotency_records', ['status' => 'pending']);
        }
    }

    #[DataProvider('locations')]
    public function test_check_out_preserves_the_open_session_when_location_is_rejected(?array $location, bool $allowed): void
    {
        $this->fixture();
        $valid = ['status' => 'provided', 'latitude' => 0, 'longitude' => 0, 'accuracy_meters' => 10];
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/attendance/me/check-in', ['outlet_id' => $this->outletId, 'location' => $valid])->assertCreated();
        $before = AttendanceSession::firstOrFail()->getRawOriginal();
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/attendance/me/check-out', $location === null ? [] : ['location' => $location])->assertStatus($allowed ? 200 : 422);
        $this->assertDatabaseCount('attendance_sessions', 1);
        $this->assertDatabaseCount('attendance_events', $allowed ? 2 : 1);
        $this->assertDatabaseCount('attendance_active_session_owners', $allowed ? 0 : 1);
        if (! $allowed) {
            $this->assertSame($before, AttendanceSession::firstOrFail()->getRawOriginal());
        }
    }

    private int $outletId;

    public function test_required_unconfigured_location_is_rejected_for_both_operations(): void
    {
        $f = $this->fixture();
        $valid = ['status' => 'provided', 'latitude' => 0, 'longitude' => 0, 'accuracy_meters' => 10];
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/attendance/me/check-in', ['outlet_id' => $f['outlet']->id, 'location' => $valid])->assertCreated();
        $overrides = $f['policy']->overrides;
        $overrides['personal_location_validation']['latitude'] = null;
        $f['policy']->update(['overrides' => $overrides]);
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/attendance/me/check-out', ['location' => $valid])->assertStatus(422)->assertJsonPath('code', 'location_geofence_unconfigured');
        $this->assertDatabaseCount('attendance_events', 1);
        $this->assertDatabaseHas('attendance_sessions', ['status' => 'active']);
        // A different employee cannot create a provisional session with the same missing configuration.
        $this->assertSame(422, app(AttendanceService::class)->checkIn(AttendanceActor::personal($f['secondMembership']), $f['second'], $f['outlet'], (string) Str::uuid(), $valid, null)['status']);
        $this->assertDatabaseCount('attendance_sessions', 1);
    }

    public function test_attendance_mode_cannot_change_while_an_outlet_session_is_active(): void
    {
        $f = $this->fixture();
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson(
            '/api/v1/attendance/me/check-in',
            [
                'outlet_id' => $f['outlet']->id,
                'location' => ['status' => 'provided', 'latitude' => 0, 'longitude' => 0, 'accuracy_meters' => 10],
            ],
        )->assertCreated();

        try {
            app(AttendancePolicyService::class)->reviseOutletVersion(
                $f['owner'],
                $f['outlet'],
                CarbonImmutable::today('Asia/Jakarta')->toDateString(),
                ['attendance_mode' => 'personal'],
                'Uji guard sesi aktif.',
            );
            $this->fail('Policy mode changed while an attendance session was active.');
        } catch (ValidationException) {
            $this->assertDatabaseHas('attendance_sessions', ['status' => 'active']);
            $this->assertSame('hybrid', $f['policy']->fresh()->overrides['attendance_mode']);
        }
    }

    public function test_personal_location_coordinates_are_exposed_only_for_authorized_outlets(): void
    {
        $f = $this->fixture();
        [, $otherTenant, $otherOwner] = $this->tenantWithOwner('Foreign tenant');
        [, $other] = $this->unitWithOutlet($otherOwner);
        $this->getJson('/api/v1/attendance/me')->assertOk()->assertJsonPath('personal_location.latitude', 0)->assertJsonPath('personal_location.longitude', 0);
        $this->getJson('/api/v1/attendance/me?outlet_id='.$other->id)->assertForbidden();
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/attendance/me/check-in', ['outlet_id' => $other->id, 'location' => ['status' => 'provided', 'latitude' => 0, 'longitude' => 0, 'accuracy_meters' => 10]])->assertForbidden();
        $this->assertDatabaseCount('attendance_sessions', 0);
    }

    public function test_service_boundary_rejects_invalid_numeric_values_without_coercion(): void
    {
        $f = $this->fixture();
        try {
            app(AttendanceService::class)->checkIn(AttendanceActor::personal($f['membership']), $f['employee'], $f['outlet'], (string) Str::uuid(), ['status' => 'provided', 'latitude' => 'bad', 'longitude' => 0, 'accuracy_meters' => 10], null);
            $this->fail('Invalid coordinates were coerced to zero.');
        } catch (ValidationException) {
            $this->assertDatabaseCount('attendance_sessions', 0);
            $this->assertDatabaseCount('attendance_events', 0);
        }
    }

    private function fixture(int $radius = 100, bool $requirePhoto = false): array
    {
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner('Geofence tenant');
        [, $outlet] = $this->unitWithOutlet($owner);
        $organization = app(OrganizationService::class);
        $employee = $organization->registerEmployee($owner, 'Geofence employee');
        $second = $organization->registerEmployee($owner, 'Second employee');
        foreach ([$employee, $second] as $person) {
            app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($owner, $person, $outlet, now()->subDay());
        }
        [$user, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);
        [, $secondMembership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $secondMembership, $second);
        $date = CarbonImmutable::today('Asia/Jakarta')->toDateString();
        if ($requirePhoto) {
            $policies = app(AttendancePolicyService::class);
            $configuration = $policies->effective($tenant->id, null, $date)['configuration'];
            $policies->reviseTenantVersion($owner, $date, [...$configuration, 'require_personal_photo' => true], 'Tenant photo test');
        }
        $policy = app(AttendancePolicyService::class)->createOutletVersion($owner, $outlet, $date, ['attendance_mode' => 'hybrid', 'personal_location_validation' => ['required' => true, 'latitude' => 0, 'longitude' => 0, 'radius_meters' => $radius]], 'Geofence test');
        $this->outletId = $outlet->id;
        $this->withCredentials()->withHeaders(['Origin' => 'http://localhost:3000', 'Referer' => 'http://localhost:3000/']);
        $response = $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'password'])->assertOk();
        $cookie = $response->getCookie(config('session.cookie'));
        $this->withCookie(config('session.cookie'), $cookie->getValue());

        return compact('owner', 'tenant', 'outlet', 'employee', 'second', 'membership', 'secondMembership', 'policy');
    }

    public function test_verdict_table_boundaries_and_karangawen_field_cases(): void
    {
        config(['attendance_evidence.require_personal_photo' => false]);
        Storage::fake('local');
        $f = $this->fixture(25);
        $loc = static fn (float $distanceMeters, float $accuracyMeters): array => [
            'status' => 'provided',
            'latitude' => rad2deg($distanceMeters / 6371000),
            'longitude' => 0,
            'accuracy_meters' => $accuracyMeters,
        ];
        $checkIn = fn (array $location, ?UploadedFile $photo = null) => $this->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-in', array_filter([
                'outlet_id' => $f['outlet']->id,
                'location' => $location,
                'photo' => $photo,
            ], static fn ($value) => $value !== null), ['Accept' => 'application/json']);

        // Row 1: a > 150 -> rejected low_accuracy, boundary a = 151 rejected.
        $checkIn($loc(0, 151), UploadedFile::fake()->image('cap-over.jpg', 640, 480)->size(20))
            ->assertUnprocessable()
            ->assertJsonPath('code', 'location_low_accuracy')
            ->assertJsonPath('message', 'Sinyal lokasi terlalu lemah. Pindah dekat pintu atau jendela, lalu coba lagi.');

        // Row 4: outside_range when a <= A (field case r=25, d=80, a=39) and d = r + min(a, A) + 0.01.
        $checkIn($loc(80, 39), UploadedFile::fake()->image('field-outside.jpg', 640, 480)->size(20))
            ->assertUnprocessable()->assertJsonPath('code', 'location_outside_range');
        $checkIn($loc(64.01, 39), UploadedFile::fake()->image('slack-over.jpg', 640, 480)->size(20))
            ->assertUnprocessable()->assertJsonPath('code', 'location_outside_range');

        // Row 4: low_accuracy when a > A and d > r + A (d = 75.01, a = 70, A = 50).
        $checkIn($loc(75.01, 70), UploadedFile::fake()->image('weak-far.jpg', 640, 480)->size(20))
            ->assertUnprocessable()->assertJsonPath('code', 'location_low_accuracy');

        // Row 3 without photo -> rejected 422 photo_required.
        $checkIn($loc(28, 39))
            ->assertUnprocessable()
            ->assertJsonPath('code', 'photo_required')
            ->assertJsonPath('message', 'Foto wajib saat sinyal lokasi lemah.');

        // Field case r=25, d=28, a=39 -> verified_low_accuracy (valid + location_low_accuracy indicator).
        $checkIn($loc(28, 39), UploadedFile::fake()->image('field-ok.jpg', 640, 480)->size(20))
            ->assertCreated();
        $event = AttendanceEvent::query()->latest('id')->firstOrFail();
        $session = AttendanceSession::query()->latest('id')->firstOrFail();
        $this->assertSame('verified_low_accuracy', $event->location_verdict);
        $this->assertContains('location_low_accuracy', $session->review_indicators ?? []);

        // Personal check-out with verified_low_accuracy at boundary d = r + min(a, A) = 64 (a = 39).
        $this->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-out', ['location' => $loc(64, 39)], ['Accept' => 'application/json'])
            ->assertUnprocessable()
            ->assertJsonPath('code', 'photo_required')
            ->assertJsonPath('message', 'Foto wajib saat sinyal lokasi lemah.');
        $this->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-out', [
                'location' => $loc(64, 39),
                'photo' => UploadedFile::fake()->image('checkout-weak.jpg', 648, 480)->size(20),
            ], ['Accept' => 'application/json'])
            ->assertOk();
        $checkoutEvent = AttendanceEvent::query()->where('event_type', 'check_out')->latest('id')->firstOrFail();
        $this->assertSame('verified_low_accuracy', $checkoutEvent->location_verdict);

        // Second employee tests boundary a = 150 (Row 3) and exact d = r + min(70, 50) = 75.
        $second = AttendanceActor::personal($f['secondMembership']);
        $a150 = app(AttendanceService::class)->checkIn(
            $second, $f['second'], $f['outlet'], (string) Str::uuid(), $loc(0, 150),
            UploadedFile::fake()->image('cap-150.jpg', 640, 480)->size(20),
        );
        $this->assertSame(201, $a150['status']);
        $this->assertSame('verified_low_accuracy', AttendanceEvent::query()->where('employee_id', $f['second']->id)->latest('id')->value('location_verdict'));

        $out75 = app(AttendanceService::class)->checkOut(
            $second, $f['second'], (string) Str::uuid(), $loc(75, 70),
            UploadedFile::fake()->image('out-75.jpg', 648, 480)->size(20),
        );
        $this->assertSame(200, $out75['status']);

        // Row 2: exact boundary a = A = 50, d = r = 25 -> verified without photo or low-accuracy indicator.
        $verified = app(AttendanceService::class)->checkIn(
            AttendanceActor::personal($f['membership']), $f['employee'], $f['outlet'], (string) Str::uuid(), $loc(25, 50), null,
        );
        $this->assertSame(201, $verified['status']);
        $verifiedEvent = AttendanceEvent::query()->where('employee_id', $f['employee']->id)->latest('id')->firstOrFail();
        $this->assertSame('verified', $verifiedEvent->location_verdict);
        $this->assertNotContains('location_low_accuracy', $verifiedEvent->session->review_indicators ?? []);
    }

    public function test_max_accuracy_meters_policy_validation_and_custom_setting(): void
    {
        config(['attendance_evidence.require_personal_photo' => false]);
        Storage::fake('local');
        [$ownerUser, , $owner] = $this->tenantWithOwner('Max accuracy tenant');
        [, $outlet] = $this->unitWithOutlet($owner);
        $employee = app(OrganizationService::class)->registerEmployee($owner, 'Accuracy employee');
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($owner, $employee, $outlet, now()->subDay());
        [$empUser, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);
        $date = CarbonImmutable::today('Asia/Jakarta')->toDateString();

        $this->loginCookieFor($ownerUser);
        $this->postJson('/api/v1/management/scheduling/outlets/'.$outlet->id.'/policy', [
            'effective_from' => $date,
            'reason' => 'Uji batas bawah akurasi.',
            'overrides' => ['personal_location_validation' => ['max_accuracy_meters' => 9]],
        ])->assertUnprocessable()->assertJsonValidationErrors('overrides.personal_location_validation.max_accuracy_meters');

        $this->postJson('/api/v1/management/scheduling/outlets/'.$outlet->id.'/policy', [
            'effective_from' => $date,
            'reason' => 'Uji batas atas akurasi.',
            'overrides' => ['personal_location_validation' => ['max_accuracy_meters' => 151]],
        ])->assertUnprocessable()->assertJsonValidationErrors('overrides.personal_location_validation.max_accuracy_meters');

        $this->postJson('/api/v1/management/scheduling/outlets/'.$outlet->id.'/policy', [
            'effective_from' => $date,
            'reason' => 'Set batas akurasi 30 meter.',
            'overrides' => [
                'attendance_mode' => 'personal',
                'personal_location_validation' => [
                    'required' => true, 'latitude' => 0, 'longitude' => 0, 'radius_meters' => 25, 'max_accuracy_meters' => 30,
                ],
            ],
        ])->assertCreated();

        $this->loginCookieFor($empUser);
        $this->getJson('/api/v1/attendance/me')
            ->assertOk()
            ->assertJsonPath('personal_location.max_accuracy_meters', 30);

        // With A=30, a=35 at d=0 -> verified_low_accuracy (requires photo); a=30 at d=0 -> verified (no photo needed).
        $this->withHeader('Idempotency-Key', (string) Str::uuid())
            ->postJson('/api/v1/attendance/me/check-in', [
                'outlet_id' => $outlet->id,
                'location' => ['status' => 'provided', 'latitude' => 0, 'longitude' => 0, 'accuracy_meters' => 35],
            ])->assertUnprocessable()->assertJsonPath('code', 'photo_required');

        $this->withHeader('Idempotency-Key', (string) Str::uuid())
            ->postJson('/api/v1/attendance/me/check-in', [
                'outlet_id' => $outlet->id,
                'location' => ['status' => 'provided', 'latitude' => 0, 'longitude' => 0, 'accuracy_meters' => 30],
            ])->assertCreated();
        $this->assertSame('verified', AttendanceEvent::query()->latest('id')->value('location_verdict'));
    }

    public function test_kiosk_checkout_location_rules_remain_unchanged(): void
    {
        config(['attendance_evidence.require_personal_photo' => false, 'features.kiosk_enabled' => true]);
        Storage::fake('local');
        $f = $this->fixture(25);
        $pairing = app(KioskPairingService::class)->issuePairingCode($f['owner'], $f['outlet'], 'Kiosk pintu');
        $this->withHeaders(['Origin' => 'http://localhost:3000', 'Referer' => 'http://localhost:3000/'])
            ->postJson('/api/v1/kiosk/pair', ['code' => $pairing['code']])->assertOk();
        $device = KioskDevice::query()->forTenant((int) $f['tenant']->id)
            ->where('outlet_id', $f['outlet']->id)->firstOrFail();
        $pinCode = app(EmployeePinService::class)->issueEnrollmentCode($f['owner'], $f['employee'], $f['outlet']);
        app(EmployeePinService::class)->redeemEnrollmentCode($device, $pinCode['code'], '123456');
        $kioskActor = AttendanceActor::kiosk($device);

        $checkIn = app(AttendanceService::class)->checkIn(
            $kioskActor, $f['employee'], $f['outlet'], (string) Str::uuid(), null,
            UploadedFile::fake()->image('kiosk-in.jpg', 640, 480)->size(20),
        );
        $this->assertSame(201, $checkIn['status']);

        $next = app(AttendanceService::class)->kioskNextOperation($device, (int) $f['employee']->id);
        $this->assertSame(25.0, (float) $next['checkout_location']['max_accuracy_meters']);

        // Kiosk checkout still rejects accuracy > radius (39 > 25) instead of allowing verified_low_accuracy.
        $rejected = app(AttendanceService::class)->checkOut(
            $kioskActor, $f['employee'], (string) Str::uuid(),
            ['status' => 'provided', 'latitude' => 0, 'longitude' => 0, 'accuracy_meters' => 39],
            UploadedFile::fake()->image('kiosk-out.jpg', 648, 480)->size(20),
            null,
            $checkIn['body']['session']['id'],
        );
        $this->assertSame(422, $rejected['status']);
        $this->assertSame('location_low_accuracy', $rejected['body']['code']);
    }

    public function test_contract_v3_personal_checkout_allows_verified_low_accuracy_and_rejects_outside_range(): void
    {
        config(['attendance_evidence.require_personal_photo' => false]);
        Storage::fake('local');
        $f = $this->fixture(25);
        $loc = static fn (float $distanceMeters, float $accuracyMeters): array => [
            'status' => 'provided',
            'latitude' => rad2deg($distanceMeters / 6371000),
            'longitude' => 0,
            'accuracy_meters' => $accuracyMeters,
        ];

        $checkIn = $this->withHeader('Idempotency-Key', (string) Str::uuid())
            ->postJson('/api/v1/attendance/me/check-in', [
                'outlet_id' => $f['outlet']->id,
                'location' => $loc(0, 10),
            ])->assertCreated();
        $sessionId = $checkIn->json('session.id');

        // Contract v3 outside_range is rejected before persisting any check-out event.
        $this->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-out', [
                'checkout_outlet_id' => $f['outlet']->id,
                'checkout_session_id' => $sessionId,
                'location' => $loc(80, 39),
                'photo' => UploadedFile::fake()->image('v3-outside.jpg', 640, 480)->size(20),
            ], ['Accept' => 'application/json'])
            ->assertUnprocessable()
            ->assertJsonPath('code', 'location_outside_range');
        $this->assertDatabaseHas('attendance_sessions', ['id' => $sessionId, 'status' => 'active']);

        // Contract v3 verified_low_accuracy (Karangawen r=25, d=28, a=39) requires photo.
        $this->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-out', [
                'checkout_outlet_id' => $f['outlet']->id,
                'checkout_session_id' => $sessionId,
                'location' => $loc(28, 39),
            ], ['Accept' => 'application/json'])
            ->assertUnprocessable()
            ->assertJsonPath('code', 'photo_required');

        // Contract v3 verified_low_accuracy succeeds with photo and stores verdict + indicator.
        $this->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-out', [
                'checkout_outlet_id' => $f['outlet']->id,
                'checkout_session_id' => $sessionId,
                'location' => $loc(28, 39),
                'photo' => UploadedFile::fake()->image('v3-weak.jpg', 640, 480)->size(20),
            ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('operation.contract_version', AttendanceIdempotencyRecord::VERIFIED_PERSONAL_CHECKOUT_CONTRACT)
            ->assertJsonPath('operation.checkout_outlet_id', $f['outlet']->id)
            ->assertJsonPath('session.status', 'closed');

        $weakEvent = AttendanceEvent::query()
            ->where('attendance_session_id', $sessionId)
            ->where('event_type', 'check_out')
            ->firstOrFail();
        $this->assertSame('verified_low_accuracy', $weakEvent->location_verdict);
        $this->assertSame('verified', $weakEvent->checkout_context['verification'] ?? null);
        $this->assertSame('verified_low_accuracy', $weakEvent->checkout_context['location']['verdict'] ?? null);
        $this->assertContains('location_low_accuracy', $weakEvent->session->review_indicators ?? []);

        // Second employee: contract v3 verified personal check-out still succeeds without low-accuracy indicator.
        $secondCheckIn = app(AttendanceService::class)->checkIn(
            AttendanceActor::personal($f['secondMembership']), $f['second'], $f['outlet'], (string) Str::uuid(), $loc(0, 10), null,
        );
        $this->assertSame(201, $secondCheckIn['status']);
        $secondCheckout = app(AttendanceService::class)->checkOut(
            AttendanceActor::personal($f['secondMembership']), $f['second'], (string) Str::uuid(), $loc(25, 50), null,
            $f['outlet'], $secondCheckIn['body']['session']['id'],
        );
        $this->assertSame(200, $secondCheckout['status']);
        $this->assertSame(AttendanceIdempotencyRecord::VERIFIED_PERSONAL_CHECKOUT_CONTRACT, $secondCheckout['body']['operation']['contract_version']);
        $verifiedEvent = AttendanceEvent::query()
            ->where('attendance_session_id', $secondCheckIn['body']['session']['id'])
            ->where('event_type', 'check_out')
            ->firstOrFail();
        $this->assertSame('verified', $verifiedEvent->location_verdict);
        $this->assertNotContains('location_low_accuracy', $verifiedEvent->session->review_indicators ?? []);

        // Rollback of the trigger migration refuses to orphan recorded contract v3 low-accuracy events.
        $lowAccuracyMigration = require base_path('database/migrations/2026_12_15_000001_allow_low_accuracy_personal_checkout.php');
        try {
            $lowAccuracyMigration->down();
            $this->fail('Expected rollback to refuse when contract v3 verified_low_accuracy events exist.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('contract_version 3', $exception->getMessage());
        }

        // Trigger remains strict against disallowed verdicts (e.g. outside_range) on contract v3.
        try {
            DB::table('attendance_events')->insert([
                'tenant_id' => $f['tenant']->id,
                'employee_id' => $f['employee']->id,
                'attendance_session_id' => $sessionId,
                'idempotency_record_id' => $weakEvent->idempotency_record_id,
                'outlet_id' => $f['outlet']->id,
                'tenant_membership_id' => $f['membership']->id,
                'event_type' => 'check_out',
                'origin' => 'personal',
                'recorded_at' => now('UTC')->format('Y-m-d H:i:s'),
                'location_capture_status' => 'provided',
                'location_verdict' => 'outside_range',
                'location_latitude' => 0,
                'location_longitude' => 0,
                'location_accuracy_meters' => 10,
                'context_snapshot' => '{}',
                'checkout_outlet_id' => $f['outlet']->id,
                'checkout_context' => json_encode(['verification' => 'verified']),
                'created_at' => now('UTC')->format('Y-m-d H:i:s'),
            ]);
            $this->fail('Expected trigger to reject outside_range under contract_version 3.');
        } catch (QueryException $exception) {
            $this->assertStringContainsString('Attendance event must match the verified personal checkout contract', $exception->getMessage());
        }
    }

    private function loginCookieFor(User $user): void
    {
        Auth::forgetGuards();
        $this->withCredentials()->withHeaders(['Origin' => 'http://localhost:3000', 'Referer' => 'http://localhost:3000/']);
        $this->withCookie(config('session.cookie'), '');
        $response = $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'password'])->assertOk();
        $cookie = $response->getCookie(config('session.cookie'));
        $this->withCookie(config('session.cookie'), $cookie->getValue());
        Auth::forgetGuards();
    }
}
