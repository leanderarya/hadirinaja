<?php

namespace App\Services;

use App\Models\Outlet;
use App\Models\ShiftTemplate;
use App\Models\TenantMembership;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class OutletShiftPatternService
{
    public function __construct(
        private readonly TenantAuthorization $authorization,
        private readonly SchedulingChangeRecorder $changes,
    ) {}

    public function list(TenantMembership $actor, int $outletId): array
    {
        $actor = $this->authorizedOutlet($actor, $outletId);
        $rows = DB::table('outlet_shift_patterns as patterns')
            ->join('shift_template_versions as versions', function ($join): void {
                $join->on('versions.id', '=', 'patterns.shift_template_version_id')->on('versions.tenant_id', '=', 'patterns.tenant_id');
            })->join('shift_templates as templates', function ($join): void {
                $join->on('templates.id', '=', 'versions.shift_template_id')->on('templates.tenant_id', '=', 'versions.tenant_id');
            })->where('patterns.tenant_id', $actor->tenant_id)->where('patterns.outlet_id', $outletId)
            ->orderBy('templates.name')->orderBy('patterns.weekday')->get();
        $shifts = [];
        foreach ($rows as $row) {
            $id = (int) $row->shift_template_id;
            $shifts[$id] ??= ['id' => $id, 'version_id' => (int) $row->shift_template_version_id, 'name' => $row->name,
                'start' => substr($row->start_time, 0, 5), 'end' => substr($row->end_time, 0, 5), 'crosses_midnight' => (bool) $row->crosses_midnight,
                'target' => $row->target === null ? null : (int) $row->target, 'weekdays' => []];
            $shifts[$id]['weekdays'][] = (int) $row->weekday;
        }

        return array_values($shifts);
    }

    public function replace(TenantMembership $actor, int $outletId, array $shifts, string $reason): array
    {
        $actor = $this->authorization->requireOwner($actor);
        $tenantId = (int) $actor->tenant_id;
        $outlet = Outlet::query()->forTenant($tenantId)->whereKey($outletId)->firstOrFail();
        $names = [];
        foreach ($shifts as $i => $shift) {
            $name = trim((string) ($shift['name'] ?? ''));
            if ($name === '' || isset($names[mb_strtolower($name)])) {
                throw ValidationException::withMessages(["shifts.$i.name" => 'Nama shift wajib diisi dan harus unik pada outlet ini.']);
            }
            $names[mb_strtolower($name)] = true;
            if (! is_array($shift['weekdays'] ?? null) || $shift['weekdays'] === []
                || array_diff($shift['weekdays'], range(1, 7)) !== []
                || count(array_unique($shift['weekdays'])) !== count($shift['weekdays'])) {
                throw ValidationException::withMessages(["shifts.$i.weekdays" => 'Pilih sedikitnya satu hari antara Senin dan Minggu tanpa mengulang hari.']);
            }
            if (isset($shift['target']) && $shift['target'] !== null && (! is_int($shift['target']) || $shift['target'] < 1)) {
                throw ValidationException::withMessages(["shifts.$i.target" => 'Target harus kosong atau berupa bilangan bulat minimal 1.']);
            }
        }

        DB::transaction(function () use ($actor, $outletId, $tenantId, $shifts, $reason): void {
            $today = CarbonImmutable::today('UTC')->toDateString();
            $keepVersionIds = [];
            foreach ($shifts as $item) {
                $name = trim($item['name']);
                $start = $this->time($item, 'start_time');
                $end = $this->time($item, 'end_time');
                $crosses = (bool) ($item['crosses_midnight'] ?? false);
                $this->assertTimes($start, $end, $crosses);
                $template = ShiftTemplate::query()->forTenant($tenantId)->where('outlet_id', $outletId)->where('name', $name)->lockForUpdate()->first();
                if (! $template) {
                    $template = ShiftTemplate::query()->create(['tenant_id' => $tenantId, 'outlet_id' => $outletId, 'name' => $name, 'created_by_user_id' => $actor->user_id]);
                }
                $latest = $template->versions()->orderByDesc('revision')->first();
                if ($latest && $latest->start_time === $start && $latest->end_time === $end && (bool) $latest->crosses_midnight === $crosses) {
                    $version = $latest;
                } else {
                    $sameDay = $template->versions()->whereDate('effective_from', $today)->lockForUpdate()->first();
                    $previous = $latest ? ['template_id' => (int) $template->id, 'revision' => (int) $latest->revision,
                        'start_time' => $latest->start_time, 'end_time' => $latest->end_time, 'crosses_midnight' => (bool) $latest->crosses_midnight] : null;
                    if ($sameDay) {
                        $sameDay->forceFill([
                            'start_time' => $start, 'end_time' => $end, 'crosses_midnight' => $crosses,
                            'actor_user_id' => $actor->user_id, 'reason' => $reason,
                        ])->save();
                        $version = $sameDay;
                        $action = 'revised_same_day';
                    } else {
                        $version = $template->versions()->create([
                            'tenant_id' => $tenantId, 'revision' => (int) ($latest?->revision ?? 0) + 1, 'start_time' => $start, 'end_time' => $end,
                            'crosses_midnight' => $crosses, 'effective_from' => $today, 'actor_user_id' => $actor->user_id, 'reason' => $reason,
                        ]);
                        $action = $latest ? 'revision_created' : 'created';
                    }
                    $this->changes->record($tenantId, 'shift_template_version', (int) $version->getKey(), $action,
                        (int) $actor->user_id, $reason, $previous,
                        ['template_id' => (int) $template->id, 'name' => $name, 'revision' => (int) $version->revision, 'start_time' => $start,
                            'end_time' => $end, 'crosses_midnight' => $crosses, 'effective_from' => $today]);
                }
                $keepVersionIds[] = (int) $version->id;
                DB::table('outlet_shift_patterns')->where('tenant_id', $tenantId)->where('outlet_id', $outletId)
                    ->where('shift_template_version_id', $version->id)->delete();
                foreach (array_unique($item['weekdays']) as $weekday) {
                    DB::table('outlet_shift_patterns')->insert([
                        'tenant_id' => $tenantId, 'outlet_id' => $outletId, 'shift_template_version_id' => $version->id,
                        'weekday' => $weekday, 'target' => $item['target'] ?? null, 'created_by_user_id' => $actor->user_id,
                        'created_at' => now(), 'updated_at' => now(),
                    ]);
                }
            }
            $templateIds = ShiftTemplate::query()->forTenant($tenantId)->where('outlet_id', $outletId)->pluck('id');
            $delete = DB::table('outlet_shift_patterns')->where('tenant_id', $tenantId)->where('outlet_id', $outletId);
            if ($keepVersionIds !== []) {
                $delete->whereNotIn('shift_template_version_id', $keepVersionIds);
            }
            $delete->delete();
        });

        return $this->list($actor, $outletId);
    }

    private function authorizedOutlet(TenantMembership $actor, int $outletId): TenantMembership
    {
        $outlet = Outlet::query()->forTenant($actor->tenant_id)->whereKey($outletId)->firstOrFail();
        abort_unless($this->authorization->canManageOutlet($actor, $outlet), 403);

        return $actor;
    }

    private function time(array $shift, string $key): string
    {
        $time = $shift[$key] ?? null;
        if (! is_string($time) || ! preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $time)) {
            throw ValidationException::withMessages([$key => 'Jam shift harus memakai format 24 jam.']);
        }

        return $time.':00';
    }

    private function assertTimes(string $start, string $end, bool $crosses): void
    {
        $minutes = static fn (string $time): int => ((int) substr($time, 0, 2) * 60) + (int) substr($time, 3, 2);
        $duration = $minutes($end) - $minutes($start);
        if ($crosses) {
            $duration = ($duration + 1440) % 1440;
        }
        if ($duration < 15 || $duration > 1080 || (! $crosses && $minutes($end) <= $minutes($start)) || ($crosses && $minutes($end) >= $minutes($start))) {
            throw ValidationException::withMessages(['end_time' => 'Shift harus berdurasi 15 menit sampai 18 jam dengan penanda lintas tengah malam yang sesuai.']);
        }
    }
}
