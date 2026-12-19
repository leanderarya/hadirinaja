<?php

namespace Tests\Feature\S3;

use App\Enums\TenantRole;
use App\Models\AttendanceSession;
use App\Models\User;
use App\Services\AttendancePolicyService;
use App\Services\EffectiveScheduleResolver;
use App\Services\EmployeeOutletAssignmentService;
use App\Services\OrganizationService;
use App\Services\OutletCalendarService;
use App\Services\ShiftTemplateService;
use App\Services\TenantMembershipService;
use App\Services\WeeklyPlannerService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Support\BuildsTenantFixtures;
use Tests\TestCase;

class WeeklyPlannerTest extends TestCase
{
    use BuildsTenantFixtures, RefreshDatabase;

    private function setupRoster(): array
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-02T08:00:00+07:00'));
        [$user, , $owner] = $this->tenantWithOwner('Planner');
        [, $outlet] = $this->unitWithOutlet($owner);
        $employee = app(OrganizationService::class)->registerEmployee($owner, 'Roster employee');
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($owner, $employee, $outlet, now()->subDay());
        $shift = app(ShiftTemplateService::class)->create($owner, 'Day', '08:00', '16:00', false, '2026-11-02', 'Fixture shift')->versions->first();
        $entries = [['employee_id' => $employee->id, 'work_date' => '2026-11-09', 'status' => 'rest']];

        return [$user, $owner, $outlet, $employee, $shift, $entries];
    }

    private function saveDraft($owner, $outlet, array $entries, int $version = 0, string $key = 'draft'): array
    {
        return app(WeeklyPlannerService::class)->save($owner, $outlet->id, '2026-11-09', ['expected_version' => $version, 'entries' => $entries, 'reason' => 'Prepare roster'], $key);
    }

    private function publishDraft($owner, $outlet, int $version = 1, ?int $base = null, bool $activate = true, string $key = 'publish', ?string $checksum = null): array
    {
        $checksum ??= app(WeeklyPlannerService::class)->read($owner, $outlet->id, '2026-11-09')['staffing_report']['checksum'];

        return app(WeeklyPlannerService::class)->publish($owner, $outlet->id, '2026-11-09', ['expected_version' => $version, 'expected_published_revision_id' => $base, 'activate_cutover' => $activate, 'reason' => 'Publish roster', 'warnings_checksum' => $checksum], $key);
    }

    private function browserRequest(): static
    {
        return $this->withCredentials()->withHeaders(['Origin' => 'http://localhost:3000', 'Referer' => 'http://localhost:3000/']);
    }

    private function loginAs(User $user, int $membershipId): void
    {
        Auth::forgetGuards();
        $this->actingAs($user)->withSession(['active_membership_id' => $membershipId]);
    }

    public function test_draft_and_non_cutover_publication_remain_unscheduled_without_cutover(): void
    {
        [, $owner, $outlet, $employee, , $entries] = $this->setupRoster();
        $resolver = app(EffectiveScheduleResolver::class);
        $before = $resolver->resolve($owner->tenant_id, $employee->id, '2026-11-09', $outlet->id)->toArray();
        $this->assertSame('unscheduled', $before['status']);
        $this->assertSame('none', $before['provenance']['source']);

        $this->saveDraft($owner, $outlet, $entries);
        $this->assertSame($before, $resolver->resolve($owner->tenant_id, $employee->id, '2026-11-09', $outlet->id)->toArray());
        $this->assertTrue(app(WeeklyPlannerService::class)->validate($owner, $outlet->id, '2026-11-09', 1)['valid']);
        $this->publishDraft($owner, $outlet, activate: false);
        $this->assertSame($before, $resolver->resolve($owner->tenant_id, $employee->id, '2026-11-09', $outlet->id)->toArray());
        $this->assertNull($outlet->fresh()->weekly_planner_start_on);
    }

    public function test_explicit_cutover_is_atomic_and_resolver_ignores_legacy_rules_and_exceptions(): void
    {
        [, $owner, $outlet, $employee, $shift, $entries] = $this->setupRoster();
        DB::table('weekly_schedule_rules')->insert([
            'tenant_id' => $owner->tenant_id,
            'employee_id' => $employee->id,
            'outlet_id' => $outlet->id,
            'weekday' => 1,
            'shift_template_version_id' => $shift->id,
            'effective_from' => '2026-11-02',
            'effective_until' => null,
            'created_by_user_id' => $owner->user_id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('schedule_exceptions')->insert([
            'tenant_id' => $owner->tenant_id,
            'employee_id' => $employee->id,
            'work_date' => '2026-11-03',
            'revision' => 1,
            'status' => 'work',
            'outlet_id' => $outlet->id,
            'shift_template_version_id' => $shift->id,
            'created_by_user_id' => $owner->user_id,
            'reason' => 'Ignored legacy exception',
            'created_at' => now(),
        ]);

        $resolver = app(EffectiveScheduleResolver::class);
        $preCutoverRuleDate = $resolver->resolve($owner->tenant_id, $employee->id, '2026-11-02', $outlet->id);
        $preCutoverExDate = $resolver->resolve($owner->tenant_id, $employee->id, '2026-11-03', $outlet->id);
        $this->assertSame('unscheduled', $preCutoverRuleDate->status);
        $this->assertSame('none', $preCutoverRuleDate->provenance['source']);
        $this->assertSame('unscheduled', $preCutoverExDate->status);
        $this->assertSame('none', $preCutoverExDate->provenance['source']);

        $this->saveDraft($owner, $outlet, $entries);
        $published = $this->publishDraft($owner, $outlet);
        $resolved = $resolver->resolve($owner->tenant_id, $employee->id, '2026-11-09', $outlet->id);
        $this->assertSame('rest', $resolved->status);
        $this->assertSame('published_roster', $resolved->provenance['source']);
        $this->assertSame($published['published']['revision_id'], $resolved->provenance['published_revision_id']);
        $this->assertSame('unscheduled', $resolver->resolve($owner->tenant_id, $employee->id, '2026-11-02', $outlet->id)->status);

        $next = $resolver->resolve($owner->tenant_id, $employee->id, '2026-11-16', $outlet->id);
        $this->assertSame('unscheduled', $next->status);
        $this->assertSame('planner_unpublished', $next->provenance['source']);
    }

    public function test_published_revisions_are_immutable_and_retries_are_idempotent(): void
    {
        [, $owner, $outlet, , , $entries] = $this->setupRoster();
        $first = $this->saveDraft($owner, $outlet, $entries);
        $this->assertEquals($first, $this->saveDraft($owner, $outlet, $entries));
        $published = $this->publishDraft($owner, $outlet);
        $this->assertEquals($published, $this->publishDraft($owner, $outlet));
        $id = $published['published']['revision_id'];
        $original = DB::table('schedule_entries')->where('revision_id', $id)->get()->toJson();
        $this->saveDraft($owner, $outlet, [], 2, 'next-draft');
        $this->assertSame('rest', app(EffectiveScheduleResolver::class)->resolve($owner->tenant_id, $entries[0]['employee_id'], '2026-11-09', $outlet->id)->status);
        $this->publishDraft($owner, $outlet, 3, $id, false, 'next-publish');
        $this->assertSame($original, DB::table('schedule_entries')->where('revision_id', $id)->get()->toJson());
        $this->assertDatabaseCount('schedule_revisions', 2);
        $this->assertDatabaseCount('scheduling_operations', 4);
    }

    public function test_stale_version_and_reused_key_with_different_payload_are_rejected(): void
    {
        [, $owner, $outlet, , , $entries] = $this->setupRoster();
        $this->saveDraft($owner, $outlet, $entries);
        foreach (['stale', 'draft'] as $key) {
            try {
                $this->saveDraft($owner, $outlet, [], 0, $key);
                $this->fail('Stale or changed payload must fail.');
            } catch (HttpException $error) {
                $this->assertSame(409, $error->getStatusCode());
            }
        }
        try {
            $this->publishDraft($owner, $outlet, base: 999999, activate: false, key: 'wrong-base');
            $this->fail('Wrong published base must fail.');
        } catch (HttpException $error) {
            $this->assertSame(409, $error->getStatusCode());
        }
        $this->assertDatabaseCount('scheduling_operations', 1);
    }

    public function test_publish_conflict_rolls_back_cutover_pointer_audit_and_operation(): void
    {
        [, $owner, $outlet, $employee] = $this->setupRoster();
        $night = app(ShiftTemplateService::class)->create($owner, 'Night', '20:00', '04:00', true, '2026-11-02', 'Night shift')->versions->first();
        $morning = app(ShiftTemplateService::class)->create($owner, 'Morning', '03:30', '09:00', false, '2026-11-02', 'Morning shift')->versions->first();
        $entries = [
            ['employee_id' => $employee->id, 'work_date' => '2026-11-09', 'status' => 'work', 'shift_template_version_id' => $night->id],
            ['employee_id' => $employee->id, 'work_date' => '2026-11-10', 'status' => 'work', 'shift_template_version_id' => $morning->id],
        ];
        $this->saveDraft($owner, $outlet, $entries);
        $audit = DB::table('scheduling_change_events')->count();
        try {
            $this->publishDraft($owner, $outlet);
            $this->fail('Conflicting publication must fail.');
        } catch (ValidationException) {
            $this->assertNull($outlet->fresh()->weekly_planner_start_on);
            $this->assertNull(DB::table('schedule_weeks')->value('published_revision_id'));
            $this->assertDatabaseCount('scheduling_operations', 1);
            $this->assertDatabaseCount('scheduling_change_events', $audit);
        }
    }

    public function test_cross_outlet_published_conflict_blocks_publication(): void
    {
        [, $owner, $outlet, $employee, $shift] = $this->setupRoster();
        [, $other] = $this->unitWithOutlet($owner, 'Other unit', 'Other outlet');
        $this->insertLegacyTemporaryOutletAssignment($owner, $employee, $other, now(), now()->addMonth());
        $this->publishTestSchedule($owner, $other, [[
            'employee_id' => $employee->id,
            'work_date' => '2026-11-10',
            'status' => 'work',
            'shift_template_version_id' => $shift->id,
        ]]);
        $this->saveDraft($owner, $outlet, [[
            'employee_id' => $employee->id,
            'work_date' => '2026-11-10',
            'status' => 'work',
            'shift_template_version_id' => $shift->id,
        ]]);
        $this->expectException(ValidationException::class);
        $this->publishDraft($owner, $outlet);
    }

    public function test_api_authorization_and_scope_prevent_draft_disclosure(): void
    {
        [$user, $owner, $outlet, $employee, , $entries] = $this->setupRoster();
        $url = '/api/v1/management/scheduling/planner/outlets/'.$outlet->id.'/weeks/2026-11-09';
        $this->browserRequest()->getJson($url)->assertUnauthorized();
        $this->loginAs($user, $owner->id);
        $this->browserRequest()->withHeader('Idempotency-Key', 'api-draft')->putJson($url.'/draft', ['expected_version' => 0, 'entries' => $entries, 'reason' => 'API draft'])->assertOk()->assertJsonPath('version', 1);
        $this->browserRequest()->getJson($url)->assertOk()->assertJsonCount(1, 'draft.entries');
        [$employeeUser, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);
        $this->loginAs($employeeUser, $membership->id);
        $this->browserRequest()->getJson($url)->assertForbidden();
        $this->browserRequest()->getJson('/api/v1/management/scheduling/me/week?week_start=2026-11-09')->assertOk()->assertJsonPath('days.0.status', 'unscheduled');
        [$foreign, , $foreignOwner] = $this->tenantWithOwner('Foreign');
        $this->loginAs($foreign, $foreignOwner->id);
        $this->browserRequest()->getJson($url)->assertNotFound();
    }

    public function test_personal_week_returns_parseable_utc_server_time_without_altering_existing_fields(): void
    {
        [, $owner, , $employee] = $this->setupRoster();
        [$employeeUser, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);
        $this->loginAs($employeeUser, $membership->id);

        $this->travelTo(CarbonImmutable::parse('2026-11-11T15:30:45+07:00'));
        $response = $this->browserRequest()->getJson('/api/v1/management/scheduling/me/week?week_start=2026-11-09')->assertOk();

        $serverTime = $response->json('server_time');
        $this->assertIsString($serverTime);
        $parsed = CarbonImmutable::parse($serverTime);
        $this->assertSame(0, $parsed->utcOffset());
        $this->assertSame('2026-11-11T08:30:45+00:00', $parsed->toIso8601String());
        $this->assertSame($serverTime, $parsed->toIso8601String());
        $response->assertJsonPath('week_start', '2026-11-09')->assertJsonCount(7, 'days');
    }

    public function test_published_roster_drives_attendance_and_existing_session_snapshot_survives_republication(): void
    {
        [, $owner, $outlet, $employee, $shift] = $this->setupRoster();
        config(['attendance_evidence.require_personal_photo' => false]);
        [$employeeUser, $membership] = $this->membershipFor($owner, TenantRole::Employee);
        app(TenantMembershipService::class)->linkEmployee($owner, $membership, $employee);
        app(AttendancePolicyService::class)->createOutletVersion($owner, $outlet, '2026-11-02', [
            'attendance_mode' => 'hybrid', 'personal_location_validation' => ['required' => true, 'latitude' => -6.2, 'longitude' => 106.8, 'radius_meters' => 100],
        ], 'Personal attendance fixture');
        $entries = [['employee_id' => $employee->id, 'work_date' => '2026-11-09', 'status' => 'work', 'shift_template_version_id' => $shift->id]];
        $this->saveDraft($owner, $outlet, $entries);
        $published = $this->publishDraft($owner, $outlet);
        $this->travelTo(CarbonImmutable::parse('2026-11-09T08:00:00+07:00'));
        $this->loginAs($employeeUser, $membership->id);
        $location = ['status' => 'provided', 'latitude' => -6.2, 'longitude' => 106.8, 'accuracy_meters' => 10];
        $in = $this->browserRequest()->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/attendance/me/check-in', ['outlet_id' => $outlet->id, 'location' => $location])->assertCreated();
        $session = AttendanceSession::findOrFail($in->json('session.id'));
        $snapshot = $session->schedule_snapshot;
        $this->assertSame($published['published']['revision_id'], $snapshot['provenance']['published_revision_id']);
        $entries[] = ['employee_id' => $employee->id, 'work_date' => '2026-11-10', 'status' => 'rest'];
        $this->saveDraft($owner, $outlet, $entries, 2, 'later-draft');
        $this->publishDraft($owner, $outlet, 3, $published['published']['revision_id'], false, 'later-publish');
        $this->travelTo(CarbonImmutable::parse('2026-11-09T16:00:00+07:00'));
        $this->browserRequest()->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/attendance/me/check-out', ['location' => $location])->assertOk();
        $this->assertSame($snapshot, $session->fresh()->schedule_snapshot);
        $this->assertSame('closed', $session->fresh()->status);
    }

    public function test_cutover_per_outlet_allows_owner_on_next_monday_and_rejects_supervisor_and_non_future_monday(): void
    {
        [$user, $owner, $outlet, , , $entries] = $this->setupRoster();
        [$supervisorUser, $supervisor] = $this->membershipFor($owner, TenantRole::Supervisor);
        app(TenantMembershipService::class)->assignSupervisorOutletScope($owner, $supervisor, $outlet);

        // Current Monday (2026-11-02) cannot activate cutover -> 409.
        $this->saveDraftForWeek($owner, $outlet, '2026-11-02', [[
            'employee_id' => $entries[0]['employee_id'], 'work_date' => '2026-11-08', 'status' => 'rest',
        ]], 0, 'current-week-draft');
        $this->loginAs($user, $owner->id);
        $this->browserRequest()->withHeader('Idempotency-Key', 'cutover-not-next-monday')
            ->postJson('/api/v1/management/scheduling/planner/outlets/'.$outlet->id.'/weeks/2026-11-02/publish', [
                'expected_version' => 1, 'expected_published_revision_id' => null, 'activate_cutover' => true, 'reason' => 'Too early',
            ])->assertConflict();
        $this->assertNull($outlet->fresh()->weekly_planner_start_on);

        // Supervisor cannot activate cutover -> 403.
        $this->saveDraft($supervisor, $outlet, $entries);
        $this->assertTrue(app(WeeklyPlannerService::class)->validate($supervisor, $outlet->id, '2026-11-09', 1)['valid']);
        $this->loginAs($supervisorUser, $supervisor->id);
        $this->browserRequest()->withHeader('Idempotency-Key', 'sup-cutover')
            ->postJson('/api/v1/management/scheduling/planner/outlets/'.$outlet->id.'/weeks/2026-11-09/publish', [
                'expected_version' => 1, 'expected_published_revision_id' => null, 'activate_cutover' => true, 'reason' => 'Supervisor cutover',
            ])->assertForbidden();
        $this->assertNull($outlet->fresh()->weekly_planner_start_on);

        // Owner activates cutover on next Monday -> 200, second activation -> 409.
        $this->loginAs($user, $owner->id);
        $this->browserRequest()->withHeader('Idempotency-Key', 'owner-cutover')
            ->postJson('/api/v1/management/scheduling/planner/outlets/'.$outlet->id.'/weeks/2026-11-09/publish', [
                'expected_version' => 1, 'expected_published_revision_id' => null, 'activate_cutover' => true, 'reason' => 'Owner cutover',
            ])->assertOk()->assertJsonPath('outlet.weekly_planner_start_on', '2026-11-09');
        $this->assertSame('2026-11-09', $outlet->fresh()->weekly_planner_start_on);

        $this->saveDraftForWeek($owner, $outlet, '2026-11-16', [[
            'employee_id' => $entries[0]['employee_id'], 'work_date' => '2026-11-16', 'status' => 'rest',
        ]], 0, 'second-cutover-draft');
        $this->browserRequest()->withHeader('Idempotency-Key', 'second-cutover')
            ->postJson('/api/v1/management/scheduling/planner/outlets/'.$outlet->id.'/weeks/2026-11-16/publish', [
                'expected_version' => 1, 'expected_published_revision_id' => null, 'activate_cutover' => true, 'reason' => 'Second cutover',
            ])->assertConflict();

        // Scoped audit verification for Supervisor publish.
        $this->saveDraft($supervisor, $outlet, $entries, 2, 'sup-republish-draft');
        $this->publishDraft($supervisor, $outlet, 3, $outlet->fresh()->weekly_planner_start_on ? DB::table('schedule_weeks')->where('week_start', '2026-11-09')->value('published_revision_id') : null, activate: false, key: 'sup-publish');
        $this->loginAs($supervisorUser, $supervisor->id);
        // ponytail: MySQL assigns audit timestamps independently of the frozen application clock.
        $auditDate = substr(DB::table('scheduling_change_events')->where('action', 'published')->value('created_at'), 0, 10);
        $audit = $this->browserRequest()->getJson('/api/v1/management/reports/audit?from='.$auditDate.'&to='.$auditDate.'&source=schedule_change')->assertOk();
        $published = collect($audit->json('data'))->firstWhere('action', 'schedule.published');
        $this->assertNotNull($published);
        $this->assertSame($outlet->id, $published['outlet_id']);
        [, $other] = $this->unitWithOutlet($owner, 'Other unit', 'Other outlet');
        $this->expectException(HttpException::class);
        app(WeeklyPlannerService::class)->read($supervisor, $other->id, '2026-11-09');
    }

    public function test_failure_after_pointer_switch_rolls_back_publication_and_cutover(): void
    {
        [, $owner, $outlet, , , $entries] = $this->setupRoster();
        $this->saveDraft($owner, $outlet, $entries);
        $before = DB::table('scheduling_change_events')->count();
        $fail = true;
        DB::listen(function ($query) use (&$fail): void {
            if ($fail && str_starts_with($query->sql, 'insert into `scheduling_operations`')) {
                $fail = false;
                throw new \RuntimeException('Injected transaction failure');
            }
        });
        try {
            $this->publishDraft($owner, $outlet);
            $this->fail('Injected failure must roll back.');
        } catch (\RuntimeException $error) {
            $this->assertSame('Injected transaction failure', $error->getMessage());
            $this->assertNull($outlet->fresh()->weekly_planner_start_on);
            $this->assertNull(DB::table('schedule_weeks')->value('published_revision_id'));
            $this->assertNull(DB::table('schedule_revisions')->value('published_at'));
            $this->assertDatabaseCount('scheduling_change_events', $before);
            $this->assertDatabaseCount('scheduling_operations', 1);
        }
    }

    public function test_published_intervals_remain_frozen_after_calendar_revision(): void
    {
        [, $owner, $outlet, $employee, $shift] = $this->setupRoster();
        $this->saveDraft($owner, $outlet, [['employee_id' => $employee->id, 'work_date' => '2026-11-09', 'status' => 'work', 'shift_template_version_id' => $shift->id]]);
        $this->publishDraft($owner, $outlet);
        $resolver = app(EffectiveScheduleResolver::class);
        $before = $resolver->resolve($owner->tenant_id, $employee->id, '2026-11-09', $outlet->id);
        app(OutletCalendarService::class)->createVersion($owner, $outlet, '2026-11-09', 'Asia/Tokyo', [1, 2, 3, 4, 5, 6, 7], 'Calendar timezone revision');
        $after = $resolver->resolve($owner->tenant_id, $employee->id, '2026-11-09', $outlet->id);
        $this->assertSame($before->scheduledStart, $after->scheduledStart);
        $this->assertSame($before->scheduledEnd, $after->scheduledEnd);
        $this->assertSame('Asia/Jakarta', $after->timezone);
    }

    public function test_monday_date_and_tenant_references_are_validated_without_writes(): void
    {
        [, $owner, $outlet, $employee, , $entries] = $this->setupRoster();
        [, , $foreignOwner] = $this->tenantWithOwner('Foreign roster');
        $foreignEmployee = app(OrganizationService::class)->registerEmployee($foreignOwner, 'Foreign employee');
        foreach ([
            [['employee_id' => $foreignEmployee->id, 'work_date' => '2026-11-09', 'status' => 'rest']],
            [['employee_id' => $employee->id, 'work_date' => '2026-11-16', 'status' => 'rest']],
            [$entries[0], $entries[0]],
            [$entries[0], array_replace($entries[0], ['employee_id' => '0'.$employee->id])],
        ] as $invalid) {
            try {
                $this->saveDraft($owner, $outlet, $invalid);
                $this->fail('Invalid draft must be rejected.');
            } catch (ValidationException) {
                $this->assertDatabaseCount('schedule_weeks', 0);
                $this->assertDatabaseCount('scheduling_operations', 0);
            }
        }
        $this->expectException(ValidationException::class);
        app(WeeklyPlannerService::class)->read($owner, $outlet->id, '2026-11-10');
    }

    public function test_assignment_required_for_rest_drafts_and_touching_published_intervals_are_allowed(): void
    {
        [, $owner, $outlet, $employee] = $this->setupRoster();
        $outsider = app(OrganizationService::class)->registerEmployee($owner, 'Unassigned employee');
        try {
            $this->saveDraft($owner, $outlet, [['employee_id' => $outsider->id, 'work_date' => '2026-11-09', 'status' => 'rest']]);
            $this->fail('Unassigned Employee must be rejected.');
        } catch (ValidationException) {
            $this->assertDatabaseCount('schedule_weeks', 0);
        }
        $night = app(ShiftTemplateService::class)->create($owner, 'Night', '20:00', '04:00', true, '2026-11-02', 'Night shift')->versions->first();
        $morning = app(ShiftTemplateService::class)->create($owner, 'Morning boundary', '04:00', '09:00', false, '2026-11-02', 'Touching shift')->versions->first();
        $this->saveDraft($owner, $outlet, [
            ['employee_id' => $employee->id, 'work_date' => '2026-11-09', 'status' => 'work', 'shift_template_version_id' => $night->id],
            ['employee_id' => $employee->id, 'work_date' => '2026-11-10', 'status' => 'work', 'shift_template_version_id' => $morning->id],
        ]);
        $this->publishDraft($owner, $outlet);
        $this->assertNotNull(DB::table('schedule_weeks')->value('published_revision_id'));
    }

    public function test_min_staff_targets_deficits_checksum_and_no_target_publish(): void
    {
        [$user, $owner, $outlet, $employee, $shift] = $this->setupRoster();
        $secondEmployee = app(OrganizationService::class)->registerEmployee($owner, 'Roster second');
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($owner, $secondEmployee, $outlet, now()->subDay());
        [$supervisorUser, $supervisor] = $this->membershipFor($owner, TenantRole::Supervisor);
        app(TenantMembershipService::class)->assignSupervisorOutletScope($owner, $supervisor, $outlet);

        $url = '/api/v1/management/scheduling/planner/outlets/'.$outlet->id.'/weeks/2026-11-09';
        $minStaffUrl = '/api/v1/management/scheduling/outlets/'.$outlet->id.'/min-staff';

        // Without min_staff: disabled report, null checksum, can publish without checksum; legacy staffing field ignored.
        $this->loginAs($user, $owner->id);
        $draft = $this->browserRequest()->withHeader('Idempotency-Key', 'no-target-draft')
            ->putJson($url.'/draft', [
                'expected_version' => 0,
                'entries' => [['employee_id' => $employee->id, 'work_date' => '2026-11-09', 'status' => 'work', 'shift_template_version_id' => $shift->id]],
                'staffing' => ['morning' => $shift->id],
                'reason' => 'Draft without target',
            ])->assertOk();
        $draft->assertJsonPath('outlet.min_staff', null)
            ->assertJsonPath('staffing_report.enabled', false)
            ->assertJsonPath('staffing_report.checksum', null)
            ->assertJsonPath('staffing_report.deficits', [])
            ->assertJsonMissingPath('planner_settings')
            ->assertJsonMissingPath('draft.staffing');
        $this->assertNull(DB::table('schedule_revisions')->where('id', $draft->json('draft.revision_id'))->value('staffing'));

        $this->browserRequest()->withHeader('Idempotency-Key', 'no-target-publish')
            ->postJson($url.'/publish', [
                'expected_version' => 1, 'expected_published_revision_id' => null, 'reason' => 'Publish with no target',
            ])->assertOk();

        // Supervisor cannot update min-staff -> 403.
        $this->loginAs($supervisorUser, $supervisor->id);
        $this->browserRequest()->putJson($minStaffUrl, [
            'min_staff' => ['1' => 2], 'reason' => 'Supervisor attempt',
        ])->assertForbidden();

        // Owner sets partial min_staff -> 200 and audited.
        $this->loginAs($user, $owner->id);
        $this->browserRequest()->putJson($minStaffUrl, [
            'min_staff' => ['1' => 2, '2' => 0, '3' => null, '5' => 1],
            'reason' => 'Target minimal Senin dan Jumat',
        ])->assertOk()->assertExactJson([
            'outlet_id' => $outlet->id,
            'min_staff' => ['1' => 2, '5' => 1],
        ]);
        $this->assertDatabaseHas('scheduling_change_events', [
            'tenant_id' => $owner->tenant_id,
            'resource_type' => 'outlet_min_staff',
            'resource_id' => $outlet->id,
            'action' => 'updated',
        ]);

        // Draft with 1 worker on Monday -> deficit on Monday & Friday; publish without checksum -> 409, with checksum -> 200.
        $read = $this->browserRequest()->getJson($url)->assertOk();
        $read->assertJsonPath('outlet.min_staff.1', 2)
            ->assertJsonPath('outlet.min_staff.5', 1);
        $draft2 = $this->browserRequest()->withHeader('Idempotency-Key', 'deficit-draft')
            ->putJson($url.'/draft', [
                'expected_version' => 2,
                'entries' => [['employee_id' => $employee->id, 'work_date' => '2026-11-09', 'status' => 'work', 'shift_template_version_id' => $shift->id]],
                'reason' => 'Draft with deficit',
            ])->assertOk();
        $this->assertTrue($draft2->json('staffing_report.enabled'));
        $this->assertCount(2, $draft2->json('staffing_report.deficits'));
        $checksum = $draft2->json('staffing_report.checksum');
        $this->assertNotNull($checksum);

        foreach ([null, str_repeat('0', 64)] as $badChecksum) {
            $this->browserRequest()->withHeader('Idempotency-Key', 'bad-ack-'.($badChecksum ?? 'null'))
                ->postJson($url.'/publish', [
                    'expected_version' => 3,
                    'expected_published_revision_id' => $draft2->json('published.revision_id'),
                    'reason' => 'Missing ack',
                    'warnings_checksum' => $badChecksum,
                ])->assertConflict();
        }

        $this->browserRequest()->withHeader('Idempotency-Key', 'ack-ok')
            ->postJson($url.'/publish', [
                'expected_version' => 3,
                'expected_published_revision_id' => $draft2->json('published.revision_id'),
                'reason' => 'Acknowledge deficit',
                'warnings_checksum' => $checksum,
            ])->assertOk()->assertJsonCount(2, 'published.publication_warnings');

        // Meet target -> publish succeeds without warnings_checksum.
        $this->browserRequest()->withHeader('Idempotency-Key', 'enough-draft')
            ->putJson($url.'/draft', [
                'expected_version' => 4,
                'entries' => [
                    ['employee_id' => $employee->id, 'work_date' => '2026-11-09', 'status' => 'work', 'shift_template_version_id' => $shift->id],
                    ['employee_id' => $secondEmployee->id, 'work_date' => '2026-11-09', 'status' => 'work', 'shift_template_version_id' => $shift->id],
                    ['employee_id' => $employee->id, 'work_date' => '2026-11-13', 'status' => 'work', 'shift_template_version_id' => $shift->id],
                ],
                'reason' => 'Meet all targets',
            ])->assertOk()->assertJsonPath('staffing_report.deficits', []);
        $this->browserRequest()->withHeader('Idempotency-Key', 'enough-publish')
            ->postJson($url.'/publish', [
                'expected_version' => 5,
                'expected_published_revision_id' => DB::table('schedule_weeks')->where('week_start', '2026-11-09')->value('published_revision_id'),
                'reason' => 'Publish complete target',
            ])->assertOk()->assertJsonPath('published.publication_warnings', []);

        // Setting all-zero clears planner_min_staff to null.
        $this->browserRequest()->putJson($minStaffUrl, [
            'min_staff' => ['1' => 0, '5' => 0],
            'reason' => 'Kosongkan target staf',
        ])->assertOk()->assertExactJson([
            'outlet_id' => $outlet->id,
            'min_staff' => null,
        ]);
        $this->assertNull(DB::table('outlets')->where('id', $outlet->id)->value('planner_min_staff'));
    }

    public function test_read_exposes_min_staff_and_mid_week_assigned_dates(): void
    {
        [$user, $owner, $outlet, $employee] = $this->setupRoster();
        $midWeek = app(OrganizationService::class)->registerEmployee($owner, 'Mid-week employee');
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet(
            $owner,
            $midWeek,
            $outlet,
            CarbonImmutable::parse('2026-11-12 00:00:00', 'Asia/Jakarta')->utc(),
        );

        $this->loginAs($user, $owner->id);
        $this->browserRequest()->putJson('/api/v1/management/scheduling/outlets/'.$outlet->id.'/min-staff', [
            'min_staff' => ['1' => 2, '4' => 3],
            'reason' => 'Atur target untuk cek read',
        ])->assertOk();

        $response = $this->browserRequest()
            ->getJson('/api/v1/management/scheduling/planner/outlets/'.$outlet->id.'/weeks/2026-11-09')
            ->assertOk();

        $response->assertJsonPath('outlet.min_staff', ['1' => 2, '4' => 3])
            ->assertJsonMissingPath('planner_settings');

        $employees = collect($response->json('employees'))->keyBy('id');
        $this->assertSame(
            ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15'],
            $employees[$employee->id]['assigned_dates'],
        );
        $this->assertSame(
            ['2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15'],
            $employees[$midWeek->id]['assigned_dates'],
        );
    }

    public function test_health_reports_statuses_unscheduled_employees_sessions_and_supervisor_scope(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-14T08:00:00+07:00'));
        [$user, , $owner] = $this->tenantWithOwner('Health tenant');
        [, $outletA] = $this->unitWithOutlet($owner, 'Unit A', 'Outlet Published Draft');
        [, $outletB] = $this->unitWithOutlet($owner, 'Unit B', 'Outlet Draft Only');
        [, $outletC] = $this->unitWithOutlet($owner, 'Unit C', 'Outlet None');
        $shift = app(ShiftTemplateService::class)->create($owner, 'Pagi', '08:00', '16:00', false, '2026-12-14', 'Health shift')->versions->first();
        $this->travelTo(CarbonImmutable::parse('2026-12-17T10:00:00+07:00')); // Thursday; this_week=2026-12-14, next_week=2026-12-21

        $empScheduled = app(OrganizationService::class)->registerEmployee($owner, 'Alpha Scheduled');
        $empUnscheduled = app(OrganizationService::class)->registerEmployee($owner, 'Beta Missing');
        $empNoneOutlet = app(OrganizationService::class)->registerEmployee($owner, 'Gamma Inactive');
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($owner, $empScheduled, $outletA, CarbonImmutable::parse('2026-12-14 00:00:00', 'Asia/Jakarta')->utc());
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($owner, $empUnscheduled, $outletA, CarbonImmutable::parse('2026-12-18 00:00:00', 'Asia/Jakarta')->utc());
        app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($owner, $empNoneOutlet, $outletC, CarbonImmutable::parse('2026-12-14 00:00:00', 'Asia/Jakarta')->utc());

        // Outlet A: active from 2026-12-14; this_week published_with_draft (only empScheduled scheduled, empUnscheduled missing for 12-18..12-20);
        // next_week published with min_staff=2 -> 1 scheduled => deficit 1/day.
        $thisWeekEntries = [];
        $nextWeekEntries = [];
        for ($offset = 0; $offset < 7; $offset++) {
            $thisWeekEntries[] = [
                'employee_id' => $empScheduled->id,
                'work_date' => CarbonImmutable::parse('2026-12-14')->addDays($offset)->toDateString(),
                'status' => 'work',
                'shift_template_version_id' => $shift->id,
            ];
            $nextWeekEntries[] = [
                'employee_id' => $empScheduled->id,
                'work_date' => CarbonImmutable::parse('2026-12-21')->addDays($offset)->toDateString(),
                'status' => 'work',
                'shift_template_version_id' => $shift->id,
            ];
            $nextWeekEntries[] = [
                'employee_id' => $empUnscheduled->id,
                'work_date' => CarbonImmutable::parse('2026-12-21')->addDays($offset)->toDateString(),
                'status' => 'rest',
            ];
        }
        $this->publishTestSchedule($owner, $outletA, [...$thisWeekEntries, ...$nextWeekEntries], true);
        DB::table('outlets')->where('id', $outletA->id)->update(['planner_min_staff' => json_encode(['1' => 2], JSON_THROW_ON_ERROR)]);
        $planner = app(WeeklyPlannerService::class);
        $currentThisWeek = $planner->read($owner, $outletA->id, '2026-12-14');
        $planner->save($owner, $outletA->id, '2026-12-14', ['expected_version' => $currentThisWeek['version'], 'entries' => $thisWeekEntries, 'reason' => 'Follow-up draft'], 'health-draft-a');

        // Unscheduled sessions in this_week for Outlet A (2 unscheduled, 1 scheduled ignored).
        foreach ([['2026-12-15', 'unscheduled'], ['2026-12-16', 'unscheduled'], ['2026-12-16', 'scheduled'], ['2026-12-08', 'unscheduled']] as [$workDate, $snapStatus]) {
            DB::table('attendance_sessions')->insert([
                'tenant_id' => $owner->tenant_id,
                'employee_id' => $snapStatus === 'scheduled' ? $empScheduled->id : $empUnscheduled->id,
                'outlet_id' => $outletA->id,
                'work_date' => $workDate,
                'status' => 'closed',
                'check_in_at' => $workDate.' 01:00:00',
                'check_out_at' => $workDate.' 09:00:00',
                'schedule_snapshot' => json_encode(['status' => $snapStatus, 'timezone' => 'Asia/Jakarta'], JSON_THROW_ON_ERROR),
                'policy_snapshot' => '{}',
                'assignment_snapshot' => '{}',
                'review_indicators' => '[]',
            ]);
        }

        // Outlet B: draft for this_week and none for next_week, inactive.
        $planner->save($owner, $outletB->id, '2026-12-14', ['expected_version' => 0, 'entries' => [], 'reason' => 'Draft only'], 'health-draft-b');

        // Owner sees all 3 outlets.
        $this->loginAs($user, $owner->id);
        $ownerHealth = $this->browserRequest()->getJson('/api/v1/management/scheduling/health')->assertOk();
        $ownerHealth->assertJsonPath('timezone', 'Asia/Jakarta')->assertJsonCount(3, 'outlets');
        $byOutlet = collect($ownerHealth->json('outlets'))->keyBy('outlet_id');

        $a = $byOutlet[$outletA->id];
        $this->assertTrue($a['active']);
        $this->assertSame('2026-12-14', $a['planner_start_on']);
        $this->assertSame(['week_start' => '2026-12-14', 'status' => 'published_with_draft'], $a['this_week']);
        $this->assertSame('published', $a['next_week']['status']);
        $this->assertSame([['work_date' => '2026-12-21', 'required' => 2, 'assigned' => 1, 'missing' => 1]], $a['next_week']['deficits']);
        $this->assertSame([['employee_id' => $empUnscheduled->id, 'name' => 'Beta Missing', 'dates' => ['2026-12-18', '2026-12-19', '2026-12-20']]], $a['unscheduled_employees']);
        $this->assertSame(2, $a['unscheduled_sessions_this_week']);

        $b = $byOutlet[$outletB->id];
        $this->assertFalse($b['active']);
        $this->assertNull($b['planner_start_on']);
        $this->assertSame('draft', $b['this_week']['status']);
        $this->assertSame('none', $b['next_week']['status']);
        $this->assertSame([], $b['unscheduled_employees']);

        $c = $byOutlet[$outletC->id];
        $this->assertFalse($c['active']);
        $this->assertSame('none', $c['this_week']['status']);
        $this->assertSame([], $c['unscheduled_employees']);

        // Supervisor sees only scoped outlet (Outlet B); Employee receives 403.
        [$supervisorUser, $supervisor] = $this->membershipFor($owner, TenantRole::Supervisor);
        app(TenantMembershipService::class)->assignSupervisorOutletScope($owner, $supervisor, $outletB);
        $this->loginAs($supervisorUser, $supervisor->id);
        $this->browserRequest()->getJson('/api/v1/management/scheduling/health')
            ->assertOk()
            ->assertJsonCount(1, 'outlets')
            ->assertJsonPath('outlets.0.outlet_id', $outletB->id);

        [$employeeUser, $empMembership] = $this->membershipFor($owner, TenantRole::Employee);
        $this->loginAs($employeeUser, $empMembership->id);
        $this->browserRequest()->getJson('/api/v1/management/scheduling/health')->assertForbidden();
    }

    public function test_shift_rename_and_archive_enforce_owner_visibility_and_preserve_snapshots(): void
    {
        [$user, $owner, $outlet, $employee, $shift] = $this->setupRoster();
        [$supervisorUser, $supervisor] = $this->membershipFor($owner, TenantRole::Supervisor);
        app(TenantMembershipService::class)->assignSupervisorOutletScope($owner, $supervisor, $outlet);

        $this->saveDraft($owner, $outlet, [[
            'employee_id' => $employee->id,
            'work_date' => '2026-11-09',
            'status' => 'work',
            'shift_template_version_id' => $shift->id,
        ]]);
        $this->publishDraft($owner, $outlet);
        $templateId = $shift->shift_template_id;

        // Supervisor cannot rename or archive -> 403.
        $this->loginAs($supervisorUser, $supervisor->id);
        $this->browserRequest()->putJson('/api/v1/management/scheduling/shifts/'.$templateId, [
            'name' => 'Nope', 'reason' => 'Supervisor attempt',
        ])->assertForbidden();
        $this->browserRequest()->postJson('/api/v1/management/scheduling/shifts/'.$templateId.'/archive', [
            'reason' => 'Supervisor attempt',
        ])->assertForbidden();

        // Owner renames shift -> 200 and audited.
        $this->loginAs($user, $owner->id);
        $this->browserRequest()->putJson('/api/v1/management/scheduling/shifts/'.$templateId, [
            'name' => 'Shift Buka', 'reason' => 'Penyesuaian nama shift',
        ])->assertOk()->assertJsonPath('shift_template.name', 'Shift Buka')->assertJsonPath('shift_template.archived_at', null);

        // Owner archives shift -> hidden by default, shown with ?include_archived=1, snapshot preserved.
        $this->browserRequest()->postJson('/api/v1/management/scheduling/shifts/'.$templateId.'/archive', [
            'reason' => 'Tidak dipakai lagi',
        ])->assertOk()->assertJsonPath('shift_template.id', $templateId);

        $this->browserRequest()->getJson('/api/v1/management/scheduling/shifts')->assertOk()->assertJsonCount(0, 'shift_templates');
        $this->browserRequest()->getJson('/api/v1/management/scheduling/context')->assertOk()->assertJsonCount(0, 'shift_templates');
        $withArchived = $this->browserRequest()->getJson('/api/v1/management/scheduling/shifts?include_archived=1')
            ->assertOk()
            ->assertJsonCount(1, 'shift_templates');
        $this->assertNotNull($withArchived->json('shift_templates.0.archived_at'));

        $resolved = app(EffectiveScheduleResolver::class)->resolve($owner->tenant_id, $employee->id, '2026-11-09', $outlet->id);
        $this->assertSame('scheduled', $resolved->status);
        $this->assertSame('Day', $resolved->shift['name']);
        $this->assertDatabaseHas('scheduling_change_events', ['resource_type' => 'shift_template', 'resource_id' => $templateId, 'action' => 'renamed']);
        $this->assertDatabaseHas('scheduling_change_events', ['resource_type' => 'shift_template', 'resource_id' => $templateId, 'action' => 'archived']);
    }

    public function test_removed_weekly_rules_and_exceptions_routes_return_404_or_405(): void
    {
        [$user, $owner] = $this->setupRoster();
        $this->loginAs($user, $owner->id);

        foreach (['/api/v1/management/scheduling/weekly-rules', '/api/v1/management/scheduling/exceptions'] as $uri) {
            $status = $this->browserRequest()->postJson($uri, [])->getStatusCode();
            $this->assertContains($status, [404, 405]);
        }
    }

    public function test_old_warning_checksum_is_rejected_after_draft_changes(): void
    {
        [$user, $owner, $outlet, , , $entries] = $this->setupRoster();
        $this->loginAs($user, $owner->id);
        $this->browserRequest()->putJson('/api/v1/management/scheduling/outlets/'.$outlet->id.'/min-staff', [
            'min_staff' => ['1' => 2],
            'reason' => 'Enable target for checksum test',
        ])->assertOk();
        $this->saveDraft($owner, $outlet, $entries);
        $checksum = app(WeeklyPlannerService::class)->validate($owner, $outlet->id, '2026-11-09', 1)['staffing_report']['checksum'];
        $this->saveDraft($owner, $outlet, [], 1, 'changed-draft');
        $this->expectException(HttpException::class);
        app(WeeklyPlannerService::class)->publish($owner, $outlet->id, '2026-11-09', ['expected_version' => 2, 'expected_published_revision_id' => null, 'reason' => 'Old warning list', 'warnings_checksum' => $checksum], 'stale-warning');
    }

    public function test_copy_published_week_creates_only_a_draft_and_preserves_source(): void
    {
        [, $owner, $outlet, $employee, , $entries] = $this->setupRoster();
        $this->saveDraft($owner, $outlet, $entries);
        $published = $this->publishDraft($owner, $outlet, activate: false);
        $service = app(WeeklyPlannerService::class);
        $before = app(EffectiveScheduleResolver::class)->resolve($owner->tenant_id, $employee->id, '2026-11-16', $outlet->id)->toArray();
        $payload = ['expected_version' => 0, 'source_week_start' => '2026-11-09', 'source_revision_id' => $published['published']['revision_id'], 'reason' => 'Copy published week'];
        $copy = $service->copy($owner, $outlet->id, '2026-11-16', $payload, 'copy-week');
        $this->assertEquals($copy, $service->copy($owner, $outlet->id, '2026-11-16', $payload, 'copy-week'));
        $this->assertSame('2026-11-16', $copy['draft']['entries'][0]['work_date']);
        $this->assertNull($copy['published']);
        $this->assertSame($before, app(EffectiveScheduleResolver::class)->resolve($owner->tenant_id, $employee->id, '2026-11-16', $outlet->id)->toArray());
        $this->assertSame($published['published']['revision_id'], $service->read($owner, $outlet->id, '2026-11-09')['published']['revision_id']);
        $this->assertDatabaseCount('schedule_revisions', 2);
        $this->assertSame(1, DB::table('scheduling_change_events')->where('action', 'draft_copied')->count());
        try {
            $service->copy($owner, $outlet->id, '2026-11-23', array_replace($payload, ['source_revision_id' => 999999]), 'stale-copy');
            $this->fail('Stale copy source must be rejected.');
        } catch (HttpException $error) {
            $this->assertSame(409, $error->getStatusCode());
            $this->assertDatabaseCount('schedule_weeks', 2);
        }
    }

    private function saveDraftForWeek($owner, $outlet, string $weekStart, array $entries, int $version = 0, string $key = 'draft'): array
    {
        return app(WeeklyPlannerService::class)->save($owner, $outlet->id, $weekStart, ['expected_version' => $version, 'entries' => $entries, 'reason' => 'Prepare roster'], $key);
    }
}
