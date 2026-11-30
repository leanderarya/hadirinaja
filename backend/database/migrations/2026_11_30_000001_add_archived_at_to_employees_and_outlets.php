<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('employees', function (Blueprint $table): void {
            $table->timestamp('archived_at')->nullable()->index();
        });
        Schema::table('outlets', function (Blueprint $table): void {
            $table->timestamp('archived_at')->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('outlets', fn (Blueprint $table) => $table->dropIndex(['archived_at']));
        Schema::table('outlets', fn (Blueprint $table) => $table->dropColumn('archived_at'));
        Schema::table('employees', fn (Blueprint $table) => $table->dropIndex(['archived_at']));
        Schema::table('employees', fn (Blueprint $table) => $table->dropColumn('archived_at'));
    }
};
