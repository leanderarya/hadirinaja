<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\TenantRole;
use App\Http\Controllers\Controller;
use App\Models\AttendanceSession;
use App\Models\BusinessUnit;
use App\Models\Employee;
use App\Models\EmployeeOutletAssignment;
use App\Models\KioskDevice;
use App\Models\Outlet;
use App\Models\Tenant;
use App\Models\TenantMembership;
use App\Models\User;
use App\Services\AttendancePolicyService;
use App\Services\AttendanceReportingService;
use App\Services\EmployeeOutletAssignmentService;
use App\Services\EmployeePinService;
use App\Services\KioskPairingService;
use App\Services\ManagementChangeRecorder;
use App\Services\OrganizationService;
use App\Services\ProfileArchiveService;
use App\Services\ReportingAccessService;
use App\Services\TenantAuthorization;
use App\Support\SchedulingDefaults;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class ManagementController extends Controller
{
    public function __construct(
        private readonly TenantAuthorization $authorization,
        private readonly OrganizationService $organization,
        private readonly KioskPairingService $kiosks,
        private readonly EmployeePinService $employeePins,
        private readonly EmployeeOutletAssignmentService $assignments,
        private readonly AttendancePolicyService $policies,
        private readonly ReportingAccessService $reportingAccess,
        private readonly AttendanceReportingService $reports,
        private readonly ProfileArchiveService $profiles,
    ) {}

    public function organization(Request $request): JsonResponse
    {
        $membership = $this->activeMembership($request);
        /** @var User $user */
        $user = $request->user();
        $tenant = $membership->tenant;
        $tenantId = (int) $membership->tenant_id;
        $businessUnits = $this->authorization->businessUnitsFor($user, $tenantId);
        $outlets = $this->authorization->outletsFor($user, $tenantId);
        $employees = $this->authorization->employeesFor($user, $tenantId);
        $geodata = $this->outletGeodata($tenantId, $outlets->modelKeys());

        return response()->json([
            'tenant' => ['id' => $tenantId, 'name' => $tenant->name],
            'roles' => $membership->roles()->pluck('role')->map(fn ($role): string => $role instanceof TenantRole ? $role->value : (string) $role)->values(),
            'business_units' => $businessUnits->map(fn ($unit): array => [
                'id' => (int) $unit->getKey(), 'name' => $unit->name,
            ])->values(),
            'outlets' => $outlets->map(function (Outlet $outlet) use ($geodata): array {
                $point = $geodata[(int) $outlet->getKey()];

                return [
                    'id' => (int) $outlet->getKey(),
                    'name' => $outlet->name,
                    'address' => $outlet->address,
                    'business_unit_id' => (int) $outlet->business_unit_id,
                    'latitude' => $point['latitude'],
                    'longitude' => $point['longitude'],
                    'radius_meters' => $point['radius_meters'],
                    'employee_count' => $point['employee_count'],
                ];
            })->values(),
            'employee_count' => $employees->count(),
        ]);
    }

    public function outlet(Request $request, int $outlet): JsonResponse
    {
        $membership = $this->activeMembership($request);
        /** @var User $user */
        $user = $request->user();
        $record = Outlet::query()->forTenant((int) $membership->tenant_id)->whereKey($outlet)->first();

        if (! $record || ! $this->authorization->canManageOutlet($membership, $record)) {
            return response()->json(['message' => 'Outlet tidak tersedia.'], 404);
        }

        $geodata = $this->outletGeodata((int) $membership->tenant_id, [(int) $record->getKey()])[(int) $record->getKey()];

        return response()->json(['outlet' => [
            'id' => (int) $record->getKey(),
            'name' => $record->name,
            'address' => $record->address,
            'business_unit_id' => (int) $record->business_unit_id,
            'latitude' => $geodata['latitude'],
            'longitude' => $geodata['longitude'],
            'radius_meters' => $geodata['radius_meters'],
            'employee_count' => $geodata['employee_count'],
            'policy_source' => $geodata['policy_source'],
        ]]);
    }

    public function renameOrganization(Request $request): JsonResponse
    {
        $validated = $request->validate(['name' => ['required', 'string', 'max:255']]);
        $actor = $this->authorization->requireOwner($this->activeMembership($request));
        $tenant = Tenant::query()->whereKey($actor->tenant_id)->firstOrFail();
        $name = trim($validated['name']);

        DB::transaction(function () use ($actor, $tenant, $name): void {
            if ($tenant->name !== $name) {
                $tenant->name = $name;
                $tenant->save();
                $this->recordManagementChange($actor, 'tenant', (int) $tenant->getKey(), 'updated', ['name']);
            }
        });

        return response()->json(['tenant' => ['id' => (int) $tenant->getKey(), 'name' => $tenant->name]]);
    }

    public function employees(Request $request): JsonResponse
    {
        $membership = $this->activeMembership($request);
        /** @var User $user */
        $user = $request->user();
        $status = $request->query('status', 'active');
        abort_unless(in_array($status, ['active', 'archived'], true), 422, 'Status karyawan tidak valid.');
        if ($status === 'archived') {
            $this->authorization->requireOwner($membership);
            $employees = Employee::query()->forTenant((int) $membership->tenant_id)->whereNotNull('archived_at')->whereNull('identity_deleted_at')->orderBy('id')->get();
        } else {
            $employees = $this->authorization->employeesFor($user, (int) $membership->tenant_id);
        }

        return response()->json([
            'employees' => $employees->map(fn (Employee $employee): array => $this->employeePayload($employee) + ['archived_at' => $employee->archived_at?->toIso8601String()])->values(),
        ]);
    }

    public function outlets(Request $request): JsonResponse
    {
        $membership = $this->activeMembership($request);
        $status = $request->query('status', 'active');
        abort_unless(in_array($status, ['active', 'archived'], true), 422, 'Status outlet tidak valid.');
        if ($status === 'archived') {
            $this->authorization->requireOwner($membership);
            $outlets = Outlet::query()->forTenant((int) $membership->tenant_id)->whereNotNull('archived_at')->orderBy('id')->get();
        } else {
            $outlets = $this->authorization->outletsFor($request->user(), (int) $membership->tenant_id);
        }

        $geodata = $this->outletGeodata((int) $membership->tenant_id, $outlets->modelKeys());

        return response()->json(['outlets' => $outlets->map(function (Outlet $outlet) use ($geodata): array {
            $point = $geodata[(int) $outlet->getKey()];

            return [
                'id' => (int) $outlet->getKey(), 'name' => $outlet->name, 'business_unit_id' => (int) $outlet->business_unit_id,
                'archived_at' => $outlet->archived_at?->toIso8601String(), 'address' => $outlet->address,
                'latitude' => $point['latitude'], 'longitude' => $point['longitude'], 'radius_meters' => $point['radius_meters'],
                'employee_count' => $point['employee_count'], 'policy_source' => $point['policy_source'],
            ];
        })->values()]);
    }

    public function employeeDeletionPreview(Request $request, int $employee): JsonResponse
    {
        return response()->json($this->profiles->employeePreview($this->activeMembership($request), $employee));
    }

    public function deleteEmployee(Request $request, int $employee): JsonResponse
    {
        $this->profiles->deleteEmployee($this->activeMembership($request), $employee);

        return response()->json(['deleted' => true]);
    }

    public function deleteEmployeeIdentity(Request $request, int $employee): JsonResponse
    {
        $validated = $request->validate(['confirm_name' => ['required', 'string', 'max:120']]);
        $this->profiles->deleteEmployeeIdentity($this->activeMembership($request), $employee, $validated['confirm_name']);

        return response()->json(['deleted' => true]);
    }

    public function archiveEmployee(Request $request, int $employee): JsonResponse
    {
        $this->profiles->archiveEmployee($this->activeMembership($request), $employee);

        return response()->json(['archived' => true]);
    }

    public function restoreEmployee(Request $request, int $employee): JsonResponse
    {
        $this->profiles->restoreEmployee($this->activeMembership($request), $employee);

        return response()->json(['restored' => true]);
    }

    public function outletDeletionPreview(Request $request, int $outlet): JsonResponse
    {
        return response()->json($this->profiles->outletPreview($this->activeMembership($request), $outlet));
    }

    public function deleteOutlet(Request $request, int $outlet): JsonResponse
    {
        $this->profiles->deleteOutlet($this->activeMembership($request), $outlet);

        return response()->json(['deleted' => true]);
    }

    public function archiveOutlet(Request $request, int $outlet): JsonResponse
    {
        $this->profiles->archiveOutlet($this->activeMembership($request), $outlet);

        return response()->json(['archived' => true]);
    }

    public function moveOutletEmployees(Request $request, int $outlet): JsonResponse
    {
        $validated = $request->validate(['target_outlet_id' => ['required', 'integer', 'min:1']]);
        $result = $this->profiles->moveOutletEmployees($this->activeMembership($request), $outlet, (int) $validated['target_outlet_id']);

        return response()->json($result);
    }

    public function restoreOutlet(Request $request, int $outlet): JsonResponse
    {
        $this->profiles->restoreOutlet($this->activeMembership($request), $outlet);

        return response()->json(['restored' => true]);
    }

    public function employee(Request $request, int $employee): JsonResponse
    {
        $membership = $this->activeMembership($request);
        /** @var User $user */
        $user = $request->user();
        $record = Employee::query()->forTenant((int) $membership->tenant_id)->whereKey($employee)->whereNull('identity_deleted_at')->first();

        if (! $record || ! $this->authorization->canAccessEmployee($user, (int) $membership->tenant_id, $employee)) {
            return response()->json(['message' => 'Karyawan tidak tersedia.'], 404);
        }

        return response()->json(['employee' => $this->employeePayload($record)]);
    }

    public function createEmployee(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'business_unit_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'outlet_id' => ['required', 'integer', 'min:1'],
            'effective_from' => ['required', 'date_format:Y-m-d'],
        ]);
        $actor = $this->authorization->requireOwner($this->activeMembership($request));
        $unit = $this->resolveBusinessUnit($actor, $validated['business_unit_id'] ?? null);
        $outlet = Outlet::query()->forTenant((int) $actor->tenant_id)
            ->whereKey($validated['outlet_id'])->where('business_unit_id', $unit->getKey())->first();
        abort_if(! $outlet, 422, 'Outlet harus berada di Business Unit yang dipilih.');

        $employee = DB::transaction(function () use ($actor, $validated, $outlet): Employee {
            $employee = $this->organization->registerEmployee($actor, $validated['name']);
            $this->assignments->assignPrimaryOutlet($actor, $employee, $outlet, Carbon::createFromFormat('!Y-m-d', $validated['effective_from'], 'UTC'));
            $this->recordManagementChange($actor, 'employee', (int) $employee->getKey(), 'created', ['name', 'placement'], (int) $employee->getKey(), (int) $outlet->getKey());

            return $employee;
        });

        return response()->json(['employee' => $this->employeePayload($employee)], 201);
    }

    public function employeeSummary(Request $request, int $employee): JsonResponse
    {
        $membership = $this->activeMembership($request);
        /** @var User $user */
        $user = $request->user();
        $tenantId = (int) $membership->tenant_id;
        $record = Employee::query()->forTenant($tenantId)->whereKey($employee)->whereNull('identity_deleted_at')->first();

        if (! $record || ! $this->authorization->canAccessEmployee($user, $tenantId, $employee)) {
            return response()->json(['message' => 'Karyawan tidak tersedia.'], 404);
        }

        $validated = $request->validate([
            'month' => ['sometimes', 'string', 'regex:/^\d{4}-(0[1-9]|1[0-2])$/D'],
        ]);
        $month = $validated['month'] ?? CarbonImmutable::now(SchedulingDefaults::TIMEZONE)->format('Y-m');
        $start = CarbonImmutable::createFromFormat('!Y-m', $month, SchedulingDefaults::TIMEZONE);
        if ($start === false || $start->format('Y-m') !== $month) {
            throw ValidationException::withMessages(['month' => 'Bulan harus memakai format YYYY-MM yang valid.']);
        }
        $from = $start->startOfMonth()->toDateString();
        $to = $start->endOfMonth()->toDateString();

        $scope = $this->reportingAccess->scope($request);
        $filters = $this->reportingAccess->filters($scope, [
            'from' => $from,
            'to' => $to,
            'employee_id' => (int) $record->getKey(),
            'status' => null,
            'page' => 1,
            'per_page' => 100,
        ]);
        $rows = $this->reports->attendancePage($scope, $filters)['data'];
        $sessions = collect($rows)->flatMap(fn (array $row): array => $row['sessions']);
        $effectiveSeconds = (int) $sessions->sum('effective_duration_seconds')
            + (int) collect($rows)->pluck('reconstructions')->collapse()->sum('effective.duration_seconds');
        $daysPresent = collect($rows)->filter(fn (array $row): bool => $row['sessions'] !== [] || $row['reconstructions'] !== [])->count();
        $lastAttendance = AttendanceSession::query()->forTenant($tenantId)
            ->where('employee_id', (int) $record->getKey())->whereNotNull('check_in_at')->max('check_in_at');

        return response()->json([
            'employee_id' => (int) $record->getKey(),
            'month' => $month,
            'last_attendance_at' => $lastAttendance === null
                ? null
                : CarbonImmutable::parse((string) $lastAttendance, 'UTC')->toIso8601String(),
            'days_present' => $daysPresent,
            'worked_minutes' => intdiv(max(0, $effectiveSeconds), 60),
        ]);
    }

    public function updateEmployee(Request $request, int $employee): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'business_unit_id' => ['required', 'integer', 'min:1'],
            'outlet_id' => ['required', 'integer', 'min:1'],
            'effective_from' => ['required', 'date_format:Y-m-d'],
        ]);
        $actor = $this->authorization->requireOwner($this->activeMembership($request));
        $record = Employee::query()->forTenant((int) $actor->tenant_id)->whereKey($employee)->whereNull('archived_at')->first();
        abort_if(! $record, 404);
        $unit = BusinessUnit::query()->forTenant((int) $actor->tenant_id)->whereKey($validated['business_unit_id'])->first();
        abort_if(! $unit, 404);
        $outlet = Outlet::query()->forTenant((int) $actor->tenant_id)
            ->whereKey($validated['outlet_id'])->where('business_unit_id', $unit->getKey())->first();
        abort_if(! $outlet, 422, 'Outlet harus berada di Business Unit yang dipilih.');

        DB::transaction(function () use ($actor, $record, $validated, $outlet): void {
            $locked = Employee::query()->forTenant((int) $actor->tenant_id)->whereKey($record->getKey())->lockForUpdate()->firstOrFail();
            $effectiveFrom = Carbon::createFromFormat('!Y-m-d', $validated['effective_from'], 'UTC');
            // A placement closed earlier in the same period (e.g. by an archive)
            // must not be rewritten: the new placement starts when it ended.
            $closedAt = $locked->assignments()->where('assignment_type', 'primary')
                ->where('effective_until', '>', $effectiveFrom)->where('effective_until', '<=', now())
                ->max('effective_until');
            if ($closedAt !== null) {
                $effectiveFrom = Carbon::parse($closedAt, 'UTC');
            }
            $changed = [];
            if ($locked->name !== trim($validated['name'])) {
                $locked->name = trim($validated['name']);
                $changed[] = 'name';
            }
            $locked->save();
            // Only a placement that is still open counts: an archive closes the
            // placement mid-day, so a restore to the same outlet must reopen it.
            $alreadyAssigned = $locked->assignments()->where('assignment_type', 'primary')
                ->where('outlet_id', $outlet->getKey())->where('effective_from', '<=', $effectiveFrom)
                ->where('effective_until', '>', $effectiveFrom)
                ->where('effective_until', '>', now())->exists();
            if (! $alreadyAssigned) {
                $this->assignments->assignPrimaryOutlet($actor, $locked, $outlet, $effectiveFrom);
            }
            if ($changed !== []) {
                $this->recordManagementChange($actor, 'employee', (int) $locked->getKey(), 'updated', $changed, (int) $locked->getKey(), (int) $outlet->getKey());
            }
        });

        $record->refresh();

        return response()->json(['employee' => $this->employeePayload($record)]);
    }

    public function updateBusinessUnit(Request $request, int $businessUnit): JsonResponse
    {
        $validated = $request->validate(['name' => ['required', 'string', 'max:120']]);
        $actor = $this->authorization->requireOwner($this->activeMembership($request));
        $unit = BusinessUnit::query()->forTenant((int) $actor->tenant_id)->whereKey($businessUnit)->first();
        abort_if(! $unit, 404);
        $name = trim($validated['name']);
        DB::transaction(function () use ($actor, $unit, $name, $businessUnit): void {
            if ($unit->name !== $name) {
                $unit->name = $name;
                $unit->save();
                $this->recordManagementChange($actor, 'business_unit', $businessUnit, 'updated', ['name']);
            }
        });

        return response()->json(['business_unit' => ['id' => $businessUnit, 'name' => $unit->name]]);
    }

    public function updateOutlet(Request $request, int $outlet): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'address' => ['sometimes', 'nullable', 'string', 'max:500'],
        ]);
        $actor = $this->authorization->requireOwner($this->activeMembership($request));
        $record = Outlet::query()->forTenant((int) $actor->tenant_id)->whereKey($outlet)->whereNull('archived_at')->first();
        abort_if(! $record, 404);
        $name = trim($validated['name']);
        $address = array_key_exists('address', $validated)
            ? trim((string) $validated['address']) ?: null
            : $record->address;
        DB::transaction(function () use ($actor, $record, $name, $address, $outlet): void {
            $changed = [];
            if ($record->name !== $name) {
                $record->name = $name;
                $changed[] = 'name';
            }
            if ($record->address !== $address) {
                $record->address = $address;
                $changed[] = 'address';
            }
            if ($changed !== []) {
                $record->save();
                $this->recordManagementChange($actor, 'outlet', $outlet, 'updated', $changed, null, $outlet);
            }
        });

        return response()->json(['outlet' => [
            'id' => $outlet,
            'name' => $record->name,
            'address' => $record->address,
            'business_unit_id' => (int) $record->business_unit_id,
        ]]);
    }

    /** @return array<string, mixed> */
    private function employeePayload(Employee $employee): array
    {
        $placement = $employee->assignments()->with('outlet.businessUnit')->where('assignment_type', 'primary')
            ->where('effective_from', '<=', now())->where('effective_until', '>', now())->first();

        return [
            'id' => (int) $employee->getKey(), 'name' => $employee->name,
            'business_unit_id' => $placement?->outlet?->business_unit_id ? (int) $placement->outlet->business_unit_id : null,
            'business_unit_name' => $placement?->outlet?->businessUnit?->name,
            'outlet_id' => $placement?->outlet_id ? (int) $placement->outlet_id : null,
            'outlet_name' => $placement?->outlet?->name,
        ];
    }

    /** @param list<string> $fields */
    private function recordManagementChange(TenantMembership $actor, string $type, int $subjectId, string $action, array $fields, ?int $employeeId = null, ?int $outletId = null): void
    {
        app(ManagementChangeRecorder::class)->record($actor, $type, $subjectId, $action, $fields, $employeeId, $outletId);
    }

    /**
     * Resolve latitude, longitude, radius and the active employee count for each
     * outlet from the effective attendance policy today (WIB), in two queries.
     *
     * @param  list<int>  $outletIds
     * @return array<int, array{latitude: float|null, longitude: float|null, radius_meters: int|null, employee_count: int, policy_source: string}>
     */
    private function outletGeodata(int $tenantId, array $outletIds): array
    {
        $outletIds = array_values(array_filter(array_map('intval', $outletIds)));
        if ($outletIds === []) {
            return [];
        }

        $today = CarbonImmutable::now(SchedulingDefaults::TIMEZONE)->toDateString();
        $policies = $this->policies->effectiveForOutlets($tenantId, $outletIds, $today);
        $now = CarbonImmutable::now('UTC');
        $employeeCounts = EmployeeOutletAssignment::query()->forTenant($tenantId)
            ->whereIn('outlet_id', $outletIds)
            ->where('effective_from', '<=', $now)->where('effective_until', '>', $now)
            ->selectRaw('outlet_id, COUNT(DISTINCT employee_id) as aggregate')
            ->groupBy('outlet_id')->pluck('aggregate', 'outlet_id');

        $geodata = [];
        foreach ($outletIds as $outletId) {
            $policy = $policies[$outletId];
            $location = $policy['configuration']['personal_location_validation'] ?? [];
            $hasOutletLocation = isset($policy['outlet_overrides']['personal_location_validation']);
            $geodata[$outletId] = [
                'latitude' => isset($location['latitude']) ? (float) $location['latitude'] : null,
                'longitude' => isset($location['longitude']) ? (float) $location['longitude'] : null,
                'radius_meters' => isset($location['radius_meters']) ? (int) $location['radius_meters'] : null,
                'employee_count' => (int) ($employeeCounts[$outletId] ?? 0),
                'policy_source' => $hasOutletLocation ? 'outlet' : 'organization',
            ];
        }

        return $geodata;
    }

    /**
     * Build the personal-location override from an outlet create request, or null
     * when the caller supplies no geodata.
     *
     * @param  array<string, mixed>  $validated
     * @return array{required: bool, latitude: float, longitude: float, radius_meters?: int}|null
     */
    private function outletGeofence(array $validated): ?array
    {
        $hasCoordinate = isset($validated['latitude']) && isset($validated['longitude']);
        if (! $hasCoordinate) {
            if (isset($validated['radius_meters']) && $validated['radius_meters'] !== null) {
                throw ValidationException::withMessages(['latitude' => 'Isi titik lokasi Outlet bersama radius.']);
            }

            return null;
        }

        return [
            'required' => true,
            'latitude' => (float) $validated['latitude'],
            'longitude' => (float) $validated['longitude'],
            ...(isset($validated['radius_meters']) ? ['radius_meters' => (int) $validated['radius_meters']] : []),
        ];
    }

    /**
     * Default an omitted Business Unit to the tenant's only unit, and reject the
     * ambiguous many-unit case with a clear message.
     */
    private function resolveBusinessUnit(TenantMembership $actor, ?int $businessUnitId): BusinessUnit
    {
        $tenantId = (int) $actor->tenant_id;
        if ($businessUnitId !== null) {
            $unit = BusinessUnit::query()->forTenant($tenantId)->whereKey($businessUnitId)->first();
            abort_if(! $unit, 404);

            return $unit;
        }

        $units = BusinessUnit::query()->forTenant($tenantId)->limit(2)->get();
        if ($units->count() > 1) {
            throw ValidationException::withMessages([
                'business_unit_id' => 'Organisasi memiliki lebih dari satu Business Unit. Pilih Business Unit terlebih dahulu.',
            ]);
        }
        abort_if($units->isEmpty(), 422, 'Organisasi belum memiliki Business Unit. Buat Business Unit terlebih dahulu.');

        return $units->first();
    }

    public function createBusinessUnit(Request $request): JsonResponse
    {
        $validated = $request->validate(['name' => ['required', 'string', 'max:120']]);
        $actor = $this->authorization->requireOwner($this->activeMembership($request));
        $unit = DB::transaction(function () use ($actor, $validated): BusinessUnit {
            $unit = $this->organization->createBusinessUnit($actor, $validated['name']);
            $this->recordManagementChange($actor, 'business_unit', (int) $unit->getKey(), 'created', ['name']);

            return $unit;
        });

        return response()->json(['business_unit' => ['id' => (int) $unit->getKey(), 'name' => $unit->name]], 201);
    }

    public function createOutlet(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'business_unit_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'name' => ['required', 'string', 'max:120'],
            'address' => ['sometimes', 'nullable', 'string', 'max:500'],
            'latitude' => ['nullable', 'numeric', 'between:-90,90', 'required_with:longitude'],
            'longitude' => ['nullable', 'numeric', 'between:-180,180', 'required_with:latitude'],
            'radius_meters' => ['sometimes', 'nullable', 'integer', 'min:'.SchedulingDefaults::MIN_GEOFENCE_METERS, 'max:500'],
            'require_personal_photo' => ['sometimes', 'boolean:strict'],
            'auto_checkout_hours' => ['sometimes', 'nullable', 'integer', Rule::in([8, 10, 12, 14, 16])],
        ]);
        $actor = $this->authorization->requireOwner($this->activeMembership($request));
        $geofence = $this->outletGeofence($validated);
        $outlet = DB::transaction(function () use ($actor, $validated, $geofence): Outlet {
            Tenant::query()->whereKey($actor->tenant_id)->lockForUpdate()->firstOrFail();

            $businessUnitId = $validated['business_unit_id'] ?? null;
            if ($businessUnitId === null && ! BusinessUnit::query()->forTenant((int) $actor->tenant_id)->exists()) {
                $unit = $this->organization->createBusinessUnit($actor, 'Umum');
                $this->recordManagementChange($actor, 'business_unit', (int) $unit->getKey(), 'created', ['name']);
                $businessUnitId = (int) $unit->getKey();
            }
            $businessUnit = $this->resolveBusinessUnit($actor, $businessUnitId);
            $outlet = $this->organization->createOutlet($actor, $businessUnit, $validated['name'], $validated['address'] ?? null);
            $overrides = [];
            if ($geofence !== null) {
                $overrides['personal_location_validation'] = $geofence;
            }
            foreach (['require_personal_photo', 'auto_checkout_hours'] as $key) {
                if (array_key_exists($key, $validated)) {
                    $overrides[$key] = $validated[$key];
                }
            }
            if ($overrides !== []) {
                $this->policies->createOutletVersion(
                    $actor,
                    $outlet,
                    CarbonImmutable::now(SchedulingDefaults::TIMEZONE)->toDateString(),
                    $overrides,
                    'Aturan khusus Outlet ditetapkan saat pembuatan Outlet.',
                );
            }
            $fields = ['name', 'business_unit_id', 'address'];
            if ($overrides !== []) {
                $fields = [...$fields, 'attendance_policy'];
            }
            $this->recordManagementChange($actor, 'outlet', (int) $outlet->getKey(), 'created', $fields, null, (int) $outlet->getKey());

            return $outlet;
        });

        $geodata = $this->outletGeodata((int) $actor->tenant_id, [(int) $outlet->getKey()])[(int) $outlet->getKey()];

        return response()->json(['outlet' => [
            'id' => (int) $outlet->getKey(),
            'name' => $outlet->name,
            'address' => $outlet->address,
            'business_unit_id' => (int) $outlet->business_unit_id,
            'latitude' => $geodata['latitude'],
            'longitude' => $geodata['longitude'],
            'radius_meters' => $geodata['radius_meters'],
            'employee_count' => $geodata['employee_count'],
            'policy_source' => $geodata['policy_source'],
        ]], 201);
    }

    public function kiosks(Request $request): JsonResponse
    {
        $membership = app(TenantAuthorization::class)->requireOwner($this->activeMembership($request));
        $devices = KioskDevice::query()->forTenant((int) $membership->tenant_id)->with('outlet')
            ->orderBy('id')->get();

        return response()->json(['kiosks' => $devices->map(fn (KioskDevice $device): array => [
            'id' => (int) $device->getKey(),
            'name' => $device->name,
            'outlet_id' => (int) $device->outlet_id,
            'outlet_name' => $device->outlet->name,
            'paired_at' => $device->paired_at->toIso8601String(),
            'credential_expires_at' => $device->credential_expires_at?->toIso8601String(),
            'last_seen_at' => $device->last_seen_at?->toIso8601String(),
            'revoked_at' => $device->revoked_at?->toIso8601String(),
        ])->values()]);
    }

    public function issuePairingCode(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'outlet_id' => ['required', 'integer', 'min:1'],
            'name' => ['required', 'string', 'max:120'],
            'device_id' => ['sometimes', 'integer', 'min:1'],
        ]);
        $outlet = new Outlet;
        $outlet->setAttribute($outlet->getKeyName(), $validated['outlet_id']);
        $result = $this->kiosks->issuePairingCode($this->activeMembership($request), $outlet, $validated['name'], $validated['device_id'] ?? null);

        return response()->json([
            'pairing_code' => $result['code'],
            'expires_at' => $result['expires_at'],
        ], 201);
    }

    public function revokeKiosk(Request $request, int $device): JsonResponse
    {
        $this->kiosks->revokeDevice($this->activeMembership($request), $device);

        return response()->json(['revoked' => true]);
    }

    public function issuePinEnrollment(Request $request, int $employee): JsonResponse
    {
        $validated = $request->validate(['outlet_id' => ['required', 'integer', 'min:1']]);
        $employeeModel = new Employee;
        $employeeModel->setAttribute($employeeModel->getKeyName(), $employee);
        $outlet = new Outlet;
        $outlet->setAttribute($outlet->getKeyName(), $validated['outlet_id']);
        $result = $this->employeePins->issueEnrollmentCode($this->activeMembership($request), $employeeModel, $outlet);

        return response()->json([
            'enrollment_code' => $result['code'],
            'expires_at' => $result['expires_at'],
        ], 201);
    }

    private function activeMembership(Request $request): TenantMembership
    {
        /** @var TenantMembership $membership */
        $membership = $request->attributes->get('activeMembership');

        return $membership;
    }
}
