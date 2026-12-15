<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS attendance_event_verified_checkout_contract');
        DB::unprepared(<<<'SQL'
            CREATE TRIGGER attendance_event_verified_checkout_contract BEFORE INSERT ON attendance_events
            FOR EACH ROW
            BEGIN
                IF EXISTS (
                    SELECT 1 FROM attendance_idempotency_records
                    WHERE tenant_id = NEW.tenant_id AND id = NEW.idempotency_record_id AND contract_version = 3
                        AND (NEW.checkout_outlet_id IS NULL
                            OR NOT (tenant_membership_id <=> NEW.tenant_membership_id)
                            OR NEW.kiosk_device_id IS NOT NULL
                            OR NEW.location_verdict IS NULL
                            OR NEW.location_verdict NOT IN ('verified', 'verified_low_accuracy')
                            OR NOT (JSON_UNQUOTE(JSON_EXTRACT(NEW.checkout_context, '$.verification')) <=> 'verified'))
                ) THEN
                    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Attendance event must match the verified personal checkout contract';
                END IF;
            END
            SQL);
    }

    public function down(): void
    {
        $hasLowAccuracyContractV3 = DB::table('attendance_events as events')
            ->join('attendance_idempotency_records as records', function ($join): void {
                $join->on('records.tenant_id', '=', 'events.tenant_id')
                    ->on('records.id', '=', 'events.idempotency_record_id');
            })
            ->where('records.contract_version', 3)
            ->where('events.location_verdict', 'verified_low_accuracy')
            ->exists();

        if ($hasLowAccuracyContractV3) {
            throw new RuntimeException('Low-accuracy personal checkout events exist under contract_version 3. Keep the trigger update.');
        }

        DB::unprepared('DROP TRIGGER IF EXISTS attendance_event_verified_checkout_contract');
        DB::unprepared(<<<'SQL'
            CREATE TRIGGER attendance_event_verified_checkout_contract BEFORE INSERT ON attendance_events
            FOR EACH ROW
            BEGIN
                IF EXISTS (
                    SELECT 1 FROM attendance_idempotency_records
                    WHERE tenant_id = NEW.tenant_id AND id = NEW.idempotency_record_id AND contract_version = 3
                        AND (NEW.checkout_outlet_id IS NULL
                            OR NOT (tenant_membership_id <=> NEW.tenant_membership_id)
                            OR NEW.kiosk_device_id IS NOT NULL
                            OR NOT (NEW.location_verdict <=> 'verified')
                            OR NOT (JSON_UNQUOTE(JSON_EXTRACT(NEW.checkout_context, '$.verification')) <=> 'verified'))
                ) THEN
                    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Attendance event must match the verified personal checkout contract';
                END IF;
            END
            SQL);
    }
};
