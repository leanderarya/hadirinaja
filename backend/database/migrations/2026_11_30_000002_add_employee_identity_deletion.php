<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('employees', function (Blueprint $table): void {
            $table->timestamp('identity_deleted_at')->nullable()->after('archived_at');
            $table->index('identity_deleted_at', 'employees_identity_deleted_at_index');
        });

        DB::statement("ALTER TABLE attendance_evidence MODIFY lifecycle_state ENUM('available', 'deletion_pending', 'expired', 'purged') NOT NULL DEFAULT 'available'");
    }

    public function down(): void
    {
        DB::table('attendance_evidence')->where('lifecycle_state', 'purged')->update(['lifecycle_state' => 'expired']);
        DB::statement("ALTER TABLE attendance_evidence MODIFY lifecycle_state ENUM('available', 'deletion_pending', 'expired') NOT NULL DEFAULT 'available'");
        Schema::table('employees', function (Blueprint $table): void {
            $table->dropIndex('employees_identity_deleted_at_index');
            $table->dropColumn('identity_deleted_at');
        });
    }
};
