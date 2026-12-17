<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('outlets', function (Blueprint $table): void {
            $table->json('planner_min_staff')->nullable()->after('weekly_planner_start_on');
        });

        Schema::table('shift_templates', function (Blueprint $table): void {
            $table->timestamp('archived_at')->nullable()->index()->after('created_by_user_id');
        });
    }

    public function down(): void
    {
        Schema::table('shift_templates', function (Blueprint $table): void {
            $table->dropIndex(['archived_at']);
            $table->dropColumn('archived_at');
        });

        Schema::table('outlets', function (Blueprint $table): void {
            $table->dropColumn('planner_min_staff');
        });
    }
};
