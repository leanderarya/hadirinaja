<?php

namespace Tests\Unit;

use App\Services\PlannerStaffingService;
use PHPUnit\Framework\TestCase;

final class PlannerStaffingServiceTest extends TestCase
{
    public function test_null_min_staff_disables_checking_and_returns_day_counts_without_checksum(): void
    {
        $service = new PlannerStaffingService;
        $entries = [
            ['employee_id' => 1, 'work_date' => '2026-12-21', 'status' => 'work', 'shift_template_version_id' => 10],
            ['employee_id' => 2, 'work_date' => '2026-12-21', 'status' => 'rest', 'shift_template_version_id' => null],
            ['employee_id' => 3, 'work_date' => '2026-12-23', 'status' => 'work', 'shift_template_version_id' => 10],
        ];

        $report = $service->report(null, $entries, '2026-12-21', 1, 5);

        self::assertFalse($report['enabled']);
        self::assertNull($report['checksum']);
        self::assertSame([], $report['deficits']);
        self::assertSame([], $report['conflicts']);
        self::assertCount(7, $report['days']);
        self::assertSame(['work_date' => '2026-12-21', 'target' => null, 'count' => 1], $report['days'][0]);
        self::assertSame(['work_date' => '2026-12-22', 'target' => null, 'count' => 0], $report['days'][1]);
        self::assertSame(['work_date' => '2026-12-23', 'target' => null, 'count' => 1], $report['days'][2]);
    }

    public function test_partial_min_staff_counts_only_configured_weekdays(): void
    {
        $service = new PlannerStaffingService;
        $minStaff = ['1' => 2, '5' => 3];
        $entries = [
            ['employee_id' => 1, 'work_date' => '2026-12-21', 'status' => 'work', 'shift_template_version_id' => 10],
            ['employee_id' => 2, 'work_date' => '2026-12-25', 'status' => 'work', 'shift_template_version_id' => 10],
            ['employee_id' => 3, 'work_date' => '2026-12-25', 'status' => 'work', 'shift_template_version_id' => 10],
            ['employee_id' => 4, 'work_date' => '2026-12-25', 'status' => 'work', 'shift_template_version_id' => 10],
        ];

        $report = $service->report($minStaff, $entries, '2026-12-21', 2, 8);

        self::assertTrue($report['enabled']);
        self::assertSame([], $report['conflicts']);
        self::assertNotNull($report['checksum']);
        self::assertSame(64, strlen($report['checksum']));
        self::assertSame(['work_date' => '2026-12-21', 'target' => 2, 'count' => 1], $report['days'][0]);
        self::assertSame(['work_date' => '2026-12-22', 'target' => null, 'count' => 0], $report['days'][1]);
        self::assertSame(['work_date' => '2026-12-25', 'target' => 3, 'count' => 3], $report['days'][4]);
        self::assertSame([
            ['work_date' => '2026-12-21', 'required' => 2, 'assigned' => 1, 'missing' => 1],
        ], $report['deficits']);
    }

    public function test_enough_staff_produces_no_deficits_and_deterministic_checksum(): void
    {
        $service = new PlannerStaffingService;
        $minStaff = ['1' => 1, '2' => 1, '3' => 1, '4' => 1, '5' => 1, '6' => 2, '7' => 2];
        $entries = [];
        for ($offset = 0; $offset < 7; $offset++) {
            $date = date('Y-m-d', strtotime('2026-12-21 +'.$offset.' days'));
            $entries[] = ['employee_id' => 1, 'work_date' => $date, 'status' => 'work', 'shift_template_version_id' => 10];
            if ($offset >= 5) {
                $entries[] = ['employee_id' => 2, 'work_date' => $date, 'status' => 'work', 'shift_template_version_id' => 10];
            }
        }

        $first = $service->report($minStaff, $entries, '2026-12-21', 3, 9);
        $reordered = $service->report($minStaff, array_reverse($entries), '2026-12-21', 3, 9);
        $changedVersion = $service->report($minStaff, $entries, '2026-12-21', 4, 9);

        self::assertTrue($first['enabled']);
        self::assertSame([], $first['deficits']);
        self::assertSame([], $first['conflicts']);
        self::assertSame($first['checksum'], $reordered['checksum']);
        self::assertNotSame($first['checksum'], $changedVersion['checksum']);
    }
}
