<?php

namespace Tests\Feature;

use App\Models\Tenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

final class P0PlannerUatProvisioningTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        app()->detectEnvironment(fn (): string => 'local');
        config([
            'database.default' => 'mysql',
            'database.connections.mysql.host' => '127.0.0.1',
            'database.connections.mysql.port' => '3310',
            'database.connections.mysql.database' => 'hadirinaja_p0_uat',
            'database.connections.mysql.username' => 'hadirinaja_p0_app',
        ]);
    }

    public function test_dry_run_does_not_write_any_tenant(): void
    {
        $this->artisan('hadirinaja:provision-p0-planner-uat')
            ->expectsOutputToContain('DRY RUN')
            ->assertSuccessful();

        $this->assertDatabaseCount('tenants', 0);
    }

    public function test_existing_tenant_blocks_fixture_provisioning(): void
    {
        Tenant::query()->create(['name' => 'Existing test tenant']);

        $this->artisan('hadirinaja:provision-p0-planner-uat')
            ->expectsOutputToContain('existing tenant found')
            ->assertExitCode(1);
    }
}
