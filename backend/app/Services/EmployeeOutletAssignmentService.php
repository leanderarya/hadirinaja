<?php

namespace App\Services;

use App\Enums\EmployeeOutletAssignmentType;
use App\Models\Employee;
use App\Models\EmployeeOutletAssignment;
use App\Models\Outlet;
use App\Models\TenantMembership;
use DateTimeInterface;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class EmployeeOutletAssignmentService
{
    private const OPEN_ENDED_AT = '9999-12-31 23:59:59';

    public function __construct(private readonly TenantAuthorization $authorization) {}

    public function assignPrimaryOutlet(
        TenantMembership $actor,
        Employee $employee,
        Outlet $outlet,
        DateTimeInterface $effectiveFrom,
    ): EmployeeOutletAssignment {
        $effectiveFrom = Carbon::instance($effectiveFrom);

        return DB::transaction(function () use ($actor, $employee, $outlet, $effectiveFrom): EmployeeOutletAssignment {
            $employee = $this->lockEmployee($employee);
            $outlet = $this->tenantOutlet($employee, $outlet);
            $this->authorizeAssignment($actor, $employee, $outlet);

            $activeSession = DB::table('attendance_active_session_owners')
                ->join('attendance_sessions', function ($join): void {
                    $join->on('attendance_sessions.tenant_id', '=', 'attendance_active_session_owners.tenant_id')
                        ->on('attendance_sessions.id', '=', 'attendance_active_session_owners.attendance_session_id');
                })
                ->where('attendance_active_session_owners.tenant_id', $employee->tenant_id)
                ->where('attendance_active_session_owners.employee_id', $employee->getKey())
                ->where('attendance_sessions.status', 'active')
                ->value('attendance_sessions.outlet_id');

            if ($activeSession !== null && (int) $activeSession !== (int) $outlet->getKey()) {
                throw ValidationException::withMessages([
                    'outlet' => 'An Employee cannot transfer outlets while an attendance session is active.',
                ]);
            }

            $temporaryOverlap = EmployeeOutletAssignment::query()->forTenant((int) $employee->tenant_id)
                ->where('employee_id', $employee->getKey())
                ->where('assignment_type', EmployeeOutletAssignmentType::Temporary->value)
                ->where('outlet_id', '<>', $outlet->getKey())
                ->where('effective_from', '<', self::OPEN_ENDED_AT)
                ->where('effective_until', '>', $effectiveFrom)
                ->lockForUpdate()->exists();

            if ($temporaryOverlap) {
                throw ValidationException::withMessages([
                    'effective_from' => 'The primary assignment would overlap a different outlet assignment.',
                ]);
            }

            $future = EmployeeOutletAssignment::query()->forTenant((int) $employee->tenant_id)
                ->where('employee_id', $employee->getKey())
                ->where('assignment_type', EmployeeOutletAssignmentType::Primary->value)
                ->where('effective_from', '>=', $effectiveFrom)
                ->lockForUpdate()->exists();

            if ($future) {
                throw ValidationException::withMessages([
                    'effective_from' => 'A primary assignment already starts at or after this time.',
                ]);
            }

            $overlapping = EmployeeOutletAssignment::query()->forTenant((int) $employee->tenant_id)
                ->where('employee_id', $employee->getKey())
                ->where('assignment_type', EmployeeOutletAssignmentType::Primary->value)
                ->where('effective_from', '<', $effectiveFrom)
                ->where('effective_until', '>', $effectiveFrom)
                ->orderByDesc('effective_from')
                ->lockForUpdate()->get();

            if ($overlapping->count() > 1) {
                throw ValidationException::withMessages([
                    'employee' => 'Existing primary assignment history overlaps and must be reconciled first.',
                ]);
            }

            if ($overlapping->isNotEmpty()) {
                $overlapping->first()->forceFill(['effective_until' => $effectiveFrom])->save();
            }

            $assignment = EmployeeOutletAssignment::query()->create([
                'tenant_id' => $employee->tenant_id,
                'employee_id' => $employee->getKey(),
                'outlet_id' => $outlet->getKey(),
                'assignment_type' => EmployeeOutletAssignmentType::Primary->value,
                'effective_from' => $effectiveFrom,
                'effective_until' => self::OPEN_ENDED_AT,
                'created_by_membership_id' => $actor->getKey(),
            ]);

            return $assignment;
        });
    }

    public function assignTemporaryOutlet(
        TenantMembership $actor,
        Employee $employee,
        Outlet $outlet,
        DateTimeInterface $effectiveFrom,
        DateTimeInterface $effectiveUntil,
    ): EmployeeOutletAssignment {
        $effectiveFrom = Carbon::instance($effectiveFrom);
        $effectiveUntil = Carbon::instance($effectiveUntil);

        if ($effectiveUntil->lessThanOrEqualTo($effectiveFrom)) {
            throw ValidationException::withMessages(['effective_until' => 'The temporary assignment end must be after its start.']);
        }

        return DB::transaction(function () use ($actor, $employee, $outlet, $effectiveFrom, $effectiveUntil): EmployeeOutletAssignment {
            $employee = $this->lockEmployee($employee);
            $outlet = $this->tenantOutlet($employee, $outlet);
            $this->authorizeAssignment($actor, $employee, $outlet);

            $activeSession = DB::table('attendance_active_session_owners')
                ->join('attendance_sessions', function ($join): void {
                    $join->on('attendance_sessions.tenant_id', '=', 'attendance_active_session_owners.tenant_id')
                        ->on('attendance_sessions.id', '=', 'attendance_active_session_owners.attendance_session_id');
                })
                ->where('attendance_active_session_owners.tenant_id', $employee->tenant_id)
                ->where('attendance_active_session_owners.employee_id', $employee->getKey())
                ->where('attendance_sessions.status', 'active')
                ->value('attendance_sessions.outlet_id');

            if ($activeSession !== null && (int) $activeSession !== (int) $outlet->getKey()) {
                throw ValidationException::withMessages([
                    'outlet' => 'An Employee cannot transfer outlets while an attendance session is active.',
                ]);
            }

            $overlap = EmployeeOutletAssignment::query()->forTenant((int) $employee->tenant_id)
                ->where('employee_id', $employee->getKey())
                ->where('outlet_id', '<>', $outlet->getKey())
                ->where('effective_from', '<', $effectiveUntil)
                ->where('effective_until', '>', $effectiveFrom)
                ->lockForUpdate()->exists();

            if ($overlap) {
                throw ValidationException::withMessages([
                    'effective_from' => 'The temporary assignment overlaps a different outlet assignment.',
                ]);
            }

            return EmployeeOutletAssignment::query()->create([
                'tenant_id' => $employee->tenant_id,
                'employee_id' => $employee->getKey(),
                'outlet_id' => $outlet->getKey(),
                'assignment_type' => EmployeeOutletAssignmentType::Temporary->value,
                'effective_from' => $effectiveFrom,
                'effective_until' => $effectiveUntil,
                'created_by_membership_id' => $actor->getKey(),
            ]);
        });
    }

    private function lockEmployee(Employee $employee): Employee
    {
        $lockedEmployee = Employee::query()->forTenant((int) $employee->tenant_id)
            ->whereKey($employee->getKey())->whereNull('archived_at')->lockForUpdate()->first();

        if (! $lockedEmployee) {
            throw ValidationException::withMessages(['employee' => 'The Employee no longer exists in this tenant.']);
        }

        return $lockedEmployee;
    }

    private function tenantOutlet(Employee $employee, Outlet $outlet): Outlet
    {
        $tenantOutlet = Outlet::query()->forTenant((int) $employee->tenant_id)
            ->whereKey($outlet->getKey())->whereNull('archived_at')->sharedLock()->first();

        if (! $tenantOutlet) {
            throw ValidationException::withMessages(['outlet' => 'The outlet must belong to the Employee tenant.']);
        }

        return $tenantOutlet;
    }

    private function authorizeAssignment(TenantMembership $actor, Employee $employee, Outlet $outlet): void
    {
        if ((int) $actor->tenant_id !== (int) $employee->tenant_id) {
            throw new AuthorizationException('The actor must be an active member of the Employee tenant.');
        }

        if (! $this->authorization->canManageOutlet($actor, $outlet)
            || ! $this->authorization->canManageEmployee($actor, $employee)) {
            throw new AuthorizationException('The actor cannot manage this Employee and outlet.');
        }
    }
}
