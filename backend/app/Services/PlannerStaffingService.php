<?php

namespace App\Services;

use Carbon\CarbonImmutable;

final class PlannerStaffingService
{
    /**
     * Evaluate daily assigned worker counts against optional outlet weekday minimums.
     *
     * @param  array<int|string, int|null>|null  $minStaff
     * @param  list<array<string, mixed>>  $entries
     * @return array<string, mixed>
     */
    public function report(?array $minStaff, array $entries, string $weekStart, int $version, ?int $revisionId): array
    {
        $countsByDate = [];
        foreach ($entries as $entry) {
            if (($entry['status'] ?? null) === 'work') {
                $date = (string) $entry['work_date'];
                $countsByDate[$date] = ($countsByDate[$date] ?? 0) + 1;
            }
        }

        $days = [];
        $deficits = [];
        for ($offset = 0; $offset < 7; $offset++) {
            $date = CarbonImmutable::parse($weekStart)->addDays($offset)->toDateString();
            $weekday = (int) CarbonImmutable::parse($date)->isoWeekday();
            $count = $countsByDate[$date] ?? 0;

            if ($minStaff === null) {
                $target = null;
            } else {
                $raw = $minStaff[$weekday] ?? $minStaff[(string) $weekday] ?? null;
                $target = $raw === null ? null : (int) $raw;
                if ($target !== null && $count < $target) {
                    $deficits[] = [
                        'work_date' => $date,
                        'required' => $target,
                        'assigned' => $count,
                        'missing' => $target - $count,
                    ];
                }
            }

            $days[] = [
                'work_date' => $date,
                'target' => $target,
                'count' => $count,
            ];
        }

        if ($minStaff === null) {
            return [
                'enabled' => false,
                'days' => $days,
                'deficits' => [],
                'conflicts' => [],
                'checksum' => null,
            ];
        }

        $normalizedMinStaff = [];
        foreach ($minStaff as $weekday => $value) {
            $normalizedMinStaff[(int) $weekday] = $value === null ? null : (int) $value;
        }
        ksort($normalizedMinStaff);

        $normalizedEntries = array_map(
            static fn (array $entry): array => [
                'employee_id' => (int) $entry['employee_id'],
                'work_date' => (string) $entry['work_date'],
                'status' => (string) $entry['status'],
                'shift_template_version_id' => isset($entry['shift_template_version_id'])
                    ? (int) $entry['shift_template_version_id']
                    : null,
            ],
            $entries,
        );
        usort($normalizedEntries, static fn (array $a, array $b): int => [$a['work_date'], $a['employee_id']] <=> [$b['work_date'], $b['employee_id']]);

        $digest = hash('sha256', json_encode([$version, $revisionId, $normalizedMinStaff, $normalizedEntries, $deficits], JSON_THROW_ON_ERROR));

        return [
            'enabled' => true,
            'days' => $days,
            'deficits' => $deficits,
            'conflicts' => [],
            'checksum' => $digest,
        ];
    }
}
