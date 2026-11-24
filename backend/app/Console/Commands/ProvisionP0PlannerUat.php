<?php

namespace App\Console\Commands;

use App\Enums\TenantRole;
use App\Models\Tenant;
use App\Models\TenantMembership;
use App\Models\User;
use App\Services\EmployeeOutletAssignmentService;
use App\Services\EmployeeScheduleService;
use App\Services\OrganizationService;
use App\Services\OutletShiftPatternService;
use App\Services\TenantMembershipService;
use App\Services\WeeklyPlannerService;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use RuntimeException;

final class ProvisionP0PlannerUat extends Command
{
    private const OWNER_EMAIL = 'owner@p0-planner-uat.example.test';

    private const TENANT_NAME = 'Synthetic P0 Planner Preview';

    protected $signature = 'hadirinaja:provision-p0-planner-uat
        {--confirm-write : Create the disposable P0 planner fixture}
        {--owner-password-file= : File containing the Owner password}';

    protected $description = 'Preview or create synthetic fixtures in the isolated P0 planner UAT database.';

    public function handle(): int
    {
        try {
            self::assertTarget(app()->environment(), [
                'DB_CONNECTION' => config('database.default'),
                'DB_HOST' => config('database.connections.mysql.host'),
                'DB_PORT' => (string) config('database.connections.mysql.port'),
                'DB_DATABASE' => config('database.connections.mysql.database'),
                'DB_USERNAME' => config('database.connections.mysql.username'),
            ]);
        } catch (RuntimeException $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }

        if (Tenant::query()->exists()) {
            $this->error('Refusing fixture provisioning: existing tenant found; expected an empty disposable schema.');

            return self::FAILURE;
        }

        if (! $this->option('confirm-write')) {
            $this->info('DRY RUN — no records were written.');
            $this->line('Target: local MySQL hadirinaja_p0_uat at 127.0.0.1:3310.');
            $this->line('Fixture: one synthetic organization, one outlet, three employees, a weekly shift pattern, and a published schedule.');
            $this->line('Owner: '.self::OWNER_EMAIL.'; rerun with --confirm-write and --owner-password-file=<path> to write.');

            return self::SUCCESS;
        }

        $passwordFile = (string) $this->option('owner-password-file');
        if ($passwordFile === '' || ! is_file($passwordFile) || ! is_readable($passwordFile)) {
            $this->error('A readable --owner-password-file is required; no records were written.');

            return self::FAILURE;
        }
        $password = trim((string) file_get_contents($passwordFile));
        if (strlen($password) < 12 || strlen($password) > 72 || preg_match('/[A-Za-z]/', $password) !== 1 || preg_match('/\d/', $password) !== 1) {
            $this->error('The Owner password file does not contain a valid password; no records were written.');

            return self::FAILURE;
        }
        if (User::query()->where('email', self::OWNER_EMAIL)->exists()) {
            $this->error('Refusing fixture provisioning: Owner identifier already exists.');

            return self::FAILURE;
        }

        $result = DB::transaction(function () use ($password): array {
            $user = User::query()->create([
                'name' => 'P0 Preview Owner',
                'email' => self::OWNER_EMAIL,
                'password' => Hash::make($password),
            ]);
            $organization = app(OrganizationService::class);
            $tenant = $organization->createTenant($user, self::TENANT_NAME);
            $owner = TenantMembership::query()->forTenant((int) $tenant->id)->where('user_id', $user->id)->firstOrFail();
            $unit = $organization->createBusinessUnit($owner, 'Synthetic Operations');
            $outlet = $organization->createOutlet($owner, $unit, 'Synthetic Central');
            $memberships = app(TenantMembershipService::class);
            $employees = [];
            foreach (['Demo Employee A', 'Demo Employee B', 'Demo Employee C'] as $index => $name) {
                $employee = $organization->registerEmployee($owner, $name);
                $employeeUser = User::query()->create([
                    'name' => $name,
                    'email' => 'p0.synthetic.'.($index + 1).'@example.test',
                    'password' => Hash::make(bin2hex(random_bytes(24))),
                ]);
                $membership = $memberships->addMembership($owner, $employeeUser);
                $memberships->assignRole($owner, $membership, TenantRole::Employee);
                $memberships->linkEmployee($owner, $membership, $employee);
                app(EmployeeOutletAssignmentService::class)->assignPrimaryOutlet($owner, $employee, $outlet, CarbonImmutable::now('UTC')->subDay());
                $employees[] = $employee;
            }

            app(OutletShiftPatternService::class)->replace($owner, (int) $outlet->id, [[
                'name' => 'Synthetic weekday day shift',
                'start_time' => '08:00',
                'end_time' => '16:00',
                'crosses_midnight' => false,
                'target' => 1,
                'weekdays' => [1, 2, 3, 4, 5, 6, 7],
            ]], 'Create synthetic P0 planner preview pattern.');
            $shiftVersionId = (int) DB::table('outlet_shift_patterns')->where('tenant_id', $tenant->id)->value('shift_template_version_id');

            $weekStart = CarbonImmutable::now('Asia/Jakarta')->startOfWeek()->addWeek()->toDateString();
            $today = CarbonImmutable::today('Asia/Jakarta');
            $effectiveFrom = $today->toDateString();
            foreach ($employees as $employee) {
                for ($weekday = $today->isoWeekday(); $weekday <= 7; $weekday++) {
                    app(EmployeeScheduleService::class)->createWeeklyRule(
                        $owner,
                        (int) $employee->id,
                        (int) $outlet->id,
                        $weekday,
                        $shiftVersionId,
                        $effectiveFrom,
                        $weekStart,
                        'Synthetic P0 preview reporting schedule, ending before planner cutover.',
                    );
                }
            }
            $entries = [];
            for ($offset = 0; $offset < 7; $offset++) {
                $entries[] = [
                    'employee_id' => (int) $employees[$offset % count($employees)]->id,
                    'work_date' => CarbonImmutable::parse($weekStart)->addDays($offset)->toDateString(),
                    'status' => 'work',
                    'shift_template_version_id' => $shiftVersionId,
                ];
            }
            $planner = app(WeeklyPlannerService::class);
            $draft = $planner->save($owner, (int) $outlet->id, $weekStart, [
                'expected_version' => 0,
                'reason' => 'Create synthetic P0 planner preview week.',
                'entries' => $entries,
            ], 'p0-planner-uat-save');
            $snapshot = $planner->read($owner, (int) $outlet->id, $weekStart);
            $planner->publish($owner, (int) $outlet->id, $weekStart, [
                'expected_version' => (int) $draft['version'],
                'expected_published_revision_id' => null,
                'activate_cutover' => true,
                'reason' => 'Publish synthetic P0 planner preview week.',
                'warnings_checksum' => $snapshot['staffing_report']['checksum'],
            ], 'p0-planner-uat-publish');

            return ['tenant_id' => $tenant->id, 'outlet_id' => $outlet->id, 'week_start' => $weekStart];
        });

        $this->info('Synthetic P0 planner fixture created; Owner password was not displayed.');
        $this->line('Tenant ID: '.$result['tenant_id'].'; outlet ID: '.$result['outlet_id'].'; published week: '.$result['week_start'].'.');

        return self::SUCCESS;
    }

    /** @param array{DB_CONNECTION:mixed,DB_HOST:mixed,DB_PORT:mixed,DB_DATABASE:mixed,DB_USERNAME:mixed} $values */
    public static function assertTarget(string $environment, array $values): void
    {
        if ($environment !== 'local') {
            throw new RuntimeException('Refusing target mismatch: APP_ENV must be local.');
        }
        foreach ([
            'DB_CONNECTION' => 'mysql',
            'DB_HOST' => '127.0.0.1',
            'DB_PORT' => '3310',
            'DB_DATABASE' => 'hadirinaja_p0_uat',
            'DB_USERNAME' => 'hadirinaja_p0_app',
        ] as $key => $expected) {
            if ((string) ($values[$key] ?? '') !== $expected) {
                throw new RuntimeException("Refusing target mismatch: {$key} must be {$expected}.");
            }
        }
    }
}
