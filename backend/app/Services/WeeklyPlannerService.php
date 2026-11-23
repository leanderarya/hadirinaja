<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\EmployeeOutletAssignment;
use App\Models\Outlet;
use App\Models\OutletCalendarVersion;
use App\Models\ShiftTemplateVersion;
use App\Models\Tenant;
use App\Models\TenantMembership;
use App\Support\SchedulingDefaults;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class WeeklyPlannerService
{
    public function __construct(
        private readonly TenantAuthorization $authorization,
        private readonly LocalTimeResolver $localTime,
        private readonly EffectiveScheduleResolver $resolver,
        private readonly SchedulingChangeRecorder $audit,
        private readonly PlannerStaffingService $staffing,
        private readonly PlannerNotificationService $notifications,
        private readonly AttendancePolicyService $policies,
    ) {}

    public function read(TenantMembership $actor, int $outletId, string $start): array
    {
        $outlet = $this->outlet($actor, $outletId);
        $this->monday($start);
        $week = $this->weekQuery($actor->tenant_id, $outletId, $start)->first();

        $result = $this->result($week);
        $timezone = $this->timezone($actor->tenant_id, $outletId, $start);
        $from = CarbonImmutable::parse($start, $timezone)->utc();
        $until = CarbonImmutable::parse($start, $timezone)->addDays(7)->utc();
        $employees = Employee::query()->forTenant($actor->tenant_id)->whereHas('assignments', fn ($query) => $query->where('tenant_id', $actor->tenant_id)->where('outlet_id', $outletId)
            ->where('effective_from', '<', $until)->where('effective_until', '>', $from))->orderBy('name')->get(['id', 'name']);

        return $result + [
            'outlet' => ['id' => $outlet->id, 'name' => $outlet->name, 'weekly_planner_start_on' => $outlet->weekly_planner_start_on],
            'week_start' => $start, 'employees' => $employees->toArray(),
            'planner_settings' => $this->plannerSettings($actor->tenant_id, $start, $outletId),
            'published_weeks' => $this->publishedWeeks($actor->tenant_id, $outletId, $start),
        ];
    }

    public function save(TenantMembership $actor, int $outletId, string $start, array $data, string $key): array
    {
        if (isset($data['reason']) && is_string($data['reason'])) {
            $data['reason'] = trim($data['reason']);
        }
        $data = Validator::make($data, [
            'expected_version' => ['required', 'integer', 'min:0'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
            'staffing' => ['sometimes', 'array:morning,middle,evening'],
            'entries' => ['present', 'array', 'max:3500'],
            'entries.*' => ['required', 'array:employee_id,work_date,status,shift_template_version_id'],
            'entries.*.employee_id' => ['required', 'integer', 'min:1'],
            'entries.*.work_date' => ['required', 'date_format:Y-m-d'],
            'entries.*.status' => ['required', Rule::in(['work', 'rest', 'unscheduled'])],
            'entries.*.shift_template_version_id' => ['nullable', 'integer', 'min:1'],
        ])->validate();

        return $this->mutate($actor, $outletId, $start, $data, $key, 'save', function ($outlet, $week) use ($actor, $start, $data): array {
            $this->version($week, (int) $data['expected_version']);
            $rows = $this->draftRows($actor->tenant_id, $outlet->id, $start, $data['entries']);
            if (! $week) {
                $id = DB::table('schedule_weeks')->insertGetId(['tenant_id' => $actor->tenant_id, 'outlet_id' => $outlet->id, 'week_start' => $start]);
                $week = DB::table('schedule_weeks')->where('id', $id)->first();
            }
            $sourceRevision = $week->draft_revision_id ?? $week->published_revision_id;
            $inherited = $sourceRevision ? DB::table('schedule_revisions')->where('id', $sourceRevision)->value('staffing') : null;
            $configuration = array_key_exists('staffing', $data)
                ? $this->staffing->normalize($actor->tenant_id, $data['staffing'], $this->plannerSettings($actor->tenant_id, $start, $outlet->id))
                : ($inherited ? json_decode($inherited, true, flags: JSON_THROW_ON_ERROR) : null);
            $revisionId = $week->draft_revision_id;
            if (! $revisionId) {
                $revisionId = DB::table('schedule_revisions')->insertGetId([
                    'tenant_id' => $actor->tenant_id, 'week_id' => $week->id,
                    'revision' => (int) DB::table('schedule_revisions')->where('week_id', $week->id)->max('revision') + 1,
                    'base_published_revision_id' => $week->published_revision_id,
                    'actor_membership_id' => $actor->id,
                ]);
            }
            abort_unless(DB::table('schedule_revisions')->where('id', $revisionId)->whereNull('published_at')->exists(), 409, 'Revisi sudah dipublikasikan.');
            DB::table('schedule_revisions')->where('id', $revisionId)->whereNull('published_at')->update(['staffing' => $configuration ? json_encode($configuration, JSON_THROW_ON_ERROR) : null]);
            DB::table('schedule_entries')->where('revision_id', $revisionId)->delete();
            foreach ($rows as $row) {
                DB::table('schedule_entries')->insert($row + ['tenant_id' => $actor->tenant_id, 'revision_id' => $revisionId]);
            }
            DB::table('schedule_weeks')->where('id', $week->id)->update(['draft_revision_id' => $revisionId, 'lock_version' => $week->lock_version + 1]);
            $this->record($actor, $week->id, 'draft_saved', $data['reason'], ['revision_id' => $revisionId, 'base_revision_id' => $week->published_revision_id]);

            return $this->result(DB::table('schedule_weeks')->where('id', $week->id)->first());
        });
    }

    public function validate(TenantMembership $actor, int $outletId, string $start, int $version): array
    {
        return DB::transaction(function () use ($actor, $outletId, $start, $version): array {
            [$outlet, $week] = $this->lock($actor, $outletId, $start);
            $this->version($week, $version);
            $rows = $this->publicationRows($actor, $outlet, $week);

            return ['valid' => true, 'version' => $week->lock_version, 'entry_count' => count($rows), 'staffing_report' => $this->staffingReport($week)];
        });
    }

    public function reviewSaveChanges(TenantMembership $actor, int $outletId, string $start, array $data): array
    {
        $data = $this->candidateData($data, true);
        $this->authorization->requireOwner($actor);
        $outlet = $this->outlet($actor, $outletId);
        $this->monday($start);
        $week = $this->weekQuery($actor->tenant_id, $outletId, $start)->first();
        $this->assertSaveChangesBase($outlet, $week, $start, $data);
        $rows = $this->draftRows($actor->tenant_id, $outletId, $start, $data['entries']);
        $configuration = $this->saveChangesStaffing($actor, $start, $week, $data);
        $report = $this->staffing->report(
            $configuration, $rows, $start, (int) $week->lock_version, null,
            $actor->tenant_id, $this->plannerSettings($actor->tenant_id, $start, $outletId),
        );

        return [
            'valid' => $report['enabled'] && $report['conflicts'] === [],
            'version' => (int) $week->lock_version,
            'published_revision_id' => (int) $week->published_revision_id,
            'staffing_report' => $report,
            'warnings_acknowledgement' => $this->saveChangesAcknowledgement($week, $rows, $configuration, $report, $start),
        ];
    }

    public function saveChanges(TenantMembership $actor, int $outletId, string $start, array $data, string $key): array
    {
        $this->authorization->requireOwner($actor);
        if (isset($data['reason']) && is_string($data['reason'])) {
            $data['reason'] = trim($data['reason']);
        }
        $data = $this->candidateData($data, false);

        return $this->mutate($actor, $outletId, $start, $data, $key, 'save_changes', function ($outlet, $week) use ($actor, $start, $data): array {
            $this->authorization->requireOwner($actor);
            $this->assertSaveChangesBase($outlet, $week, $start, $data);
            $rows = $this->draftRows($actor->tenant_id, $outlet->id, $start, $data['entries']);
            $configuration = $this->saveChangesStaffing($actor, $start, $week, $data);
            $revisionId = DB::table('schedule_revisions')->insertGetId([
                'tenant_id' => $actor->tenant_id, 'week_id' => $week->id,
                'revision' => (int) DB::table('schedule_revisions')->where('week_id', $week->id)->max('revision') + 1,
                'base_published_revision_id' => $week->published_revision_id,
                'actor_membership_id' => $actor->id,
                'staffing' => $configuration ? json_encode($configuration, JSON_THROW_ON_ERROR) : null,
            ]);
            foreach ($rows as $row) {
                DB::table('schedule_entries')->insert($row + ['tenant_id' => $actor->tenant_id, 'revision_id' => $revisionId]);
            }
            $candidate = clone $week;
            $candidate->draft_revision_id = $revisionId;
            $snapshots = $this->publicationRows($actor, $outlet, $candidate);
            $settings = $this->plannerSettings($actor->tenant_id, $start, $outlet->id);
            $report = $this->staffing->report($configuration, $rows, $start, (int) $week->lock_version, null, $actor->tenant_id, $settings);
            abort_unless($report['enabled'], 409, 'Konfigurasikan staffing sebelum menyimpan perubahan.');
            abort_if($report['conflicts'] !== [], 422, 'Kandidat roster memiliki konflik staffing.');
            $acknowledgement = $this->saveChangesAcknowledgement($week, $rows, $configuration, $report, $start);
            abort_if($report['deficits'] !== [] && (! isset($data['warnings_acknowledgement']) || ! hash_equals($acknowledgement, $data['warnings_acknowledgement'])), 409, 'Tinjau dan akui peringatan staffing untuk kandidat dan versi terbaru.');

            foreach ($snapshots as $id => $snapshot) {
                DB::table('schedule_entries')->where('revision_id', $revisionId)->where('id', $id)->update(['schedule_snapshot' => json_encode($snapshot, JSON_THROW_ON_ERROR)]);
            }
            $published = DB::table('schedule_revisions')->where('id', $revisionId)->whereNull('published_at')->update([
                'published_at' => CarbonImmutable::now('UTC'),
                'publication_warnings' => json_encode($report['deficits'], JSON_THROW_ON_ERROR),
            ]);
            abort_unless($published === 1, 409, 'Revisi sudah dipublikasikan.');
            DB::table('schedule_weeks')->where('id', $week->id)->update([
                'published_revision_id' => $revisionId, 'draft_revision_id' => null,
                'lock_version' => $week->lock_version + 1,
            ]);
            $this->notifications->published($actor->tenant_id, $week, $revisionId, 'assignment_changed');
            $this->record($actor, $week->id, 'published_changes_saved', $data['reason'], [
                'previous_revision_id' => $week->published_revision_id, 'revision_id' => $revisionId,
                'understaffing' => $report['deficits'], 'warnings_acknowledgement' => $acknowledgement,
            ]);

            return $this->result(DB::table('schedule_weeks')->where('id', $week->id)->first());
        });
    }

    public function publish(TenantMembership $actor, int $outletId, string $start, array $data, string $key): array
    {
        if (isset($data['reason']) && is_string($data['reason'])) {
            $data['reason'] = trim($data['reason']);
        }
        $data = Validator::make($data, [
            'expected_version' => ['required', 'integer', 'min:1'],
            'expected_published_revision_id' => ['present', 'nullable', 'integer', 'min:1'],
            'activate_cutover' => ['sometimes', 'boolean'],
            'warnings_checksum' => ['sometimes', 'nullable', 'string', 'size:64'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
        ])->validate();

        return $this->mutate($actor, $outletId, $start, $data, $key, 'publish', function ($outlet, $week) use ($actor, $start, $data): array {
            $this->version($week, (int) $data['expected_version']);
            abort_unless($week && $week->published_revision_id == $data['expected_published_revision_id'], 409, 'Revisi dasar berubah.');
            if ($data['activate_cutover'] ?? false) {
                $this->authorization->requireOwner($actor);
                $timezone = $this->timezone($actor->tenant_id, $outlet->id, $start);
                abort_if($outlet->weekly_planner_start_on !== null || $start <= CarbonImmutable::today($timezone)->toDateString(), 409, 'Cutover harus pada Senin mendatang dan belum pernah diaktifkan.');
            }
            $rows = $this->publicationRows($actor, $outlet, $week);
            $staffing = $this->staffingReport($week);
            abort_if($staffing['deficits'] !== [] && (! isset($data['warnings_checksum']) || ! hash_equals($staffing['checksum'], $data['warnings_checksum'])), 409, 'Tinjau dan akui peringatan kekurangan staf pada versi terbaru.');
            foreach ($rows as $id => $snapshot) {
                DB::table('schedule_entries')->where('revision_id', $week->draft_revision_id)->where('id', $id)->update(['schedule_snapshot' => json_encode($snapshot, JSON_THROW_ON_ERROR)]);
            }
            $updated = DB::table('schedule_revisions')->where('id', $week->draft_revision_id)->whereNull('published_at')->update(['published_at' => CarbonImmutable::now('UTC'), 'publication_warnings' => json_encode($staffing['deficits'], JSON_THROW_ON_ERROR)]);
            abort_unless($updated === 1, 409, 'Revisi sudah dipublikasikan.');
            DB::table('schedule_weeks')->where('id', $week->id)->update([
                'published_revision_id' => $week->draft_revision_id, 'draft_revision_id' => null, 'lock_version' => $week->lock_version + 1,
            ]);
            if ($data['activate_cutover'] ?? false) {
                DB::table('outlets')->where('id', $outlet->id)->where('tenant_id', $actor->tenant_id)->update(['weekly_planner_start_on' => $start]);
                $this->record($actor, $week->id, 'cutover_activated', $data['reason'], ['start_on' => $start]);
            }
            $this->notifications->published($actor->tenant_id, $week, $week->draft_revision_id, $week->published_revision_id ? 'assignment_changed' : 'schedule_published');
            $this->record($actor, $week->id, 'published', $data['reason'], ['revision_id' => $week->draft_revision_id, 'previous_revision_id' => $week->published_revision_id, 'understaffing' => $staffing['deficits'], 'warnings_checksum' => $staffing['checksum']]);

            return $this->result(DB::table('schedule_weeks')->where('id', $week->id)->first());
        });
    }

    public function copy(TenantMembership $actor, int $outletId, string $start, array $data, string $key): array
    {
        $data = Validator::make($data, [
            'source_week_start' => ['required', 'date_format:Y-m-d'],
            'source_revision_id' => ['required', 'integer', 'min:1'],
            'expected_version' => ['required', 'integer', 'min:0'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
            'staffing' => ['sometimes', 'array:morning,middle,evening'],
        ])->validate();

        return $this->mutate($actor, $outletId, $start, $data, $key, 'copy', function ($outlet, $week) use ($actor, $outletId, $start, $data, $key): array {
            $this->version($week, (int) $data['expected_version']);
            $this->monday($data['source_week_start']);
            $expectedSourceStart = CarbonImmutable::parse($start)->subWeek()->toDateString();
            abort_unless(
                $data['source_week_start'] === $expectedSourceStart,
                409,
                'Minggu sumber harus minggu sebelumnya: '.$expectedSourceStart.'.',
            );
            $source = $this->weekQuery($actor->tenant_id, $outletId, $expectedSourceStart)->lockForUpdate()->first();
            abort_unless($source && $source->published_revision_id === (int) $data['source_revision_id'], 409, 'Revisi sumber berubah atau tidak tersedia.');
            $sourceData = $this->result($source)['published'];
            $entries = array_map(function ($entry) use ($start, $data): array {
                $offset = (int) CarbonImmutable::parse($data['source_week_start'])->diffInDays(CarbonImmutable::parse($entry['work_date']));
                $entry['work_date'] = CarbonImmutable::parse($start)->addDays($offset)->toDateString();

                return $entry;
            }, $sourceData['entries']);
            $payload = ['expected_version' => $data['expected_version'], 'reason' => $data['reason'], 'entries' => $entries];
            if ($configuration = ($data['staffing'] ?? $sourceData['staffing'])) {
                $payload['staffing'] = $configuration;
            }
            // The nested save shares this transaction; a copy is a draft, never a publication.
            $result = $this->save($actor, $outletId, $start, $payload, 'copy-save:'.substr(hash('sha256', $key), 0, 64));
            $this->record($actor, $result['week_id'], 'draft_copied', $data['reason'], ['source_week_start' => $data['source_week_start'], 'source_revision_id' => $data['source_revision_id']]);

            return $result;
        });
    }

    public function previewCopy(TenantMembership $actor, int $outletId, string $start): array
    {
        $outlet = $this->outlet($actor, $outletId);
        $this->monday($start);
        $sourceStart = CarbonImmutable::parse($start)->subWeek()->toDateString();
        $destination = $this->weekQuery($actor->tenant_id, $outletId, $start)->first();
        $source = $this->weekQuery($actor->tenant_id, $outletId, $sourceStart)->first();

        if (! $source?->published_revision_id) {
            return [
                'available' => false, 'source_week_start' => $sourceStart,
                'source_revision_id' => null, 'candidate_entries' => [],
                'can_copy' => false,
                'conflicts' => [['code' => 'prior_published_revision_unavailable', 'message' => 'Minggu sebelumnya belum memiliki roster published.']],
                'destination_draft_exists' => (bool) $destination?->draft_revision_id,
            ];
        }

        $sourceResult = $this->result($source)['published'];
        $entries = array_map(function (array $entry) use ($sourceStart, $start): array {
            $offset = (int) CarbonImmutable::parse($sourceStart)->diffInDays(CarbonImmutable::parse($entry['work_date']));
            $entry['work_date'] = CarbonImmutable::parse($start)->addDays($offset)->toDateString();

            return $entry;
        }, $sourceResult['entries']);
        $conflicts = [];
        if ($destination?->draft_revision_id) {
            $conflicts[] = ['code' => 'destination_draft_exists', 'message' => 'Selesaikan draf tujuan sebelum menyalin roster.'];
        }

        try {
            $this->draftRows($actor->tenant_id, $outletId, $start, $entries);
        } catch (ValidationException $error) {
            $conflicts[] = ['code' => 'candidate_entries_invalid', 'message' => $error->errors()['entries'][0] ?? 'Entri kandidat tidak valid pada minggu tujuan.'];
        }

        $settings = $this->plannerSettings($actor->tenant_id, $start, $outletId);
        $previewRows = [];
        $previewEntries = collect();
        foreach ($entries as $index => $entry) {
            $entryId = $index + 1;
            $previewEntry = (object) ['id' => $entryId, 'employee_id' => $entry['employee_id'], 'work_date' => $entry['work_date']];
            $previewEntries->push($previewEntry);
            $previewRows[$entryId] = ['status' => $entry['status'], 'scheduled_start' => null, 'scheduled_end' => null];
            if ($entry['status'] !== 'work') {
                continue;
            }
            $shift = ShiftTemplateVersion::query()->forTenant($actor->tenant_id)->find($entry['shift_template_version_id']);
            if (! $shift || $shift->effective_from->toDateString() > $entry['work_date']) {
                $conflicts[] = ['code' => 'shift_not_effective', 'work_date' => $entry['work_date'], 'employee_id' => $entry['employee_id'], 'message' => 'Versi shift belum berlaku pada tanggal tujuan.'];
            } elseif ($message = $this->weekendShiftConflict($shift, $entry['work_date'], $settings)) {
                $conflicts[] = ['code' => 'shift_not_allowed_by_effective_weekend_profile', 'work_date' => $entry['work_date'], 'employee_id' => $entry['employee_id'], 'message' => $message];
            }
            if ($shift) {
                $timezone = $this->timezone($actor->tenant_id, $outletId, $entry['work_date']);
                $interval = $this->shiftInterval($entry['work_date'], $timezone, $shift);
                $previewRows[$entryId]['scheduled_start'] = $interval['start']->format(DATE_ATOM);
                $previewRows[$entryId]['scheduled_end'] = $interval['end']->format(DATE_ATOM);
            }
        }
        if (! collect($conflicts)->contains(fn ($conflict) => $conflict['code'] === 'candidate_entries_invalid')) {
            try {
                $this->conflicts($actor->tenant_id, $outletId, $start, $previewEntries, $previewRows);
            } catch (ValidationException $error) {
                $conflicts[] = ['code' => 'active_schedule_overlap', 'message' => $error->errors()['entries'][0] ?? 'Jadwal bertabrakan dengan shift aktif.'];
            }
        }

        $staffing = $sourceResult['staffing'] ?? null;
        if ($staffing !== null) {
            try {
                $this->staffing->normalize($actor->tenant_id, $staffing, $settings);
            } catch (ValidationException $error) {
                $conflicts[] = ['code' => 'staffing_configuration_conflict', 'message' => $error->errors()['staffing.morning'][0] ?? $error->errors()['staffing.middle'][0] ?? $error->errors()['staffing.evening'][0] ?? 'Konfigurasi staffing sumber tidak sesuai kebijakan efektif.'];
            }
        }
        $report = $this->staffing->report(
            $staffing, $entries, $start, (int) ($destination->lock_version ?? 0), null,
            $actor->tenant_id, $settings,
        );
        foreach ($report['conflicts'] as $message) {
            $conflicts[] = ['code' => 'staffing_conflict', 'message' => $message];
        }
        foreach ($report['deficits'] as $deficit) {
            $conflicts[] = ['code' => 'staffing_deficit'] + $deficit + ['message' => 'Kebutuhan staffing belum terpenuhi.'];
        }

        return [
            'available' => true, 'source_week_start' => $sourceStart,
            'source_revision_id' => $source->published_revision_id,
            'destination_week_start' => $start,
            'destination_draft_exists' => (bool) $destination?->draft_revision_id,
            'can_copy' => ! collect($conflicts)->contains(fn ($conflict) => in_array($conflict['code'], [
                'destination_draft_exists', 'candidate_entries_invalid', 'shift_not_effective',
                'shift_not_allowed_by_effective_weekend_profile', 'active_schedule_overlap',
                'staffing_conflict', 'staffing_configuration_conflict',
            ], true)),
            'candidate_entries' => $entries, 'conflicts' => array_values($conflicts),
            'staffing_report' => $report,
        ];
    }

    /** Called only by ShiftChangeService inside its tenant/outlet/employee/week lock transaction. */
    public function publishEmployeeChange(TenantMembership $actor, Outlet $outlet, array $weeks, array $changes, string $reason, int $requestId): array
    {
        abort_unless(DB::transactionLevel() > 0, 500);
        $prepared = [];
        foreach ($weeks as $week) {
            // ponytail: A published change must not strand an existing Supervisor draft on an unrecoverable old base.
            abort_if($week->draft_revision_id !== null, 409, 'Selesaikan draf roster sebelum menerima perubahan shift.');
            $prior = DB::table('schedule_revisions')->where('id', $week->published_revision_id)->first();
            $revision = DB::table('schedule_revisions')->insertGetId([
                'tenant_id' => $actor->tenant_id, 'week_id' => $week->id,
                'revision' => (int) DB::table('schedule_revisions')->where('week_id', $week->id)->max('revision') + 1,
                'base_published_revision_id' => $week->published_revision_id, 'actor_membership_id' => $actor->id, 'staffing' => $prior->staffing,
            ]);
            $entries = DB::table('schedule_entries')->where('revision_id', $week->published_revision_id)->get();
            $keyed = [];
            foreach ($entries as $entry) {
                $keyed[$entry->employee_id.'|'.$entry->work_date] = ['employee_id' => $entry->employee_id, 'work_date' => $entry->work_date, 'status' => $entry->status, 'shift_template_version_id' => $entry->shift_template_version_id];
            }
            foreach ($changes as $change) {
                if ($change['work_date'] >= $week->week_start && $change['work_date'] < CarbonImmutable::parse($week->week_start)->addWeek()->toDateString()) {
                    $keyed[$change['employee_id'].'|'.$change['work_date']] = $change;
                }
            }
            foreach ($this->draftRows($actor->tenant_id, $outlet->id, $week->week_start, array_values($keyed)) as $row) {
                DB::table('schedule_entries')->insert($row + ['tenant_id' => $actor->tenant_id, 'revision_id' => $revision]);
            }
            $candidate = clone $week;
            $candidate->draft_revision_id = $revision;
            $rows = $this->publicationRows($actor, $outlet, $candidate, false);
            foreach ($rows as $id => $snapshot) {
                DB::table('schedule_entries')->where('id', $id)->update(['schedule_snapshot' => json_encode($snapshot, JSON_THROW_ON_ERROR)]);
            }
            $report = $this->staffingReport($candidate);
            DB::table('schedule_revisions')->where('id', $revision)->update(['published_at' => CarbonImmutable::now('UTC'), 'publication_warnings' => json_encode($report['deficits'], JSON_THROW_ON_ERROR)]);
            DB::table('schedule_weeks')->where('id', $week->id)->update(['published_revision_id' => $revision, 'lock_version' => $week->lock_version + 1]);
            $prepared[] = ['week' => $week, 'revision' => $revision, 'rows' => $rows];
        }
        // All affected weeks must be visible together when checking adjacent/midnight intervals.
        foreach ($prepared as $item) {
            $entries = DB::table('schedule_entries')->where('revision_id', $item['revision'])->get();
            $this->conflicts($actor->tenant_id, $outlet->id, $item['week']->week_start, $entries, $item['rows']);
            $this->notifications->published($actor->tenant_id, $item['week'], $item['revision'], 'assignment_changed');
            $this->record($actor, $item['week']->id, 'employee_shift_changed', $reason, ['request_id' => $requestId, 'revision_id' => $item['revision'], 'previous_revision_id' => $item['week']->published_revision_id]);
        }

        return array_map(fn ($item) => ['week_id' => $item['week']->id, 'revision_id' => $item['revision']], $prepared);
    }

    private function shiftInterval(string $date, string $timezone, ShiftTemplateVersion $shift): array
    {
        $endDate = $shift->crosses_midnight ? CarbonImmutable::parse($date)->addDay()->toDateString() : $date;

        return [
            'start' => $this->localTime->instant($date, $shift->start_time, $timezone),
            'end' => $this->localTime->instant($endDate, $shift->end_time, $timezone),
        ];
    }

    private function weekendShiftConflict(ShiftTemplateVersion $shift, string $date, array $settings): ?string
    {
        if (($settings['outlet_shifts'] ?? []) !== []) {
            $weekday = CarbonImmutable::parse($date)->isoWeekday();
            foreach ($settings['outlet_shifts'][$weekday] ?? [] as $patternShift) {
                if ((int) $patternShift['version_id'] === (int) $shift->id) {
                    return null;
                }
            }

            return 'Shift tidak termasuk pola outlet untuk hari ini.';
        }
        if (! $this->staffing->isWeekend($date, $settings)) {
            return null;
        }
        $times = [$shift->start_time, $shift->end_time];
        $disallowed = $settings['custom']
            ? ($shift->crosses_midnight || ! in_array($times, [$settings['weekday_shifts']['morning'], $settings['weekend_evening']], true))
            : $times === $settings['weekday_shifts']['middle'];
        if (! $disallowed) {
            return null;
        }

        return $settings['custom']
            ? 'Gunakan shift pagi atau sore akhir pekan pada Jumat sampai Minggu.'
            : 'Shift tengah tidak diperbolehkan pada akhir pekan.';
    }

    private function candidateData(array $data, bool $review): array
    {
        if (isset($data['reason']) && is_string($data['reason'])) {
            $data['reason'] = trim($data['reason']);
        }
        $rules = [
            'expected_version' => ['required', 'integer', 'min:1'],
            'expected_published_revision_id' => ['required', 'integer', 'min:1'],
            'staffing' => ['sometimes', 'array:morning,middle,evening'],
            'entries' => ['present', 'array', 'max:3500'],
            'entries.*' => ['required', 'array:employee_id,work_date,status,shift_template_version_id'],
            'entries.*.employee_id' => ['required', 'integer', 'min:1'],
            'entries.*.work_date' => ['required', 'date_format:Y-m-d'],
            'entries.*.status' => ['required', Rule::in(['work', 'rest', 'unscheduled'])],
            'entries.*.shift_template_version_id' => ['nullable', 'integer', 'min:1'],
        ];
        if ($review) {
            $rules['reason'] = ['sometimes', 'string', 'min:3', 'max:1000'];
        } else {
            $rules['reason'] = ['required', 'string', 'min:3', 'max:1000'];
            $rules['warnings_acknowledgement'] = ['sometimes', 'nullable', 'string', 'size:64'];
        }

        return Validator::make($data, $rules)->validate();
    }

    private function assertSaveChangesBase(Outlet $outlet, ?object $week, string $start, array $data): void
    {
        $this->version($week, (int) $data['expected_version']);
        abort_unless($week && $week->published_revision_id == $data['expected_published_revision_id'], 409, 'Revisi dasar berubah.');
        abort_unless($outlet->weekly_planner_start_on !== null && $outlet->weekly_planner_start_on <= $start, 409, 'Save Changes hanya tersedia untuk minggu yang sudah cut-over.');
        abort_if($week->draft_revision_id !== null, 409, 'Selesaikan draf roster sebelum menyimpan perubahan published.');
    }

    private function saveChangesStaffing(TenantMembership $actor, string $start, object $week, array $data): ?array
    {
        $settings = $this->plannerSettings($actor->tenant_id, $start, $week->outlet_id);
        $encoded = array_key_exists('staffing', $data)
            ? null
            : DB::table('schedule_revisions')->where('id', $week->published_revision_id)->value('staffing');
        $configuration = array_key_exists('staffing', $data)
            ? $data['staffing']
            : ($encoded ? json_decode($encoded, true, flags: JSON_THROW_ON_ERROR) : null);

        return $configuration ? $this->staffing->normalize($actor->tenant_id, $configuration, $settings) : null;
    }

    private function saveChangesAcknowledgement(object $week, array $entries, ?array $staffing, array $report, string $start): string
    {
        usort($entries, fn ($a, $b) => [$a['employee_id'], $a['work_date']] <=> [$b['employee_id'], $b['work_date']]);

        return hash('sha256', json_encode($this->canonical([
            'report' => $report['checksum'], 'tenant_id' => $week->tenant_id,
            'outlet_id' => $week->outlet_id, 'week_start' => $start,
            'base_published_revision_id' => $week->published_revision_id,
            'version' => (int) $week->lock_version, 'entries' => $entries,
            'staffing' => $staffing, 'effective_settings' => $this->plannerSettings($week->tenant_id, $start, $week->outlet_id),
        ]), JSON_THROW_ON_ERROR));
    }

    private function publishedWeeks(int $tenant, int $outlet, string $start): array
    {
        return DB::table('schedule_weeks')->where('tenant_id', $tenant)->where('outlet_id', $outlet)->where('week_start', '<', $start)
            ->whereNotNull('published_revision_id')->orderByDesc('week_start')->limit(12)->get(['week_start', 'published_revision_id'])->toArray();
    }

    private function staffingReport(object $week): array
    {
        $revisionId = $week->draft_revision_id ?? $week->published_revision_id;
        $configuration = $revisionId ? DB::table('schedule_revisions')->where('id', $revisionId)->value('staffing') : null;
        $entries = $revisionId ? DB::table('schedule_entries')->where('revision_id', $revisionId)->orderBy('employee_id')->orderBy('work_date')
            ->get(['employee_id', 'work_date', 'status', 'shift_template_version_id'])->map(fn ($entry) => (array) $entry)->all() : [];

        return $this->staffing->report($configuration ? json_decode($configuration, true, flags: JSON_THROW_ON_ERROR) : null, $entries, $week->week_start, $week->lock_version, $revisionId,
            $week->tenant_id, $this->plannerSettings($week->tenant_id, $week->week_start, $week->outlet_id));
    }

    private function plannerSettings(int $tenantId, string $weekStart, ?int $outletId = null): array
    {
        $weekEnd = CarbonImmutable::parse($weekStart)->addDays(6)->toDateString();

        $settings = $this->staffing->settings($this->policies->effective($tenantId, null, $weekEnd)['configuration'] ?? []);
        if ($outletId !== null) {
            $settings['outlet_shifts'] = DB::table('outlet_shift_patterns as patterns')
                ->join('shift_template_versions as versions', function ($join): void {
                    $join->on('versions.id', '=', 'patterns.shift_template_version_id')->on('versions.tenant_id', '=', 'patterns.tenant_id');
                })->join('shift_templates as templates', function ($join): void {
                    $join->on('templates.id', '=', 'versions.shift_template_id')->on('templates.tenant_id', '=', 'versions.tenant_id');
                })->where('patterns.tenant_id', $tenantId)->where('patterns.outlet_id', $outletId)
                ->get(['patterns.weekday', 'patterns.target', 'versions.id as version_id', 'versions.start_time', 'versions.end_time', 'versions.crosses_midnight', 'templates.name', 'templates.id as template_id'])
                ->groupBy('weekday')->map(fn ($rows): array => $rows->map(fn ($row): array => (array) $row)->all())->all();
        }
        return $settings;
    }

    private function mutate(TenantMembership $actor, int $outletId, string $start, array $data, string $key, string $operation, callable $write): array
    {
        Validator::make(['key' => $key], ['key' => ['required', 'string', 'max:100', 'regex:/^[A-Za-z0-9._:-]+$/']])->validate();

        return DB::transaction(function () use ($actor, $outletId, $start, $data, $key, $operation, $write): array {
            [$outlet, $week] = $this->lock($actor, $outletId, $start);
            $hash = hash('sha256', json_encode($this->canonical([$operation, $outletId, $start, $data]), JSON_THROW_ON_ERROR));
            $query = DB::table('scheduling_operations')->where('tenant_id', $actor->tenant_id)->where('actor_membership_id', $actor->id)->where('idempotency_key', $key);
            if ($prior = $query->first()) {
                abort_unless(hash_equals($prior->request_hash, $hash), 409, 'Kunci idempotensi sudah digunakan dengan payload berbeda.');

                return json_decode($prior->response, true, flags: JSON_THROW_ON_ERROR);
            }
            $result = $write($outlet, $week);
            DB::table('scheduling_operations')->insert([
                'tenant_id' => $actor->tenant_id, 'actor_membership_id' => $actor->id, 'idempotency_key' => $key,
                'request_hash' => $hash, 'response' => json_encode($result, JSON_THROW_ON_ERROR),
            ]);

            return $result;
        }, attempts: 3);
    }

    private function lock(TenantMembership $actor, int $outletId, string $start): array
    {
        $this->monday($start);
        Tenant::query()->whereKey($actor->tenant_id)->lockForUpdate()->firstOrFail();
        $outlet = $this->outlet($actor, $outletId, true);
        // ponytail: Include removed roster members; check-in uses this same Employee lock.
        Employee::query()->forTenant($actor->tenant_id)->orderBy('id')->lockForUpdate()->get();
        $week = $this->weekQuery($actor->tenant_id, $outletId, $start)->lockForUpdate()->first();

        return [$outlet, $week];
    }

    private function outlet(TenantMembership $actor, int $id, bool $lock = false): Outlet
    {
        $query = Outlet::query()->forTenant($actor->tenant_id)->whereKey($id);
        $outlet = ($lock ? $query->lockForUpdate() : $query)->first();
        abort_unless($outlet, 404);
        abort_unless($this->authorization->canManageOutlet($actor, $outlet), 403);

        return $outlet;
    }

    private function monday(string $start): void
    {
        Validator::make(['week_start' => $start], ['week_start' => ['required', 'date_format:Y-m-d']])->validate();
        if (CarbonImmutable::parse($start)->isoWeekday() !== 1) {
            throw ValidationException::withMessages(['week_start' => 'Minggu roster harus dimulai pada Senin.']);
        }
    }

    private function weekQuery(int $tenant, int $outlet, string $start)
    {
        return DB::table('schedule_weeks')->where('tenant_id', $tenant)->where('outlet_id', $outlet)->where('week_start', $start);
    }

    private function version(?object $week, int $expected): void
    {
        abort_unless((int) ($week?->lock_version ?? 0) === $expected, 409, 'Versi roster berubah. Muat ulang data.');
    }

    private function result(?object $week): array
    {
        if (! $week) {
            return ['version' => 0, 'draft' => null, 'published' => null];
        }
        $result = ['week_id' => $week->id, 'week_start' => $week->week_start, 'version' => $week->lock_version];
        foreach (['draft', 'published'] as $kind) {
            $id = $week->{$kind.'_revision_id'};
            $revision = $id ? DB::table('schedule_revisions')->where('id', $id)->first() : null;
            $result[$kind] = $id ? [
                'staffing' => $revision->staffing ? json_decode($revision->staffing, true, flags: JSON_THROW_ON_ERROR) : null,
                'publication_warnings' => $revision->publication_warnings ? json_decode($revision->publication_warnings, true, flags: JSON_THROW_ON_ERROR) : [],
                'revision_id' => $id,
                'entries' => DB::table('schedule_entries')->where('tenant_id', $week->tenant_id)->where('revision_id', $id)
                    ->orderBy('employee_id')->orderBy('work_date')->get()->map(fn ($row) => [
                        'employee_id' => $row->employee_id, 'work_date' => $row->work_date, 'status' => $row->status,
                        'shift_template_version_id' => $row->shift_template_version_id,
                    ])->all(),
            ] : null;
        }

        $result['staffing_report'] = $this->staffingReport($week);

        return $result;
    }

    private function draftRows(int $tenant, int $outletId, string $start, array $entries): array
    {
        $rows = [];
        $end = CarbonImmutable::parse($start)->addDays(7)->toDateString();
        foreach ($entries as $entry) {
            $entry['employee_id'] = (int) $entry['employee_id'];
            $employee = Employee::query()->forTenant($tenant)->whereKey($entry['employee_id'])->exists();
            $shiftId = isset($entry['shift_template_version_id']) ? (int) $entry['shift_template_version_id'] : null;
            $shift = $shiftId ? ShiftTemplateVersion::query()->forTenant($tenant)->whereKey($shiftId)->exists() : false;
            $timezone = $this->timezone($tenant, $outletId, $entry['work_date']);
            $dayStart = $this->localTime->instant($entry['work_date'], '00:00:00', $timezone);
            $dayEnd = $this->localTime->instant(CarbonImmutable::parse($entry['work_date'])->addDay()->toDateString(), '00:00:00', $timezone);
            $assigned = EmployeeOutletAssignment::query()->forTenant($tenant)->where('employee_id', $entry['employee_id'])->where('outlet_id', $outletId)
                ->where('effective_from', '<', $dayEnd->setTimezone(new \DateTimeZone('UTC')))->where('effective_until', '>', $dayStart->setTimezone(new \DateTimeZone('UTC')))->exists();
            $key = $entry['employee_id'].'|'.$entry['work_date'];
            if (! $employee || ! $assigned || $entry['work_date'] < $start || $entry['work_date'] >= $end || isset($rows[$key])
                || ($entry['status'] === 'work' ? ! $shift : $shiftId !== null)) {
                throw ValidationException::withMessages(['entries' => 'Karyawan, tanggal, shift, atau duplikasi entri tidak valid.']);
            }
            $rows[$key] = ['employee_id' => $entry['employee_id'], 'work_date' => $entry['work_date'], 'status' => $entry['status'], 'shift_template_version_id' => $shiftId];
        }

        return array_values($rows);
    }

    private function publicationRows(TenantMembership $actor, Outlet $outlet, ?object $week, bool $checkConflicts = true): array
    {
        abort_unless($week?->draft_revision_id, 409, 'Draf belum tersedia.');
        $revision = DB::table('schedule_revisions')->where('id', $week->draft_revision_id)->whereNull('published_at')->first();
        abort_unless($revision && $revision->base_published_revision_id == $week->published_revision_id, 409, 'Draf memakai revisi dasar lama.');
        $entries = DB::table('schedule_entries')->where('revision_id', $revision->id)->get();
        $prior = DB::table('schedule_entries')->where('revision_id', $week->published_revision_id)->get()->keyBy(fn ($row) => $row->employee_id.'|'.$row->work_date);
        $now = CarbonImmutable::now('UTC');
        $settings = $this->plannerSettings($actor->tenant_id, $week->week_start, $outlet->id);
        $rows = [];
        foreach ($entries as $entry) {
            $timezone = $this->timezone($actor->tenant_id, $outlet->id, $entry->work_date);
            $old = $prior->get($entry->employee_id.'|'.$entry->work_date);
            $snapshot = $old?->schedule_snapshot ? json_decode($old->schedule_snapshot, true, flags: JSON_THROW_ON_ERROR) : null;
            $started = $entry->work_date < $now->setTimezone($timezone)->toDateString()
                || ($snapshot && $snapshot['scheduled_start'] && CarbonImmutable::parse($snapshot['scheduled_start'])->lessThanOrEqualTo($now));
            if ($started) {
                abort_unless($old && $old->status === $entry->status && $old->shift_template_version_id == $entry->shift_template_version_id, 409, 'Jadwal yang telah dimulai tidak boleh diubah.');
                $rows[$entry->id] = $snapshot;

                continue;
            }
            $shift = $entry->shift_template_version_id ? ShiftTemplateVersion::query()->forTenant($actor->tenant_id)->with('template')->find($entry->shift_template_version_id) : null;
            $start = $end = null;
            if ($entry->status !== 'work') {
                $dayStart = $this->localTime->instant($entry->work_date, '00:00:00', $timezone);
                $dayEnd = $this->localTime->instant(CarbonImmutable::parse($entry->work_date)->addDay()->toDateString(), '00:00:00', $timezone);
                $assigned = EmployeeOutletAssignment::query()->forTenant($actor->tenant_id)->where('employee_id', $entry->employee_id)->where('outlet_id', $outlet->id)
                    ->where('effective_from', '<', $dayEnd->setTimezone(new \DateTimeZone('UTC')))->where('effective_until', '>', $dayStart->setTimezone(new \DateTimeZone('UTC')))->exists();
                if (! $assigned) {
                    throw ValidationException::withMessages(['entries' => 'Karyawan tidak memiliki penugasan Outlet pada tanggal ini.']);
                }
            }
            if ($entry->status === 'work') {
                if (! $shift || $shift->effective_from->toDateString() > $entry->work_date) {
                    throw ValidationException::withMessages(['entries' => 'Versi shift belum berlaku.']);
                }
                if ($message = $this->weekendShiftConflict($shift, $entry->work_date, $settings)) {
                    throw ValidationException::withMessages(['entries' => $message]);
                }
                $interval = $this->shiftInterval($entry->work_date, $timezone, $shift);
                $start = $interval['start'];
                $end = $interval['end'];
                $assigned = EmployeeOutletAssignment::query()->forTenant($actor->tenant_id)->where('employee_id', $entry->employee_id)->where('outlet_id', $outlet->id)
                    ->where('effective_from', '<=', $start->setTimezone(new \DateTimeZone('UTC')))->where('effective_until', '>=', $end->setTimezone(new \DateTimeZone('UTC')))->exists();
                if (! $assigned || $end <= $start || CarbonImmutable::instance($start)->lessThanOrEqualTo($now)) {
                    throw ValidationException::withMessages(['entries' => 'Penugasan atau interval shift tidak valid atau shift sudah dimulai.']);
                }
            }
            $rows[$entry->id] = [
                'timezone' => $timezone, 'status' => $entry->status,
                'calendar_version_id' => OutletCalendarVersion::query()->forTenant($actor->tenant_id)->where('outlet_id', $outlet->id)->where('effective_from', '<=', $entry->work_date)->orderByDesc('effective_from')->value('id'),
                'scheduled_start' => $start?->format(DATE_ATOM), 'scheduled_end' => $end?->format(DATE_ATOM),
                'shift' => $shift ? ['template_id' => $shift->shift_template_id, 'version_id' => $shift->id, 'revision' => $shift->revision, 'name' => $shift->template->name,
                    'start_time' => $shift->start_time, 'end_time' => $shift->end_time, 'crosses_midnight' => (bool) $shift->crosses_midnight] : null,
            ];
        }
        foreach ($prior as $old) {
            $snapshot = json_decode($old->schedule_snapshot, true, flags: JSON_THROW_ON_ERROR);
            if ($old->work_date < $now->setTimezone($snapshot['timezone'])->toDateString()
                || ($snapshot['scheduled_start'] && CarbonImmutable::parse($snapshot['scheduled_start'])->lessThanOrEqualTo($now))) {
                abort_unless($entries->contains(fn ($entry) => $entry->employee_id === $old->employee_id && $entry->work_date === $old->work_date), 409, 'Entri historis tidak boleh dihapus.');
            }
        }
        $staffing = $this->staffingReport($week);
        if (! $staffing['enabled']) {
            throw ValidationException::withMessages(['staffing' => 'Konfigurasikan shift pagi, tengah, dan sore sebelum publikasi.']);
        }
        if ($staffing['conflicts'] !== []) {
            throw ValidationException::withMessages(['entries' => $staffing['conflicts']]);
        }
        if ($checkConflicts) {
            $this->conflicts($actor->tenant_id, $outlet->id, $week->week_start, $entries, $rows);
        }

        return $rows;
    }

    private function conflicts(int $tenant, int $outletId, string $weekStart, $entries, array $rows): void
    {
        $outlets = Outlet::query()->forTenant($tenant)->pluck('id');
        foreach ($entries->groupBy('employee_id') as $employeeId => $employeeEntries) {
            $intervals = [];
            foreach ($employeeEntries as $entry) {
                if ($rows[$entry->id]['status'] === 'work') {
                    $intervals[] = $rows[$entry->id] + ['work_date' => $entry->work_date, 'outlet_id' => $outletId];
                }
            }
            if ($intervals === []) {
                continue;
            }
            foreach ($outlets as $otherId) {
                foreach ($this->resolver->resolveWeek($tenant, [(int) $employeeId], CarbonImmutable::parse($weekStart)->subDays(3)->toDateString(), 13, (int) $otherId, [(int) $otherId]) as $resolved) {
                    if ((int) $otherId === $outletId && $resolved->workDate >= $weekStart && $resolved->workDate < CarbonImmutable::parse($weekStart)->addDays(7)->toDateString()) {
                        continue;
                    }
                    if (in_array('contradictory_schedule_rules', $resolved->conflicts, true)) {
                        throw ValidationException::withMessages(['entries' => 'Jadwal aktif karyawan memiliki konflik yang belum terselesaikan.']);
                    }
                    if ($resolved->status === 'scheduled' && $resolved->outletId === (int) $otherId) {
                        $intervals[] = ['scheduled_start' => $resolved->scheduledStart, 'scheduled_end' => $resolved->scheduledEnd, 'work_date' => $resolved->workDate, 'outlet_id' => (int) $otherId];
                    }
                }
            }
            foreach ($intervals as $index => $left) {
                foreach (array_slice($intervals, $index + 1) as $right) {
                    if (! $left['scheduled_start'] || ! $left['scheduled_end'] || ! $right['scheduled_start'] || ! $right['scheduled_end']
                        || ($left['work_date'] === $right['work_date'] && $left['outlet_id'] !== $right['outlet_id'])
                        || (CarbonImmutable::parse($left['scheduled_start'])->lessThan(CarbonImmutable::parse($right['scheduled_end'])) && CarbonImmutable::parse($right['scheduled_start'])->lessThan(CarbonImmutable::parse($left['scheduled_end'])))) {
                        throw ValidationException::withMessages(['entries' => 'Jadwal bertabrakan dengan shift karyawan yang sudah aktif.']);
                    }
                }
            }
        }
    }

    private function timezone(int $tenant, int $outlet, string $date): string
    {
        return OutletCalendarVersion::query()->forTenant($tenant)->where('outlet_id', $outlet)->where('effective_from', '<=', $date)->orderByDesc('effective_from')->value('timezone') ?? SchedulingDefaults::TIMEZONE;
    }

    private function canonical(array $value): array
    {
        if (! array_is_list($value)) {
            ksort($value);
        }

        return array_map(fn ($item) => is_array($item) ? $this->canonical($item) : $item, $value);
    }

    private function record(TenantMembership $actor, int $week, string $action, string $reason, array $values): void
    {
        $this->audit->record($actor->tenant_id, 'schedule_week', $week, $action, $actor->user_id, $reason, null, $values + ['actor_membership_id' => $actor->id]);
    }
}
