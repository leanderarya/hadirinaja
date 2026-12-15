<?php

namespace Tests\Feature\S4;

use App\Data\AttendanceActor;
use App\Enums\TenantRole;
use App\Models\AttendanceEvent;
use App\Models\AttendanceIdempotencyRecord;
use App\Models\AttendanceSession;
use App\Models\Employee;
use App\Models\EmployeeOutletAssignment;
use App\Models\Outlet;
use App\Models\Tenant;
use App\Models\TenantMembership;
use App\Models\User;
use App\Services\AttendancePolicyService;
use App\Services\AttendanceService;
use App\Services\EmployeeOutletAssignmentService;
use App\Services\EmployeePinService;
use App\Services\EmployeeScheduleService;
use App\Services\KioskPairingService;
use App\Services\OrganizationService;
use App\Services\ShiftTemplateService;
use App\Services\TenantMembershipService;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
use Tests\Support\BuildsTenantFixtures;
use Tests\TestCase;

class CrossOutletCheckInTest extends TestCase
{
    use BuildsTenantFixtures, RefreshDatabase;

    private const HOME_LAT = -6.2;

    private const HOME_LNG = 106.816666;

    private const TARGET_LAT = -6.917464;

    private const TARGET_LNG = 107.619123;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_current_endpoint_lists_only_eligible_cross_outlet_targets_without_sensitive_data(): void
    {
        Carbon::setTestNow(CarbonImmutable::parse('2026-12-15 01:00:00', 'UTC'));
        $f = $this->fixture();
        $date = '2026-12-15';

        [, $kioskOutlet] = $this->unitWithOutlet($f['owner'], 'Unit Kiosk', 'Outlet Kiosk');
        app(AttendancePolicyService::class)->createOutletVersion($f['owner'], $kioskOutlet, $date, [
            'attendance_mode' => 'kiosk',
            'personal_location_validation' => [
                'required' => true, 'latitude' => self::TARGET_LAT, 'longitude' => self::TARGET_LNG, 'radius_meters' => 25,
            ],
        ], 'Kiosk only target');

        [, $archivedOutlet] = $this->unitWithOutlet($f['owner'], 'Unit Arsip', 'Outlet Arsip');
        app(AttendancePolicyService::class)->createOutletVersion($f['owner'], $archivedOutlet, $date, [
            'attendance_mode' => 'personal',
            'personal_location_validation' => [
                'required' => true, 'latitude' => self::TARGET_LAT, 'longitude' => self::TARGET_LNG, 'radius_meters' => 25,
            ],
        ], 'Archived target');
        $archivedOutlet->forceFill(['archived_at' => now('UTC')])->save();

        [, $unconfiguredOutlet] = $this->unitWithOutlet($f['owner'], 'Unit Tanpa Titik', 'Outlet Tanpa Titik');
        app(AttendancePolicyService::class)->createOutletVersion($f['owner'], $unconfiguredOutlet, $date, [
            'attendance_mode' => 'personal',
            'personal_location_validation' => ['required' => false],
        ], 'No geofence target');

        [, , $foreignOwner] = $this->tenantWithOwner('Foreign tenant');
        [, $foreignOutlet] = $this->unitWithOutlet($foreignOwner, 'Unit Asing', 'Outlet Asing');
        app(AttendancePolicyService::class)->createOutletVersion($foreignOwner, $foreignOutlet, $date, [
            'attendance_mode' => 'personal',
            'personal_location_validation' => [
                'required' => true, 'latitude' => self::TARGET_LAT, 'longitude' => self::TARGET_LNG, 'radius_meters' => 25,
            ],
        ], 'Foreign target');

        $this->loginAs($f['employeeUser']);
        $current = $this->browserRequest()->getJson('/api/v1/attendance/me')->assertOk();

        $targets = $current->json('cross_outlet_targets');
        $this->assertSame([
            ['id' => (int) $f['targetOutlet']->getKey(), 'name' => 'Outlet Bantu'],
        ], $targets);

        $serializedTargets = json_encode($targets, JSON_THROW_ON_ERROR);
        $this->assertStringNotContainsString('latitude', $serializedTargets);
        $this->assertStringNotContainsString('longitude', $serializedTargets);
        $this->assertStringNotContainsString('address', $serializedTargets);

        $this->browserRequest()->getJson('/api/v1/attendance/me?outlet_id='.$f['targetOutlet']->getKey())
            ->assertForbidden();

        $preview = $this->browserRequest()
            ->getJson('/api/v1/attendance/me?cross_outlet_id='.$f['targetOutlet']->getKey())
            ->assertOk();
        $preview->assertJsonPath('cross_outlet_target.id', $f['targetOutlet']->getKey())
            ->assertJsonPath('cross_outlet_target.mode_allowed', true)
            ->assertJsonPath('cross_outlet_target.require_personal_photo', true)
            ->assertJsonPath('cross_outlet_target.personal_location.geofence_configured', true)
            ->assertJsonPath('cross_outlet_target.personal_location.radius_meters', 25);

        $this->browserRequest()->getJson('/api/v1/attendance/me?cross_outlet_id='.$f['homeOutlet']->getKey())->assertForbidden();
        $this->browserRequest()->getJson('/api/v1/attendance/me?cross_outlet_id='.$kioskOutlet->getKey())->assertForbidden();
        $this->browserRequest()->getJson('/api/v1/attendance/me?cross_outlet_id='.$archivedOutlet->getKey())->assertForbidden();
        $this->browserRequest()->getJson('/api/v1/attendance/me?cross_outlet_id='.$unconfiguredOutlet->getKey())->assertForbidden();
        $this->browserRequest()->getJson('/api/v1/attendance/me?cross_outlet_id='.$foreignOutlet->getKey())->assertForbidden();
    }

    public function test_cross_outlet_checkin_succeeds_preserves_home_schedule_and_checks_out_via_contract_v3(): void
    {
        config(['attendance_evidence.require_personal_photo' => false]);
        Storage::fake('local');
        Carbon::setTestNow(CarbonImmutable::parse('2026-12-15 01:15:00', 'UTC'));
        $f = $this->fixture();
        $date = '2026-12-15';

        $shift = app(ShiftTemplateService::class)->create(
            $f['owner'], 'Shift Pagi Asal', '08:00:00', '17:00:00', false, $date, 'Jadwal outlet asal',
        )->versions->firstOrFail();
        $weekday = CarbonImmutable::parse($date, 'Asia/Jakarta')->isoWeekday();
        app(EmployeeScheduleService::class)->createWeeklyRule(
            $f['owner'], (int) $f['employee']->getKey(), (int) $f['homeOutlet']->getKey(),
            $weekday, (int) $shift->getKey(), $date, null, 'Jadwal kerja reguler',
        );

        $this->loginAs($f['employeeUser']);
        $checkInResponse = $this->browserRequest()
            ->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-in', [
                'outlet_id' => $f['targetOutlet']->getKey(),
                'cross_outlet_reason' => 'bantu_outlet',
                'location' => $this->targetLocation(0, 10),
                'photo' => UploadedFile::fake()->image('cross-in.jpg', 640, 480)->size(20),
            ], ['Accept' => 'application/json'])
            ->assertCreated();

        $sessionId = (int) $checkInResponse->json('session.id');
        $checkInResponse->assertJsonPath('session.outlet.id', $f['targetOutlet']->getKey())
            ->assertJsonPath('session.home_outlet.id', $f['homeOutlet']->getKey())
            ->assertJsonPath('session.home_outlet.name', 'Outlet Asal')
            ->assertJsonPath('session.cross_outlet_reason', 'bantu_outlet')
            ->assertJsonPath('session.cross_outlet_note', null);

        $session = AttendanceSession::query()->findOrFail($sessionId);
        $this->assertSame((int) $f['targetOutlet']->getKey(), (int) $session->outlet_id);
        $this->assertSame((int) $f['homeOutlet']->getKey(), (int) $session->home_outlet_id);
        $this->assertSame('bantu_outlet', $session->cross_outlet_reason);
        $this->assertNull($session->cross_outlet_note);
        $this->assertContains('cross_outlet_checkin', $session->review_indicators ?? []);
        $this->assertSame('scheduled', $session->schedule_snapshot['status'] ?? null);
        $this->assertSame((int) $f['homeOutlet']->getKey(), (int) ($session->schedule_snapshot['outlet']['id'] ?? 0));
        $this->assertSame((int) $shift->getKey(), (int) ($session->schedule_snapshot['shift']['version_id'] ?? 0));
        $this->assertSame((int) $f['homeOutlet']->getKey(), (int) ($session->assignment_snapshot['outlet_id'] ?? 0));

        // Active assignment at home outlet remains untouched.
        $activeAssignment = EmployeeOutletAssignment::query()
            ->where('tenant_id', $f['tenant']->getKey())
            ->where('employee_id', $f['employee']->getKey())
            ->sole();
        $this->assertSame((int) $f['homeOutlet']->getKey(), (int) $activeAssignment->outlet_id);

        $checkInEvent = AttendanceEvent::query()
            ->where('attendance_session_id', $sessionId)
            ->where('event_type', 'check_in')
            ->firstOrFail();
        $this->assertSame((int) $f['targetOutlet']->getKey(), (int) $checkInEvent->outlet_id);
        $this->assertSame('verified', $checkInEvent->location_verdict);

        // /attendance/me exposes the active cross-outlet session and defaults checkout destination to the target outlet.
        $currentActive = $this->browserRequest()->getJson('/api/v1/attendance/me')->assertOk();
        $currentActive->assertJsonPath('active_session.id', $sessionId)
            ->assertJsonPath('active_session.outlet.id', $f['targetOutlet']->getKey())
            ->assertJsonPath('active_session.home_outlet.id', $f['homeOutlet']->getKey())
            ->assertJsonPath('active_session.cross_outlet_reason', 'bantu_outlet')
            ->assertJsonPath('checkout_destination.id', $f['targetOutlet']->getKey())
            ->assertJsonPath('allowed_next_operation', 'check_out')
            ->assertJsonPath('cross_outlet_targets', []);

        $this->browserRequest()
            ->getJson('/api/v1/attendance/me?checkout_outlet_id='.$f['targetOutlet']->getKey())
            ->assertOk()
            ->assertJsonPath('checkout_destination.id', $f['targetOutlet']->getKey());
        $this->browserRequest()
            ->getJson('/api/v1/attendance/me?checkout_outlet_id='.$f['homeOutlet']->getKey())
            ->assertForbidden();

        // Attempting checkout at home outlet is rejected without closing the session.
        Carbon::setTestNow(CarbonImmutable::parse('2026-12-15 10:00:00', 'UTC'));
        $this->browserRequest()
            ->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-out', [
                'checkout_outlet_id' => $f['homeOutlet']->getKey(),
                'checkout_session_id' => $sessionId,
                'location' => $this->homeLocation(),
                'photo' => UploadedFile::fake()->image('wrong-checkout.jpg', 648, 480)->size(20),
            ], ['Accept' => 'application/json'])
            ->assertConflict()
            ->assertJsonPath('code', 'session_at_origin_outlet');

        // Contract v3 checkout at target outlet succeeds.
        $checkOutResponse = $this->browserRequest()
            ->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-out', [
                'checkout_outlet_id' => $f['targetOutlet']->getKey(),
                'checkout_session_id' => $sessionId,
                'location' => $this->targetLocation(0, 10),
                'photo' => UploadedFile::fake()->image('cross-out.jpg', 648, 480)->size(20),
            ], ['Accept' => 'application/json'])
            ->assertOk();

        $checkOutResponse
            ->assertJsonPath('operation.contract_version', AttendanceIdempotencyRecord::VERIFIED_PERSONAL_CHECKOUT_CONTRACT)
            ->assertJsonPath('operation.checkout_outlet_id', $f['targetOutlet']->getKey())
            ->assertJsonPath('session.status', 'closed');

        // Reporting / Rekap & management index record the session under the target outlet and expose the indicator.
        $this->loginAs($f['ownerUser']);
        $this->browserRequest()
            ->getJson('/api/v1/management/attendance?outlet_id='.$f['targetOutlet']->getKey().'&from='.$date.'&to='.$date)
            ->assertOk()
            ->assertJsonPath('sessions.0.id', $sessionId)
            ->assertJsonPath('sessions.0.home_outlet.id', $f['homeOutlet']->getKey())
            ->assertJsonPath('sessions.0.cross_outlet_reason', 'bantu_outlet');

        $report = $this->browserRequest()
            ->getJson('/api/v1/management/reports/attendance?from='.$date.'&to='.$date)
            ->assertOk();
        $reportRow = collect($report->json('data'))->firstWhere('employee.id', (int) $f['employee']->getKey());
        $this->assertNotNull($reportRow);
        $this->assertSame((int) $f['targetOutlet']->getKey(), $reportRow['sessions'][0]['effective']['outlet_id']);
        $this->assertContains('cross_outlet_checkin', $reportRow['sessions'][0]['review_indicators']);
    }

    public function test_cross_outlet_checkin_supports_dipindah_sementara_and_lainnya_with_note(): void
    {
        config(['attendance_evidence.require_personal_photo' => false]);
        Storage::fake('local');
        Carbon::setTestNow(CarbonImmutable::parse('2026-12-15 01:00:00', 'UTC'));
        $f = $this->fixture();

        $this->loginAs($f['employeeUser']);
        $firstIn = $this->browserRequest()
            ->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-in', [
                'outlet_id' => $f['targetOutlet']->getKey(),
                'cross_outlet_reason' => 'dipindah_sementara',
                'location' => $this->targetLocation(0, 10),
                'photo' => UploadedFile::fake()->image('move-in.jpg', 640, 480)->size(20),
            ], ['Accept' => 'application/json'])
            ->assertCreated();
        $this->assertSame('dipindah_sementara', $firstIn->json('session.cross_outlet_reason'));

        Carbon::setTestNow(CarbonImmutable::parse('2026-12-15 04:00:00', 'UTC'));
        $this->browserRequest()
            ->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-out', [
                'checkout_outlet_id' => $f['targetOutlet']->getKey(),
                'checkout_session_id' => $firstIn->json('session.id'),
                'location' => $this->targetLocation(0, 10),
                'photo' => UploadedFile::fake()->image('move-out.jpg', 648, 480)->size(20),
            ], ['Accept' => 'application/json'])
            ->assertOk();

        Carbon::setTestNow(CarbonImmutable::parse('2026-12-15 05:00:00', 'UTC'));
        $note = 'Menggantikan shift barista yang sakit';
        $secondIn = $this->browserRequest()
            ->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-in', [
                'outlet_id' => $f['targetOutlet']->getKey(),
                'cross_outlet_reason' => 'lainnya',
                'cross_outlet_note' => $note,
                'location' => $this->targetLocation(0, 10),
                'photo' => UploadedFile::fake()->image('other-in.jpg', 656, 480)->size(20),
            ], ['Accept' => 'application/json'])
            ->assertCreated();

        $this->assertSame('lainnya', $secondIn->json('session.cross_outlet_reason'));
        $this->assertSame($note, $secondIn->json('session.cross_outlet_note'));
        $this->assertDatabaseHas('attendance_sessions', [
            'id' => $secondIn->json('session.id'),
            'cross_outlet_reason' => 'lainnya',
            'cross_outlet_note' => $note,
        ]);
    }

    public function test_cross_outlet_checkin_rejections_and_strict_geofence(): void
    {
        config(['attendance_evidence.require_personal_photo' => false]);
        Storage::fake('local');
        Carbon::setTestNow(CarbonImmutable::parse('2026-12-15 01:00:00', 'UTC'));
        $f = $this->fixture();
        $date = '2026-12-15';

        [, $kioskOutlet] = $this->unitWithOutlet($f['owner'], 'Unit Kiosk', 'Outlet Kiosk');
        app(AttendancePolicyService::class)->createOutletVersion($f['owner'], $kioskOutlet, $date, [
            'attendance_mode' => 'kiosk',
            'personal_location_validation' => [
                'required' => true, 'latitude' => self::TARGET_LAT, 'longitude' => self::TARGET_LNG, 'radius_meters' => 25,
            ],
        ], 'Kiosk target');

        [, $archivedOutlet] = $this->unitWithOutlet($f['owner'], 'Unit Arsip', 'Outlet Arsip');
        app(AttendancePolicyService::class)->createOutletVersion($f['owner'], $archivedOutlet, $date, [
            'attendance_mode' => 'personal',
            'personal_location_validation' => [
                'required' => true, 'latitude' => self::TARGET_LAT, 'longitude' => self::TARGET_LNG, 'radius_meters' => 25,
            ],
        ], 'Archived target');
        $archivedOutlet->forceFill(['archived_at' => now('UTC')])->save();

        [, $unconfiguredOutlet] = $this->unitWithOutlet($f['owner'], 'Unit Unconf', 'Outlet Unconf');
        app(AttendancePolicyService::class)->createOutletVersion($f['owner'], $unconfiguredOutlet, $date, [
            'attendance_mode' => 'personal',
            'personal_location_validation' => ['required' => false],
        ], 'Unconfigured target');

        [, , $foreignOwner] = $this->tenantWithOwner('Foreign tenant');
        [, $foreignOutlet] = $this->unitWithOutlet($foreignOwner);

        $this->loginAs($f['employeeUser']);
        $postCheckIn = fn (array $payload) => $this->browserRequest()
            ->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-in', $payload, ['Accept' => 'application/json']);

        $photo = fn (string $name = 'evidence.jpg') => UploadedFile::fake()->image($name, 640, 480)->size(20);

        // 1. Missing reason for non-home outlet -> 403 outlet_assignment_required.
        $postCheckIn([
            'outlet_id' => $f['targetOutlet']->getKey(),
            'location' => $this->targetLocation(0, 10),
            'photo' => $photo(),
        ])->assertForbidden()->assertJsonPath('code', 'outlet_assignment_required');

        // 2. Reason lainnya without note or with blank whitespace -> 422 validation error.
        $postCheckIn([
            'outlet_id' => $f['targetOutlet']->getKey(),
            'cross_outlet_reason' => 'lainnya',
            'location' => $this->targetLocation(0, 10),
            'photo' => $photo(),
        ])->assertUnprocessable()->assertJsonValidationErrors('cross_outlet_note');

        $postCheckIn([
            'outlet_id' => $f['targetOutlet']->getKey(),
            'cross_outlet_reason' => 'lainnya',
            'cross_outlet_note' => '   ',
            'location' => $this->targetLocation(0, 10),
            'photo' => $photo(),
        ])->assertUnprocessable()->assertJsonValidationErrors('cross_outlet_note');

        // 3. Note longer than 200 chars -> 422.
        $postCheckIn([
            'outlet_id' => $f['targetOutlet']->getKey(),
            'cross_outlet_reason' => 'lainnya',
            'cross_outlet_note' => str_repeat('a', 201),
            'location' => $this->targetLocation(0, 10),
            'photo' => $photo(),
        ])->assertUnprocessable()->assertJsonValidationErrors('cross_outlet_note');

        // 4. verified_low_accuracy (r=25, d=28, a=39 and d=0, a=70) -> rejected 422 location_low_accuracy.
        $postCheckIn([
            'outlet_id' => $f['targetOutlet']->getKey(),
            'cross_outlet_reason' => 'bantu_outlet',
            'location' => $this->targetLocation(28, 39),
            'photo' => $photo(),
        ])->assertUnprocessable()
            ->assertJsonPath('code', 'location_low_accuracy')
            ->assertJsonPath('message', 'Sinyal lokasi terlalu lemah. Pindah dekat pintu atau jendela, lalu coba lagi.');

        $postCheckIn([
            'outlet_id' => $f['targetOutlet']->getKey(),
            'cross_outlet_reason' => 'bantu_outlet',
            'location' => $this->targetLocation(0, 70),
            'photo' => $photo(),
        ])->assertUnprocessable()->assertJsonPath('code', 'location_low_accuracy');

        // 5. outside_range -> rejected 422 location_outside_range.
        $postCheckIn([
            'outlet_id' => $f['targetOutlet']->getKey(),
            'cross_outlet_reason' => 'bantu_outlet',
            'location' => $this->targetLocation(80, 10),
            'photo' => $photo(),
        ])->assertUnprocessable()
            ->assertJsonPath('code', 'location_outside_range')
            ->assertJsonPath('message', 'Lokasi Anda belum berada di radius Outlet tujuan.');

        // 6. Verified location without photo -> rejected 422 photo_required.
        $postCheckIn([
            'outlet_id' => $f['targetOutlet']->getKey(),
            'cross_outlet_reason' => 'bantu_outlet',
            'location' => $this->targetLocation(0, 10),
        ])->assertUnprocessable()->assertJsonPath('code', 'photo_required');

        // 7. Other-tenant outlet -> 403.
        $postCheckIn([
            'outlet_id' => $foreignOutlet->getKey(),
            'cross_outlet_reason' => 'bantu_outlet',
            'location' => $this->targetLocation(0, 10),
            'photo' => $photo(),
        ])->assertForbidden();

        // 8. Archived outlet -> 403 outlet_unavailable.
        $postCheckIn([
            'outlet_id' => $archivedOutlet->getKey(),
            'cross_outlet_reason' => 'bantu_outlet',
            'location' => $this->targetLocation(0, 10),
            'photo' => $photo(),
        ])->assertForbidden()->assertJsonPath('code', 'outlet_unavailable');

        // 9. Kiosk-only target outlet -> 403 attendance_mode_not_allowed.
        $postCheckIn([
            'outlet_id' => $kioskOutlet->getKey(),
            'cross_outlet_reason' => 'bantu_outlet',
            'location' => $this->targetLocation(0, 10),
            'photo' => $photo(),
        ])->assertForbidden()
            ->assertJsonPath('code', 'attendance_mode_not_allowed')
            ->assertJsonPath('message', 'Outlet ini tidak menerima absen pribadi.');

        // 10. Unconfigured geofence -> 422 location_geofence_unconfigured.
        $postCheckIn([
            'outlet_id' => $unconfiguredOutlet->getKey(),
            'cross_outlet_reason' => 'bantu_outlet',
            'location' => $this->targetLocation(0, 10),
            'photo' => $photo(),
        ])->assertUnprocessable()->assertJsonPath('code', 'location_geofence_unconfigured');

        $this->assertDatabaseCount('attendance_sessions', 0);
        $this->assertDatabaseCount('attendance_events', 0);
        $this->assertDatabaseCount('attendance_evidence', 0);

        // 11. Kiosk actor cannot use cross-outlet check-in.
        config(['features.kiosk_enabled' => true]);
        $pairing = app(KioskPairingService::class)->issuePairingCode($f['owner'], $kioskOutlet, 'Kiosk');
        $device = app(KioskPairingService::class)->redeemPairingCode($pairing['code'])['device'];
        app(EmployeePinService::class)->issueEnrollmentCode($f['owner'], $f['employee'], $f['homeOutlet']);
        try {
            app(AttendanceService::class)->checkIn(
                AttendanceActor::kiosk($device),
                $f['employee'],
                $f['targetOutlet'],
                (string) Str::uuid(),
                null,
                $photo(),
                'bantu_outlet',
            );
            $this->fail('Kiosk cross-outlet check-in must be rejected.');
        } catch (AuthorizationException) {
            $this->assertDatabaseCount('attendance_sessions', 0);
        }
    }

    public function test_selecting_home_outlet_via_cross_mode_is_treated_as_normal_checkin_without_flag(): void
    {
        config(['attendance_evidence.require_personal_photo' => false]);
        Storage::fake('local');
        Carbon::setTestNow(CarbonImmutable::parse('2026-12-15 01:00:00', 'UTC'));
        $f = $this->fixture();

        $this->loginAs($f['employeeUser']);
        $response = $this->browserRequest()
            ->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-in', [
                'outlet_id' => $f['homeOutlet']->getKey(),
                'cross_outlet_reason' => 'bantu_outlet',
                'location' => $this->homeLocation(),
                'photo' => UploadedFile::fake()->image('home-cross.jpg', 640, 480)->size(20),
            ], ['Accept' => 'application/json'])
            ->assertCreated();

        $session = AttendanceSession::query()->findOrFail($response->json('session.id'));
        $this->assertSame((int) $f['homeOutlet']->getKey(), (int) $session->outlet_id);
        $this->assertNull($session->home_outlet_id);
        $this->assertNull($session->cross_outlet_reason);
        $this->assertNull($session->cross_outlet_note);
        $this->assertNotContains('cross_outlet_checkin', $session->review_indicators ?? []);
    }

    public function test_cross_outlet_checkin_idempotency_checkout_assignment_guard_and_migration_down_guard(): void
    {
        config(['attendance_evidence.require_personal_photo' => false]);
        Storage::fake('local');
        Carbon::setTestNow(CarbonImmutable::parse('2026-12-15 01:00:00', 'UTC'));
        $f = $this->fixture();

        $this->loginAs($f['employeeUser']);
        $key = (string) Str::uuid();
        $photo = UploadedFile::fake()->image('idem.jpg', 640, 480)->size(20);

        $first = $this->browserRequest()
            ->withHeader('Idempotency-Key', $key)
            ->post('/api/v1/attendance/me/check-in', [
                'outlet_id' => $f['targetOutlet']->getKey(),
                'cross_outlet_reason' => 'bantu_outlet',
                'location' => $this->targetLocation(0, 10),
                'photo' => $photo,
            ], ['Accept' => 'application/json'])
            ->assertCreated();

        // Identical retry replays the exact same created response.
        $replay = $this->browserRequest()
            ->withHeader('Idempotency-Key', $key)
            ->post('/api/v1/attendance/me/check-in', [
                'outlet_id' => $f['targetOutlet']->getKey(),
                'cross_outlet_reason' => 'bantu_outlet',
                'location' => $this->targetLocation(0, 10),
                'photo' => $photo,
            ], ['Accept' => 'application/json'])
            ->assertCreated();
        $this->assertSame($first->json('event.id'), $replay->json('event.id'));
        $this->assertDatabaseCount('attendance_sessions', 1);
        $this->assertDatabaseCount('attendance_events', 1);

        // Changing cross_outlet_reason with same key -> 409 idempotency_key_conflict.
        $this->browserRequest()
            ->withHeader('Idempotency-Key', $key)
            ->post('/api/v1/attendance/me/check-in', [
                'outlet_id' => $f['targetOutlet']->getKey(),
                'cross_outlet_reason' => 'dipindah_sementara',
                'location' => $this->targetLocation(0, 10),
                'photo' => $photo,
            ], ['Accept' => 'application/json'])
            ->assertConflict()
            ->assertJsonPath('code', 'idempotency_key_conflict');

        // Rollback of cross-outlet migration refuses while cross-outlet sessions exist.
        $migration = require base_path('database/migrations/2026_12_15_000002_add_cross_outlet_checkin_columns.php');
        try {
            $migration->down();
            $this->fail('Expected migration down() to refuse when cross-outlet sessions exist.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('Cross-outlet check-in sessions exist', $exception->getMessage());
        }

        // Revoking home assignment before checkout causes contract v3 checkout to reject 403 outlet_assignment_required.
        $assignment = EmployeeOutletAssignment::query()
            ->where('tenant_id', $f['tenant']->getKey())
            ->where('employee_id', $f['employee']->getKey())
            ->sole();
        $assignment->forceFill(['effective_until' => now('UTC')->subMinute()])->save();

        $this->browserRequest()
            ->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-out', [
                'checkout_outlet_id' => $f['targetOutlet']->getKey(),
                'checkout_session_id' => $first->json('session.id'),
                'location' => $this->targetLocation(0, 10),
                'photo' => UploadedFile::fake()->image('expired-assignment.jpg', 648, 480)->size(20),
            ], ['Accept' => 'application/json'])
            ->assertForbidden()
            ->assertJsonPath('code', 'outlet_assignment_required');
    }

    public function test_unscheduled_and_kiosk_only_home_employees_can_cross_outlet_checkin_and_db_constraint_holds(): void
    {
        config(['attendance_evidence.require_personal_photo' => false]);
        Storage::fake('local');
        Carbon::setTestNow(CarbonImmutable::parse('2026-12-15 01:00:00', 'UTC'));
        $f = $this->fixture();
        $date = '2026-12-15';

        // Home outlet is kiosk-only, while target outlet allows personal check-in.
        app(AttendancePolicyService::class)->reviseOutletVersion($f['owner'], $f['homeOutlet'], $date, [
            'attendance_mode' => 'kiosk',
            'personal_location_validation' => [
                'required' => true, 'latitude' => self::HOME_LAT, 'longitude' => self::HOME_LNG, 'radius_meters' => 100,
            ],
        ], 'Home kiosk only');

        // Migration down() -> up() round-trips cleanly while no cross-outlet sessions exist.
        $migration = require base_path('database/migrations/2026_12_15_000002_add_cross_outlet_checkin_columns.php');
        $migration->down();
        $migration->up();

        $this->loginAs($f['employeeUser']);
        $current = $this->browserRequest()->getJson('/api/v1/attendance/me')->assertOk();
        $current->assertJsonPath('eligibility.status', 'kiosk_only')
            ->assertJsonPath('cross_outlet_targets.0.id', $f['targetOutlet']->getKey());

        $checkIn = $this->browserRequest()
            ->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-in', [
                'outlet_id' => $f['targetOutlet']->getKey(),
                'cross_outlet_reason' => 'bantu_outlet',
                'location' => $this->targetLocation(0, 10),
                'photo' => UploadedFile::fake()->image('kiosk-home-cross.jpg', 640, 480)->size(20),
            ], ['Accept' => 'application/json'])
            ->assertCreated();

        $sessionId = (int) $checkIn->json('session.id');
        $session = AttendanceSession::query()->findOrFail($sessionId);
        $this->assertSame('unscheduled', $session->schedule_snapshot['status'] ?? null);
        $this->assertContains('unscheduled_work', $session->review_indicators ?? []);
        $this->assertContains('cross_outlet_checkin', $session->review_indicators ?? []);

        Carbon::setTestNow(CarbonImmutable::parse('2026-12-15 05:00:00', 'UTC'));
        $this->browserRequest()
            ->withHeader('Idempotency-Key', (string) Str::uuid())
            ->post('/api/v1/attendance/me/check-out', [
                'checkout_outlet_id' => $f['targetOutlet']->getKey(),
                'checkout_session_id' => $sessionId,
                'location' => $this->targetLocation(0, 10),
                'photo' => UploadedFile::fake()->image('kiosk-home-cross-out.jpg', 648, 480)->size(20),
            ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('session.status', 'closed');

        // Rekap falls back to raw duration cleanly when unscheduled.
        $this->loginAs($f['ownerUser']);
        $report = $this->browserRequest()
            ->getJson('/api/v1/management/reports/attendance?from='.$date.'&to='.$date)
            ->assertOk();
        $reportRow = collect($report->json('data'))->firstWhere('employee.id', (int) $f['employee']->getKey());
        $this->assertNotNull($reportRow);
        $this->assertSame('unscheduled', $reportRow['schedule']['status']);
        $this->assertSame('exceptional_attendance', $reportRow['outcome']);
        $this->assertSame(14400, $reportRow['effective_duration_seconds']);

        // DB CHECK constraint blocks inconsistent cross-outlet provenance (home == target).
        try {
            DB::table('attendance_sessions')->insert([
                'tenant_id' => $f['tenant']->getKey(),
                'employee_id' => $f['employee']->getKey(),
                'outlet_id' => $f['targetOutlet']->getKey(),
                'home_outlet_id' => $f['targetOutlet']->getKey(),
                'cross_outlet_reason' => 'bantu_outlet',
                'cross_outlet_note' => null,
                'work_date' => $date,
                'status' => 'active',
                'check_in_at' => now('UTC')->format('Y-m-d H:i:s'),
                'schedule_snapshot' => '{}',
                'policy_snapshot' => '{}',
                'assignment_snapshot' => '{}',
                'review_indicators' => '[]',
                'created_at' => now('UTC')->format('Y-m-d H:i:s'),
                'updated_at' => now('UTC')->format('Y-m-d H:i:s'),
            ]);
            $this->fail('Expected attendance_session_cross_outlet_check to reject home_outlet_id = outlet_id.');
        } catch (QueryException $exception) {
            $this->assertStringContainsString('attendance_session_cross_outlet_check', $exception->getMessage());
        }
    }

    /** @return array{ownerUser: User, tenant: Tenant, owner: TenantMembership, homeOutlet: Outlet, targetOutlet: Outlet, employee: Employee, employeeUser: User, membership: TenantMembership} */
    private function fixture(): array
    {
        $date = '2026-12-15';
        [$ownerUser, $tenant, $owner] = $this->tenantWithOwner('Cross Outlet Tenant');
        [, $homeOutlet] = $this->unitWithOutlet($owner, 'Unit Asal', 'Outlet Asal');
        [, $targetOutlet] = $this->unitWithOutlet($owner, 'Unit Bantu', 'Outlet Bantu');

        app(AttendancePolicyService::class)->createOutletVersion($owner, $homeOutlet, $date, [
            'attendance_mode' => 'hybrid',
            'personal_location_validation' => [
                'required' => true, 'latitude' => self::HOME_LAT, 'longitude' => self::HOME_LNG, 'radius_meters' => 100,
            ],
        ], 'Home outlet policy');

        app(AttendancePolicyService::class)->createOutletVersion($owner, $targetOutlet, $date, [
            'attendance_mode' => 'hybrid',
            'personal_location_validation' => [
                'required' => true, 'latitude' => self::TARGET_LAT, 'longitude' => self::TARGET_LNG, 'radius_meters' => 25,
            ],
        ], 'Target outlet policy');

        $employee = app(OrganizationService::class)->registerEmployee($owner, 'Rani Bantu');
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet(
            $owner, $employee, $homeOutlet, CarbonImmutable::parse('2026-12-14 00:00:00', 'UTC'),
        );
        [$employeeUser, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);

        return compact('ownerUser', 'tenant', 'owner', 'homeOutlet', 'targetOutlet', 'employee', 'employeeUser', 'membership');
    }

    /** @return array{status: string, latitude: float, longitude: float, accuracy_meters: float} */
    private function homeLocation(): array
    {
        return ['status' => 'provided', 'latitude' => self::HOME_LAT, 'longitude' => self::HOME_LNG, 'accuracy_meters' => 10];
    }

    /** @return array{status: string, latitude: float, longitude: float, accuracy_meters: float} */
    private function targetLocation(float $distanceMeters, float $accuracyMeters): array
    {
        return [
            'status' => 'provided',
            'latitude' => self::TARGET_LAT + rad2deg($distanceMeters / 6371000),
            'longitude' => self::TARGET_LNG,
            'accuracy_meters' => $accuracyMeters,
        ];
    }

    private function loginAs(User $user): void
    {
        Auth::forgetGuards();
        $this->withCookie(config('session.cookie'), '');
        $login = $this->browserRequest()->postJson('/api/v1/auth/login', [
            'identifier' => $user->email,
            'password' => 'password',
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
