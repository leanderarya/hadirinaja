<?php

namespace Tests\Unit;

use App\Console\Commands\ProvisionP0PlannerUat;
use PHPUnit\Framework\TestCase;
use RuntimeException;

final class ProvisionP0PlannerUatTest extends TestCase
{
    private function target(): array
    {
        return [
            'DB_CONNECTION' => 'mysql',
            'DB_HOST' => '127.0.0.1',
            'DB_PORT' => '3310',
            'DB_DATABASE' => 'hadirinaja_p0_uat',
            'DB_USERNAME' => 'hadirinaja_p0_app',
        ];
    }

    public function test_it_accepts_only_the_disposable_local_database_identity(): void
    {
        $this->expectNotToPerformAssertions();
        ProvisionP0PlannerUat::assertTarget('local', $this->target());
    }

    public function test_it_refuses_a_wrong_port(): void
    {
        $values = $this->target();
        $values['DB_PORT'] = '3306';
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('DB_PORT');
        ProvisionP0PlannerUat::assertTarget('local', $values);
    }

    public function test_it_refuses_a_wrong_schema(): void
    {
        $values = $this->target();
        $values['DB_DATABASE'] = 'hadirinaja_dev';
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('DB_DATABASE');
        ProvisionP0PlannerUat::assertTarget('local', $values);
    }

    public function test_it_refuses_production(): void
    {
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('APP_ENV');
        ProvisionP0PlannerUat::assertTarget('production', $this->target());
    }
}
