<?php

namespace App\Console\Commands;

use App\Services\AttendanceAutoCheckoutService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Throwable;

final class AutoCloseAttendance extends Command
{
    protected $signature = 'attendance:auto-close {--dry-run : Report eligible sessions without changing attendance data}';

    protected $description = 'Administratively resolve overdue personal attendance sessions.';

    public function handle(AttendanceAutoCheckoutService $autoCheckout): int
    {
        $lock = Cache::lock('attendance:auto-close', 900);
        if (! $lock->get()) {
            $this->info('Another auto-close run is active.');

            return self::SUCCESS;
        }

        try {
            $dryRun = (bool) $this->option('dry-run');
            $count = $autoCheckout->closeOverdue(dryRun: $dryRun);
            $this->table(['Mode', 'Eligible sessions'], [[$dryRun ? 'dry-run' : 'applied', $count]]);

            return self::SUCCESS;
        } catch (Throwable) {
            $this->error('Automatic attendance closure stopped safely. Review service availability and retry.');

            return self::FAILURE;
        } finally {
            $lock->release();
        }
    }
}
