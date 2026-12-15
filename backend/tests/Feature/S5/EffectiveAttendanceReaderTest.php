<?php

namespace Tests\Feature\S5;

use App\Data\AttendanceActor;
use App\Enums\TenantRole;
use App\Models\ApprovalRequest;
use App\Models\AttendanceFinalization;
use App\Models\AttendanceSession;
use App\Services\ApprovalWorkflowService;
use App\Services\AttendancePolicyService;
use App\Services\AttendanceService;
use App\Services\EffectiveAttendanceProjectionService;
use App\Services\EffectiveAttendanceReader;
use App\Services\EmployeeOutletAssignmentService;
use App\Services\EmployeeScheduleService;
use App\Services\OrganizationService;
use App\Services\ShiftTemplateService;
use App\Services\TenantMembershipService;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Tests\Support\BuildsTenantFixtures;
use Tests\TestCase;

class EffectiveAttendanceReaderTest extends TestCase
{
    use BuildsTenantFixtures, DatabaseTransactions;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_physical_sources_keep_the_legacy_projection_contract_and_unknown_open_duration(): void
    {
        $f = $this->fixture();
        $reader = app(EffectiveAttendanceReader::class);
        $day = $reader->project($f['tenant']->id, $f['employee']->id, $f['date']);
        $this->assertSame($day, app(EffectiveAttendanceProjectionService::class)->project($f['tenant']->id, $f['employee']->id, $f['date']));
        $this->assertNull($day['actual_duration_seconds']);
        $this->assertNull($day['effective_duration_seconds']);
        $this->assertSame('physical_session', $day['sources'][0]['source_kind']);
        $this->assertSame($day['sessions'][0]['id'], $day['sources'][0]['source_id']);
        $this->assertSame($day['sessions'][0]['original']['event_ids'], $day['sources'][0]['physical']['event_ids']);
        $this->assertSame($day['sessions'][0]['effective'], $day['sources'][0]['effective']);
        $this->assertSame([], $reader->project($f['tenant']->id, $f['employee']->id, CarbonImmutable::parse($f['date'])->subDay()->toDateString())['sources']);
        $this->assertSame([], $reader->project($f['tenant']->id, $f['employee']->id, $f['date'], [])['sources']);
    }

    public function test_home_and_personal_history_receive_the_same_reader_sources(): void
    {
        $f = $this->fixture();
        $this->actingAs($f['user'])->withSession(['active_membership_id' => $f['membership']->id])->withHeaders([
            'Origin' => 'http://localhost:3000', 'Referer' => 'http://localhost:3000/',
        ]);
        config(['attendance_evidence.require_personal_photo' => false]);
        $home = $this->getJson('/api/v1/attendance/me')->assertOk()->assertJsonPath('require_personal_photo', false);
        config(['attendance_evidence.require_personal_photo' => true]);
        $this->getJson('/api/v1/attendance/me')->assertOk()->assertJsonPath('require_personal_photo', true);
        $history = $this->getJson('/api/v1/attendance/me/effective?'.http_build_query(['from' => $f['date'], 'to' => $f['date']]))->assertOk();
        $days = $home->json('effective_attendance');
        $this->assertSame($history->json('attendance.0'), $days[array_key_last($days)]);
        $this->assertSame($f['employee']->id, $history->json('attendance.0.sources.0.physical.employee_id'));
    }

    public function test_foreign_employee_is_rejected_before_source_disclosure(): void
    {
        $f = $this->fixture();
        [, $otherTenant] = $this->tenantWithOwner('Other reader tenant');
        $this->expectException(ValidationException::class);
        app(EffectiveAttendanceReader::class)->project($otherTenant->id, $f['employee']->id, $f['date']);
    }

    public function test_legacy_finalization_snapshot_is_returned_unchanged_without_source_hydration(): void
    {
        $f = $this->fixture();
        $snapshot = app(EffectiveAttendanceReader::class)->project($f['tenant']->id, $f['employee']->id, $f['date']);
        unset($snapshot['sources']);
        $finalization = AttendanceFinalization::query()->create([
            'tenant_id' => $f['tenant']->id, 'employee_id' => $f['employee']->id,
            'outlet_id' => $f['outlet']->id, 'work_date' => $f['date'], 'revision' => 1,
            'outcome' => 'exceptional_attendance', 'reason' => 'Legacy snapshot fixture',
            'projection_snapshot' => $snapshot, 'actor_user_id' => $f['owner']->user_id, 'finalized_at' => now(),
        ]);
        $before = $finalization->fresh()->getRawOriginal('projection_snapshot');
        $storedSnapshot = $finalization->fresh()->projection_snapshot;
        $day = app(EffectiveAttendanceReader::class)->project($f['tenant']->id, $f['employee']->id, $f['date']);
        $this->assertEquals($snapshot, $storedSnapshot);
        $this->assertSame($storedSnapshot, $day['finalization']['projection_snapshot']);
        $this->assertArrayNotHasKey('sources', $day['finalization']['projection_snapshot']);
        $this->assertSame($before, $finalization->fresh()->getRawOriginal('projection_snapshot'));
    }

    public function test_existing_approved_overlay_changes_only_effective_values_of_one_physical_source(): void
    {
        $f = $this->fixture();
        Carbon::setTestNow(CarbonImmutable::parse($f['date'].'T09:00:00Z'));
        app(AttendanceService::class)->checkOut(
            AttendanceActor::personal($f['membership']), $f['employee'], (string) Str::uuid(),
            ['status' => 'provided', 'latitude' => -6.2, 'longitude' => 106.816666, 'accuracy_meters' => 20], null,
        );
        $session = AttendanceSession::query()->forTenant($f['tenant']->id)->firstOrFail();
        $workflow = app(ApprovalWorkflowService::class);
        $request = $workflow->submitEmployeeRequest($f['membership'], $f['user'], [
            'type' => 'attendance_correction', 'attendance_session_id' => $session->id,
            'effective_check_in_at' => $f['date'].'T01:05:00Z',
            'effective_check_out_at' => $f['date'].'T09:00:00Z', 'reason' => 'Existing correction regression',
        ], (string) Str::uuid());
        $workflow->decide($f['owner'], $f['owner']->user, $request->id, 'approved', 'Verified existing overlay', (string) Str::uuid());
        $day = app(EffectiveAttendanceReader::class)->project($f['tenant']->id, $f['employee']->id, $f['date']);
        $this->assertCount(1, $day['sources']);
        $this->assertSame(28800, $day['sources'][0]['physical']['duration_seconds']);
        $this->assertSame(28500, $day['sources'][0]['effective']['duration_seconds']);
        $this->assertSame(28800, $day['actual_duration_seconds']);
        $this->assertSame(28500, $day['effective_duration_seconds']);
        $this->assertSame($f['date'].'T01:00:00+00:00', $session->fresh()->check_in_at->toIso8601String());
        $this->assertSame(2, $session->events()->count());
    }

    public function test_personal_options_share_deadlines_and_keep_owner_exemption_and_an_old_active_session(): void
    {
        $f = $this->fixture();
        $this->actingAs($f['user'])->withSession(['active_membership_id' => $f['membership']->id])->withHeaders([
            'Origin' => 'http://localhost:3000', 'Referer' => 'http://localhost:3000/',
        ]);
        $url = '/api/v1/attendance/me/effective?from='.$f['date'].'&to='.$f['date'];
        $option = $this->getJson($url)->assertOk()->json('correction_options.sessions.0');
        $this->assertTrue($option['can_start']);
        $this->assertSame('check_in', $option['correction_type']);
        $this->assertSame((int) $f['outlet']->id, $option['outlet']['id']);
        Carbon::setTestNow(CarbonImmutable::parse($option['deadline']['exclusive_at']));
        $this->getJson($url)->assertOk()->assertJsonPath('correction_options.sessions.0.can_start', false);
        app(TenantMembershipService::class)->assignRole($f['owner'], $f['membership'], TenantRole::Owner);
        $this->getJson($url)->assertOk()->assertJsonPath('correction_options.sessions.0.can_start', true);
        $this->getJson('/api/v1/attendance/me')->assertOk()
            ->assertJsonPath('active_session.work_date', $f['date'])
            ->assertJsonPath('correction_options.sessions.0.session_id', $option['session_id'])
            ->assertJsonPath('correction_options.sessions.0.correction_type', 'missing_checkout');
        $this->assertSame(1, AttendanceSession::query()->where('status', 'active')->count());
    }

    public function test_personal_options_reject_a_foreign_day_before_returning_metadata(): void
    {
        $f = $this->fixture();
        $this->expectException(AuthorizationException::class);
        app(ApprovalWorkflowService::class)->personalCorrectionOptions($f['membership'], $f['user'], [[
            'tenant_id' => $f['tenant']->id + 1,
            'employee' => ['id' => $f['employee']->id],
            'work_date' => $f['date'],
            'sessions' => [],
        ]]);
    }

    public function test_photo_expiry_does_not_change_physical_facts_or_a_finalized_snapshot(): void
    {
        Storage::fake('local');
        $f = $this->fixture(UploadedFile::fake()->image('wp01-evidence.jpg', 400, 400));
        $reader = app(EffectiveAttendanceReader::class);
        $snapshot = $reader->project($f['tenant']->id, $f['employee']->id, $f['date']);
        $this->assertTrue($snapshot['sessions'][0]['evidence'][0]['available']);
        $finalization = AttendanceFinalization::query()->create([
            'tenant_id' => $f['tenant']->id, 'employee_id' => $f['employee']->id,
            'outlet_id' => $f['outlet']->id, 'work_date' => $f['date'], 'revision' => 1,
            'outcome' => $snapshot['outcome'], 'reason' => 'WP-01 expiry regression',
            'projection_snapshot' => $snapshot, 'actor_user_id' => $f['owner']->user_id, 'finalized_at' => now(),
        ]);
        $before = $finalization->fresh()->getRawOriginal('projection_snapshot');
        Carbon::setTestNow(CarbonImmutable::parse($snapshot['sessions'][0]['evidence'][0]['expires_at']));
        $day = $reader->project($f['tenant']->id, $f['employee']->id, $f['date']);
        $this->assertFalse($day['sessions'][0]['evidence'][0]['available']);
        $this->assertTrue($day['is_finalized']);
        $this->assertFalse($day['requires_refinalization']);
        $this->assertSame($snapshot['sources'], $day['sources']);
        $this->assertSame($before, $finalization->fresh()->getRawOriginal('projection_snapshot'));
    }

    public function test_scheduled_session_applies_schedule_bounds_only_approved_overtime_and_correction_first(): void
    {
        Carbon::setTestNow(CarbonImmutable::parse('2026-12-01T10:20:00+07:00')->utc());
        config(['attendance_evidence.require_personal_photo' => false]);
        [, $tenant, $owner] = $this->tenantWithOwner('Scheduled duration tenant');
        [, $outlet] = $this->unitWithOutlet($owner);
        $employee = app(OrganizationService::class)->registerEmployee($owner, 'Scheduled employee');
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($owner, $employee, $outlet, now()->subDay());
        [$user, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);
        $date = '2026-12-01';
        app(AttendancePolicyService::class)->createOutletVersion($owner, $outlet, $date, [
            'attendance_mode' => 'hybrid',
            'auto_checkout_hours' => null,
            'check_in_window' => ['early_minutes' => 60, 'late_minutes' => 60],
            'personal_location_validation' => ['required' => true, 'radius_meters' => 100, 'latitude' => -6.2, 'longitude' => 106.816666],
        ], 'Scheduled duration policy');
        $shift = app(ShiftTemplateService::class)->create(
            $owner, 'Shift 11-19', '11:00:00', '19:00:00', false, $date, 'Shift fixture',
        )->versions->firstOrFail();
        app(EmployeeScheduleService::class)->createWeeklyRule(
            $owner, (int) $employee->getKey(), (int) $outlet->getKey(),
            CarbonImmutable::parse($date, 'Asia/Jakarta')->isoWeekday(), (int) $shift->getKey(), $date, null, 'Weekly fixture',
        );

        $location = ['status' => 'provided', 'latitude' => -6.2, 'longitude' => 106.816666, 'accuracy_meters' => 15];
        $actor = AttendanceActor::personal($membership);
        $in = app(AttendanceService::class)->checkIn($actor, $employee, $outlet, (string) Str::uuid(), $location, null);
        $this->assertSame(201, $in['status']);
        $sessionId = (int) $in['body']['session']['id'];

        Carbon::setTestNow(CarbonImmutable::parse('2026-12-01T21:00:00+07:00')->utc());
        $out = app(AttendanceService::class)->checkOut($actor, $employee, (string) Str::uuid(), $location, null);
        $this->assertSame(200, $out['status']);

        $workflow = app(ApprovalWorkflowService::class);
        $pendingOt = $workflow->submitEmployeeRequest($membership, $user, [
            'type' => 'overtime',
            'work_date' => $date,
            'starts_at' => $date.'T19:00',
            'ends_at' => $date.'T20:30',
            'attendance_session_id' => $sessionId,
            'reason' => 'Lembur pending.',
        ], (string) Str::uuid());
        $rejectedOt = $workflow->submitEmployeeRequest($membership, $user, [
            'type' => 'overtime',
            'work_date' => $date,
            'starts_at' => $date.'T19:00',
            'ends_at' => $date.'T21:00',
            'attendance_session_id' => $sessionId,
            'reason' => 'Lembur ditolak.',
        ], (string) Str::uuid());
        $workflow->decide($owner, $owner->user, (int) $rejectedOt->getKey(), 'rejected', 'Tidak perlu.', (string) Str::uuid());

        $reader = app(EffectiveAttendanceReader::class);
        $beforeApproval = $reader->project((int) $tenant->getKey(), (int) $employee->getKey(), $date);
        $this->assertSame(10 * 3600 + 40 * 60, $beforeApproval['actual_duration_seconds']);
        $this->assertSame(8 * 3600, $beforeApproval['effective_duration_seconds']);
        $this->assertSame(8 * 3600, $beforeApproval['sessions'][0]['effective']['scheduled_duration_seconds']);
        $this->assertSame(0, $beforeApproval['sessions'][0]['effective']['overtime_seconds']);
        $this->assertSame('schedule', $beforeApproval['sessions'][0]['effective']['basis']);
        $this->assertNotContains('duration_unscheduled', $beforeApproval['sessions'][0]['review_indicators']);

        // Approve overlapping overtime windows: [19:00, 20:30] + [20:00, 21:00] => union 2h.
        $workflow->decide($owner, $owner->user, (int) $pendingOt->getKey(), 'approved', 'Disetujui.', (string) Str::uuid());
        $secondApprovedOt = $workflow->submitEmployeeRequest($membership, $user, [
            'type' => 'overtime',
            'work_date' => $date,
            'starts_at' => $date.'T20:00',
            'ends_at' => $date.'T21:00',
            'attendance_session_id' => $sessionId,
            'reason' => 'Lembur lanjutan.',
        ], (string) Str::uuid());
        $workflow->decide($owner, $owner->user, (int) $secondApprovedOt->getKey(), 'approved', 'Disetujui juga.', (string) Str::uuid());

        $afterApproval = $reader->project((int) $tenant->getKey(), (int) $employee->getKey(), $date);
        $this->assertSame(10 * 3600, $afterApproval['effective_duration_seconds']);
        $this->assertSame(8 * 3600, $afterApproval['sessions'][0]['effective']['scheduled_duration_seconds']);
        $this->assertSame(2 * 3600, $afterApproval['sessions'][0]['effective']['overtime_seconds']);

        // Approved correction alters effective in/out first, then schedule + overtime rule runs.
        $workflow->administrativeCorrection($owner, $owner->user, $sessionId, [
            'effective_check_in_at' => CarbonImmutable::parse('2026-12-01T11:12:00+07:00')->utc()->toIso8601String(),
            'effective_check_out_at' => CarbonImmutable::parse('2026-12-01T20:30:00+07:00')->utc()->toIso8601String(),
            'reason' => 'Sesuai catatan operasional.',
        ], (string) Str::uuid());

        $afterCorrection = $reader->project((int) $tenant->getKey(), (int) $employee->getKey(), $date);
        $expectedBase = 7 * 3600 + 48 * 60;
        $expectedOt = 90 * 60;
        $this->assertSame(10 * 3600 + 40 * 60, $afterCorrection['actual_duration_seconds']);
        $this->assertSame($expectedBase + $expectedOt, $afterCorrection['effective_duration_seconds']);
        $this->assertSame($expectedBase, $afterCorrection['sessions'][0]['effective']['scheduled_duration_seconds']);
        $this->assertSame($expectedOt, $afterCorrection['sessions'][0]['effective']['overtime_seconds']);
        $this->assertSame('schedule', $afterCorrection['sessions'][0]['effective']['basis']);
    }

    public function test_unscheduled_raw_fallback_marks_indicator_without_blocking_finalization_and_falls_back_to_day_projection(): void
    {
        $f = $this->fixture();
        $date = $f['date'];
        Carbon::setTestNow(CarbonImmutable::parse($date.'T05:00:00Z'));
        app(AttendanceService::class)->checkOut(
            AttendanceActor::personal($f['membership']), $f['employee'], (string) Str::uuid(),
            ['status' => 'provided', 'latitude' => -6.2, 'longitude' => 106.816666, 'accuracy_meters' => 20], null,
        );

        $reader = app(EffectiveAttendanceReader::class);
        $raw = $reader->project((int) $f['tenant']->getKey(), (int) $f['employee']->getKey(), $date);
        $this->assertSame(4 * 3600, $raw['effective_duration_seconds']);
        $this->assertNull($raw['sessions'][0]['effective']['scheduled_duration_seconds']);
        $this->assertNull($raw['sessions'][0]['effective']['overtime_seconds']);
        $this->assertSame('raw', $raw['sessions'][0]['effective']['basis']);
        $this->assertContains('unscheduled_work', $raw['sessions'][0]['review_indicators']);
        $this->assertContains('duration_unscheduled', $raw['sessions'][0]['review_indicators']);
        $this->assertContains('duration_unscheduled', $raw['review']['indicators']);
        $this->assertNotContains('duration_unscheduled', $raw['review']['unreviewed_indicators']);

        // Resolving unscheduled_work must still allow finalization even with duration_unscheduled present.
        $workflow = app(ApprovalWorkflowService::class);
        $workflow->discoverReviews($f['owner'], $f['owner']->user, $date, $date);
        $reviewCase = ApprovalRequest::query()->forTenant((int) $f['tenant']->getKey())
            ->where('request_type', 'attendance_review')->where('work_date', $date)->firstOrFail();
        $workflow->decide($f['owner'], $f['owner']->user, (int) $reviewCase->getKey(), 'approved', 'Masuk disetujui.', (string) Str::uuid());
        $finalization = $workflow->finalize(
            $f['owner'], $f['owner']->user, (int) $f['employee']->getKey(),
            $date, $raw['outcome'], 'Hasil akhir ditetapkan.',
        );
        $this->assertSame('exceptional_attendance', $finalization->outcome);

        // Adding a schedule rule retroactively causes projection fallback when session schedule_snapshot lacks S/E.
        // Session was 01:00-05:00 UTC (08:00-12:00 WIB); 09:00-11:00 WIB (02:00-04:00 UTC) yields 2 hours base.
        $shift = app(ShiftTemplateService::class)->create(
            $f['owner'], 'Shift retro overlap', '09:00:00', '11:00:00', false, $date, 'Jadwal retro overlap',
        )->versions->firstOrFail();
        app(EmployeeScheduleService::class)->createWeeklyRule(
            $f['owner'], (int) $f['employee']->getKey(), (int) $f['outlet']->getKey(),
            CarbonImmutable::parse($date, 'UTC')->isoWeekday(), (int) $shift->getKey(), $date, null, 'Jadwal retro overlap',
        );

        $withProjectionSchedule = $reader->project((int) $f['tenant']->getKey(), (int) $f['employee']->getKey(), $date);
        $this->assertSame(2 * 3600, $withProjectionSchedule['effective_duration_seconds']);
        $this->assertSame(2 * 3600, $withProjectionSchedule['sessions'][0]['effective']['scheduled_duration_seconds']);
        $this->assertSame(0, $withProjectionSchedule['sessions'][0]['effective']['overtime_seconds']);
        $this->assertSame('schedule', $withProjectionSchedule['sessions'][0]['effective']['basis']);
        $this->assertNotContains('duration_unscheduled', $withProjectionSchedule['sessions'][0]['review_indicators']);
    }

    public function test_approved_reconstruction_applies_day_schedule_and_day_level_overtime(): void
    {
        Carbon::setTestNow(CarbonImmutable::parse('2026-12-01T14:00:00Z'));
        [, $tenant, $owner] = $this->tenantWithOwner('Reconstruction schedule tenant');
        [, $outlet] = $this->unitWithOutlet($owner);
        $employee = app(OrganizationService::class)->registerEmployee($owner, 'Recon employee');
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($owner, $employee, $outlet, now()->subDay());
        [$user, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);
        $date = '2026-12-01';
        $shift = app(ShiftTemplateService::class)->create(
            $owner, 'Shift 11-19', '11:00:00', '19:00:00', false, $date, 'Shift recon',
        )->versions->firstOrFail();
        app(EmployeeScheduleService::class)->createWeeklyRule(
            $owner, (int) $employee->getKey(), (int) $outlet->getKey(),
            CarbonImmutable::parse($date, 'Asia/Jakarta')->isoWeekday(), (int) $shift->getKey(), $date, null, 'Weekly recon',
        );

        $workflow = app(ApprovalWorkflowService::class);
        $workflow->submitManagedReconstruction($owner, $owner->user, (int) $employee->getKey(), [
            'work_date' => $date,
            'effective_outlet_id' => $outlet->getKey(),
            'effective_check_in_at' => CarbonImmutable::parse('2026-12-01T10:20:00+07:00')->utc()->toIso8601String(),
            'effective_check_out_at' => CarbonImmutable::parse('2026-12-01T20:30:00+07:00')->utc()->toIso8601String(),
            'reason' => 'Rekonstruksi hari kerja.',
        ], (string) Str::uuid());

        $ot = $workflow->submitEmployeeRequest($membership, $user, [
            'type' => 'overtime',
            'work_date' => $date,
            'starts_at' => $date.'T19:00',
            'ends_at' => $date.'T21:00',
            'reason' => 'Lembur untuk rekonstruksi.',
        ], (string) Str::uuid());
        $workflow->decide($owner, $owner->user, (int) $ot->getKey(), 'approved', 'Lembur disetujui.', (string) Str::uuid());

        $projection = app(EffectiveAttendanceReader::class)->project((int) $tenant->getKey(), (int) $employee->getKey(), $date);
        $this->assertSame('reconstruction', $projection['sources'][0]['source_kind']);
        $this->assertSame(8 * 3600 + 90 * 60, $projection['effective_duration_seconds']);
        $this->assertSame(8 * 3600, $projection['sources'][0]['effective']['scheduled_duration_seconds']);
        $this->assertSame(90 * 60, $projection['sources'][0]['effective']['overtime_seconds']);
        $this->assertSame('schedule', $projection['sources'][0]['effective']['basis']);
    }

    private function fixture(?UploadedFile $photo = null): array
    {
        Carbon::setTestNow(CarbonImmutable::today('UTC')->setTime(1, 0));
        config(['attendance_evidence.require_personal_photo' => false]);
        [, $tenant, $owner] = $this->tenantWithOwner('Reader tenant');
        [, $outlet] = $this->unitWithOutlet($owner);
        $employee = app(OrganizationService::class)->registerEmployee($owner, 'Reader employee');
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($owner, $employee, $outlet, now()->subDay());
        [$user, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);
        $date = CarbonImmutable::today('UTC')->toDateString();
        app(AttendancePolicyService::class)->createOutletVersion($owner, $outlet, $date, [
            'attendance_mode' => 'hybrid',
            'auto_checkout_hours' => null,
            'personal_location_validation' => ['required' => true, 'radius_meters' => 100, 'latitude' => -6.2, 'longitude' => 106.816666],
        ], 'Reader fixture');
        $result = app(AttendanceService::class)->checkIn(
            AttendanceActor::personal($membership), $employee, $outlet, (string) Str::uuid(),
            ['status' => 'provided', 'latitude' => -6.2, 'longitude' => 106.816666, 'accuracy_meters' => 20], $photo,
        );
        $this->assertSame(201, $result['status']);
        $this->assertSame(1, AttendanceSession::query()->forTenant($tenant->id)->count());

        return compact('tenant', 'owner', 'outlet', 'employee', 'user', 'membership', 'date');
    }
}
