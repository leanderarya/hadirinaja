<?php

namespace App\Support;

use Carbon\CarbonImmutable;
use Throwable;

final class ScheduledDuration
{
    public static function hasValidWindow(?string $start, ?string $end): bool
    {
        $startTimestamp = self::parseTimestamp($start);
        $endTimestamp = self::parseTimestamp($end);

        return $startTimestamp !== null && $endTimestamp !== null && $endTimestamp > $startTimestamp;
    }

    /**
     * Compute effective worked seconds constrained by shift schedule and approved overtime windows.
     *
     * @param  list<array{starts_at?: ?string, ends_at?: ?string}>  $overtimeWindows  Approved overtime windows only.
     * @return array{
     *     duration_seconds: int|null,
     *     scheduled_duration_seconds: int|null,
     *     overtime_seconds: int|null,
     *     basis: 'schedule'|'raw',
     * }
     */
    public static function compute(
        ?string $checkInAt,
        ?string $checkOutAt,
        ?string $scheduledStart,
        ?string $scheduledEnd,
        array $overtimeWindows = [],
    ): array {
        $scheduleStart = self::parseTimestamp($scheduledStart);
        $scheduleEnd = self::parseTimestamp($scheduledEnd);
        $hasSchedule = $scheduleStart !== null && $scheduleEnd !== null && $scheduleEnd > $scheduleStart;
        $basis = $hasSchedule ? 'schedule' : 'raw';

        $in = self::parseTimestamp($checkInAt);
        $out = self::parseTimestamp($checkOutAt);

        if ($in === null || $out === null || $out < $in) {
            return [
                'duration_seconds' => null,
                'scheduled_duration_seconds' => null,
                'overtime_seconds' => null,
                'basis' => $basis,
            ];
        }

        if (! $hasSchedule) {
            return [
                'duration_seconds' => $out - $in,
                'scheduled_duration_seconds' => null,
                'overtime_seconds' => null,
                'basis' => 'raw',
            ];
        }

        // Count only attendance inside [S, E]; early arrival and unapproved late stay are excluded.
        $base = max(0, min($out, $scheduleEnd) - max($in, $scheduleStart));
        $overtime = self::overtimeSeconds($in, $out, $scheduleEnd, $overtimeWindows);

        return [
            'duration_seconds' => $base + $overtime,
            'scheduled_duration_seconds' => $base,
            'overtime_seconds' => $overtime,
            'basis' => 'schedule',
        ];
    }

    /** @param list<array{starts_at?: ?string, ends_at?: ?string}> $overtimeWindows */
    private static function overtimeSeconds(int $in, int $out, int $scheduleEnd, array $overtimeWindows): int
    {
        $clipStart = max($in, $scheduleEnd);
        $clipEnd = $out;
        if ($clipEnd <= $clipStart) {
            return 0;
        }

        $intervals = [];
        foreach ($overtimeWindows as $window) {
            $windowStart = self::parseTimestamp(is_string($window['starts_at'] ?? null) ? $window['starts_at'] : null);
            $windowEnd = self::parseTimestamp(is_string($window['ends_at'] ?? null) ? $window['ends_at'] : null);
            if ($windowStart === null || $windowEnd === null || $windowEnd <= $windowStart) {
                continue;
            }

            $start = max($windowStart, $clipStart);
            $end = min($windowEnd, $clipEnd);
            if ($end > $start) {
                $intervals[] = [$start, $end];
            }
        }

        if ($intervals === []) {
            return 0;
        }

        usort($intervals, static fn (array $left, array $right): int => ($left[0] <=> $right[0]) ?: ($left[1] <=> $right[1]));

        // Merge overlapping clipped windows so multiple requests for the same span never double-count.
        $total = 0;
        [$currentStart, $currentEnd] = $intervals[0];
        $count = count($intervals);
        for ($index = 1; $index < $count; $index++) {
            [$nextStart, $nextEnd] = $intervals[$index];
            if ($nextStart <= $currentEnd) {
                $currentEnd = max($currentEnd, $nextEnd);
            } else {
                $total += $currentEnd - $currentStart;
                $currentStart = $nextStart;
                $currentEnd = $nextEnd;
            }
        }

        return $total + ($currentEnd - $currentStart);
    }

    private static function parseTimestamp(?string $value): ?int
    {
        if ($value === null || trim($value) === '') {
            return null;
        }

        try {
            return CarbonImmutable::parse($value)->utc()->getTimestamp();
        } catch (Throwable) {
            return null;
        }
    }
}
