<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('attendance_sessions', function (Blueprint $table): void {
            $table->unsignedBigInteger('home_outlet_id')->nullable()->after('outlet_id');
            $table->string('cross_outlet_reason', 32)->nullable()->after('home_outlet_id');
            $table->string('cross_outlet_note', 200)->nullable()->after('cross_outlet_reason');
            $table->index(['tenant_id', 'home_outlet_id'], 'attendance_sessions_home_outlet_index');
            $table->foreign(['tenant_id', 'home_outlet_id'], 'attendance_sessions_home_outlet_foreign')
                ->references(['tenant_id', 'id'])->on('outlets')->restrictOnDelete();
        });

        DB::statement(<<<'SQL'
            ALTER TABLE attendance_sessions
                ADD CONSTRAINT attendance_session_cross_outlet_check CHECK (
                    (home_outlet_id IS NULL AND cross_outlet_reason IS NULL AND cross_outlet_note IS NULL)
                    OR (
                        home_outlet_id IS NOT NULL
                        AND home_outlet_id <> outlet_id
                        AND cross_outlet_reason IN ('bantu_outlet', 'dipindah_sementara', 'lainnya')
                        AND (
                            cross_outlet_reason <> 'lainnya'
                            OR (cross_outlet_note IS NOT NULL AND CHAR_LENGTH(TRIM(cross_outlet_note)) > 0)
                        )
                    )
                )
            SQL);
    }

    public function down(): void
    {
        if (DB::table('attendance_sessions')->whereNotNull('home_outlet_id')->exists()) {
            throw new RuntimeException('Cross-outlet check-in sessions exist. Keep the columns to preserve provenance.');
        }

        $checkConstraint = DB::connection()->isMaria() ? 'CONSTRAINT' : 'CHECK';
        DB::statement("ALTER TABLE attendance_sessions DROP {$checkConstraint} attendance_session_cross_outlet_check");

        Schema::table('attendance_sessions', function (Blueprint $table): void {
            $table->dropForeign('attendance_sessions_home_outlet_foreign');
            $table->dropIndex('attendance_sessions_home_outlet_index');
            $table->dropColumn(['home_outlet_id', 'cross_outlet_reason', 'cross_outlet_note']);
        });
    }
};
