<?php

namespace Tests\Unit;

use App\Support\ScheduledDuration;
use PHPUnit\Framework\TestCase;

final class ScheduledDurationTest extends TestCase
{
    private const SHIFT_START = '2026-12-01T11:00:00+07:00';

    private const SHIFT_END = '2026-12-01T19:00:00+07:00';

    public function test_early_arrival_and_minor_late_checkout_without_overtime_cap_to_schedule(): void
    {
        $result = ScheduledDuration::compute(
            '2026-12-01T10:20:00+07:00',
            '2026-12-01T19:06:00+07:00',
            self::SHIFT_START,
            self::SHIFT_END,
        );

        $this->assertSame([
            'duration_seconds' => 8 * 3600,
            'scheduled_duration_seconds' => 8 * 3600,
            'overtime_seconds' => 0,
            'basis' => 'schedule',
        ], $result);
    }

    public function test_late_arrival_has_no_grace_period_and_reduces_per_minute(): void
    {
        $result = ScheduledDuration::compute(
            '2026-12-01T11:12:00+07:00',
            '2026-12-01T19:00:00+07:00',
            self::SHIFT_START,
            self::SHIFT_END,
        );

        $expected = 7 * 3600 + 48 * 60;
        $this->assertSame([
            'duration_seconds' => $expected,
            'scheduled_duration_seconds' => $expected,
            'overtime_seconds' => 0,
            'basis' => 'schedule',
        ], $result);
    }

    public function test_staying_past_shift_end_without_approved_overtime_caps_at_shift_end(): void
    {
        $result = ScheduledDuration::compute(
            '2026-12-01T11:00:00+07:00',
            '2026-12-01T21:00:00+07:00',
            self::SHIFT_START,
            self::SHIFT_END,
        );

        $this->assertSame([
            'duration_seconds' => 8 * 3600,
            'scheduled_duration_seconds' => 8 * 3600,
            'overtime_seconds' => 0,
            'basis' => 'schedule',
        ], $result);
    }

    public function test_approved_overtime_adds_only_time_physically_worked_after_shift_end(): void
    {
        $result = ScheduledDuration::compute(
            '2026-12-01T10:20:00+07:00',
            '2026-12-01T21:00:00+07:00',
            self::SHIFT_START,
            self::SHIFT_END,
            [
                ['starts_at' => '2026-12-01T19:00:00+07:00', 'ends_at' => '2026-12-01T21:00:00+07:00'],
            ],
        );

        $this->assertSame([
            'duration_seconds' => 10 * 3600,
            'scheduled_duration_seconds' => 8 * 3600,
            'overtime_seconds' => 2 * 3600,
            'basis' => 'schedule',
        ], $result);
    }

    public function test_overnight_shift_and_utc_mixed_offsets_compute_across_midnight(): void
    {
        $result = ScheduledDuration::compute(
            '2026-12-01T14:45:00Z', // 21:45 WIB
            '2026-12-01T23:30:00Z', // 06:30 WIB next day
            '2026-12-01T22:00:00+07:00',
            '2026-12-02T06:00:00+07:00',
            [
                ['starts_at' => '2026-12-02T06:00:00+07:00', 'ends_at' => '2026-12-02T07:00:00+07:00'],
            ],
        );

        $this->assertSame([
            'duration_seconds' => 8 * 3600 + 30 * 60,
            'scheduled_duration_seconds' => 8 * 3600,
            'overtime_seconds' => 30 * 60,
            'basis' => 'schedule',
        ], $result);
    }

    public function test_missing_schedule_falls_back_to_raw_duration_with_raw_basis(): void
    {
        $result = ScheduledDuration::compute(
            '2026-12-01T10:20:00+07:00',
            '2026-12-01T21:00:00+07:00',
            null,
            null,
            [
                ['starts_at' => '2026-12-01T19:00:00+07:00', 'ends_at' => '2026-12-01T21:00:00+07:00'],
            ],
        );

        $this->assertSame([
            'duration_seconds' => 10 * 3600 + 40 * 60,
            'scheduled_duration_seconds' => null,
            'overtime_seconds' => null,
            'basis' => 'raw',
        ], $result);
    }

    public function test_overlapping_overtime_windows_and_overlap_with_schedule_count_once(): void
    {
        $result = ScheduledDuration::compute(
            '2026-12-01T11:00:00+07:00',
            '2026-12-01T21:30:00+07:00',
            self::SHIFT_START,
            self::SHIFT_END,
            [
                // Overlaps shift [18:00, 19:00] and second overtime window [20:00, 20:30].
                ['starts_at' => '2026-12-01T18:00:00+07:00', 'ends_at' => '2026-12-01T20:30:00+07:00'],
                ['starts_at' => '2026-12-01T20:00:00+07:00', 'ends_at' => '2026-12-01T21:00:00+07:00'],
                // Disjoint later window partially worked until 21:30.
                ['starts_at' => '2026-12-01T21:15:00+07:00', 'ends_at' => '2026-12-01T22:00:00+07:00'],
            ],
        );

        // Base 8h + [19:00, 21:00] (2h) + [21:15, 21:30] (15m) = 10h 15m.
        $this->assertSame([
            'duration_seconds' => 10 * 3600 + 15 * 60,
            'scheduled_duration_seconds' => 8 * 3600,
            'overtime_seconds' => 2 * 3600 + 15 * 60,
            'basis' => 'schedule',
        ], $result);
    }

    public function test_approved_overtime_with_checkout_before_shift_end_gives_zero_overtime(): void
    {
        $result = ScheduledDuration::compute(
            '2026-12-01T11:00:00+07:00',
            '2026-12-01T18:30:00+07:00',
            self::SHIFT_START,
            self::SHIFT_END,
            [
                ['starts_at' => '2026-12-01T19:00:00+07:00', 'ends_at' => '2026-12-01T21:00:00+07:00'],
            ],
        );

        $this->assertSame([
            'duration_seconds' => 7 * 3600 + 30 * 60,
            'scheduled_duration_seconds' => 7 * 3600 + 30 * 60,
            'overtime_seconds' => 0,
            'basis' => 'schedule',
        ], $result);
    }

    public function test_active_session_without_checkout_keeps_null_durations(): void
    {
        $result = ScheduledDuration::compute(
            '2026-12-01T11:00:00+07:00',
            null,
            self::SHIFT_START,
            self::SHIFT_END,
            [
                ['starts_at' => '2026-12-01T19:00:00+07:00', 'ends_at' => '2026-12-01T21:00:00+07:00'],
            ],
        );

        $this->assertSame([
            'duration_seconds' => null,
            'scheduled_duration_seconds' => null,
            'overtime_seconds' => null,
            'basis' => 'schedule',
        ], $result);
    }

    public function test_session_completely_outside_schedule_without_overtime_returns_zero_base(): void
    {
        $result = ScheduledDuration::compute(
            '2026-12-01T07:00:00+07:00',
            '2026-12-01T10:30:00+07:00',
            self::SHIFT_START,
            self::SHIFT_END,
        );

        $this->assertSame([
            'duration_seconds' => 0,
            'scheduled_duration_seconds' => 0,
            'overtime_seconds' => 0,
            'basis' => 'schedule',
        ], $result);
    }

    public function test_late_check_in_after_shift_end_clips_overtime_to_actual_presence(): void
    {
        $result = ScheduledDuration::compute(
            '2026-12-01T19:30:00+07:00',
            '2026-12-01T21:00:00+07:00',
            self::SHIFT_START,
            self::SHIFT_END,
            [
                ['starts_at' => '2026-12-01T19:00:00+07:00', 'ends_at' => '2026-12-01T21:00:00+07:00'],
            ],
        );

        $this->assertSame([
            'duration_seconds' => 90 * 60,
            'scheduled_duration_seconds' => 0,
            'overtime_seconds' => 90 * 60,
            'basis' => 'schedule',
        ], $result);
    }
}
