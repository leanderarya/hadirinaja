<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('shift_templates', function (Blueprint $table): void {
            $table->unsignedBigInteger('outlet_id')->nullable();
            $table->index(['tenant_id', 'outlet_id'], 'shift_templates_outlet_index');
            $table->foreign(['tenant_id', 'outlet_id'], 'shift_templates_outlet_foreign')
                ->references(['tenant_id', 'id'])->on('outlets')->restrictOnDelete();
        });

        Schema::create('outlet_shift_patterns', function (Blueprint $table): void {
            $table->innoDb();
            $table->id();
            $table->unsignedBigInteger('tenant_id');
            $table->unsignedBigInteger('outlet_id');
            $table->unsignedBigInteger('shift_template_version_id');
            $table->unsignedTinyInteger('weekday');
            $table->unsignedInteger('target')->nullable();
            $table->unsignedBigInteger('created_by_user_id');
            $table->timestamps();
            $table->unique(['tenant_id', 'outlet_id', 'shift_template_version_id', 'weekday'], 'outlet_shift_pattern_unique');
            $table->index(['tenant_id', 'outlet_id', 'weekday'], 'outlet_shift_pattern_lookup');
            $table->foreign(['tenant_id', 'outlet_id'], 'outlet_shift_pattern_outlet_foreign')
                ->references(['tenant_id', 'id'])->on('outlets')->restrictOnDelete();
            $table->foreign(['tenant_id', 'shift_template_version_id'], 'outlet_shift_pattern_version_foreign')
                ->references(['tenant_id', 'id'])->on('shift_template_versions')->restrictOnDelete();
            $table->foreign('created_by_user_id', 'outlet_shift_pattern_actor_foreign')
                ->references('id')->on('users')->restrictOnDelete();
        });
        DB::statement('ALTER TABLE outlet_shift_patterns ADD CONSTRAINT outlet_shift_pattern_weekday_check CHECK (weekday between 1 and 7)');
    }

    public function down(): void
    {
        if (! app()->environment('testing') || DB::connection()->getDatabaseName() !== 'hadirinaja_test') {
            throw new RuntimeException('Outlet shift pattern rollback is restricted to the disposable test database.');
        }
        Schema::dropIfExists('outlet_shift_patterns');
        Schema::table('shift_templates', function (Blueprint $table): void {
            $table->dropForeign('shift_templates_outlet_foreign');
            $table->dropIndex('shift_templates_outlet_index');
            $table->dropColumn('outlet_id');
        });
    }
};
