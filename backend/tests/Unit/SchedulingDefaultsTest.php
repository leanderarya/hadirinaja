<?php

namespace Tests\Unit;

use App\Support\SchedulingDefaults;
use PHPUnit\Framework\TestCase;

class SchedulingDefaultsTest extends TestCase
{
    public function test_new_organizations_default_to_personal_attendance(): void
    {
        // Backoffice V1 has no kiosk setup, so a kiosk default leaves new
        // organizations unable to check in (Teh Poci, 1 Dec 2026).
        $policy = SchedulingDefaults::attendancePolicy();
        $this->assertSame('personal', $policy['attendance_mode']);
        $this->assertFalse($policy['require_personal_photo']);
        $this->assertSame(16, $policy['auto_checkout_hours']);
    }
}
