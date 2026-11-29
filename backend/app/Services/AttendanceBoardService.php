<?php

namespace App\Services;

use App\Models\AttendanceSession;
use App\Models\EmployeeOutletAssignment;
use App\Models\Outlet;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * Builds the "Hari ini" board: a per-outlet employee roster joined with that day's
 * attendance sessions, for every outlet the caller may manage.
 *
 * Reads are batched (authorization, roster, geofence and sessions) so the query
 * count does not grow with the number of employees or outlets.
 */
final class AttendanceBoardService
{
    public function __construct(
        private readonly AttendanceGeofenceResolver $geofences,
        private readonly AttendanceEventPresenter $presenter,
    ) {}

    /**
     * @param  list<Outlet>  $outlets  Outlets already authorized for the caller.
     * @param  list<int>|null  $requestedOutletIds  Optional caller filter, already validated as in scope.
     * @return array{date: string, outlets: list<array<string, mixed>>, employees: list<array<string, mixed>>}
     */
    public function build(int $tenantId, array $outlets, string $date, ?array $requestedOutletIds): array
    {
        $selected = collect($outlets);
        if ($requestedOutletIds !== null) {
            $selected = $selected->whereIn('id', $requestedOutletIds)->values();
        }

        if ($selected->isEmpty()) {
            return ['date' => $date, 'outlets' => [], 'employees' => []];
        }

        $outletIds = $selected->map(fn (Outlet $outlet): int => (int) $outlet->getKey())->all();
        $geofenceByOutlet = $this->geofences->resolveMany(
            $tenantId,
            array_map(fn (int $outletId): array => ['outlet_id' => $outletId, 'date' => $date], $outletIds),
        );

        $assignments = $this->assignmentsFor($tenantId, $outletIds, $date);
        $sessions = $this->sessionsFor($tenantId, $outletIds, $date);

        $employees = [];
        foreach ($assignments as $assignment) {
            $employee = $assignment->employee;
            $outletId = (int) $assignment->outlet_id;
            $session = $sessions->get($employee->getKey().'|'.$outletId);
            $geofence = $geofenceByOutlet[$outletId.'|'.$date] ?? null;

            $employees[] = [
                'employee_id' => (int) $employee->getKey(),
                'name' => $employee->name,
                'outlet_id' => $outletId,
                'photo_url' => null,
                'state' => $session === null ? 'belum' : ($session->check_out_at === null ? 'bekerja' : 'pulang'),
                'session' => $session === null ? null : $this->sessionView($session, $geofence),
            ];
        }

        return [
            'date' => $date,
            'outlets' => $selected->map(function (Outlet $outlet) use ($geofenceByOutlet, $date): array {
                $geofence = $geofenceByOutlet[(int) $outlet->getKey().'|'.$date] ?? null;

                return [
                    'id' => (int) $outlet->getKey(),
                    'name' => $outlet->name,
                    'address' => $outlet->address,
                    'latitude' => $geofence['latitude'] ?? null,
                    'longitude' => $geofence['longitude'] ?? null,
                    'radius_meters' => $geofence['radius_meters'] ?? null,
                ];
            })->values()->all(),
            'employees' => $employees,
        ];
    }

    /**
     * @param  list<int>  $outletIds
     * @return Collection<int, EmployeeOutletAssignment>
     */
    private function assignmentsFor(int $tenantId, array $outletIds, string $date): Collection
    {
        $dayStart = CarbonImmutable::parse($date, 'Asia/Jakarta')->startOfDay()->utc();
        $dayEnd = $dayStart->addDay();

        return EmployeeOutletAssignment::query()->forTenant($tenantId)
            ->with('employee')
            ->whereIn('outlet_id', $outletIds)
            ->where('effective_from', '<', $dayEnd)
            ->where('effective_until', '>', $dayStart)
            ->orderBy('outlet_id')
            ->orderBy('employee_id')
            ->get()
            ->unique(fn (EmployeeOutletAssignment $assignment): string => $assignment->employee_id.'|'.$assignment->outlet_id)
            ->values();
    }

    /**
     * @param  list<int>  $outletIds
     * @return Collection<string, AttendanceSession> keyed by "employeeId|outletId"
     */
    private function sessionsFor(int $tenantId, array $outletIds, string $date): Collection
    {
        $sessions = AttendanceSession::query()->forTenant($tenantId)
            ->with(['events' => fn ($query) => $query->orderBy('recorded_at')->orderBy('id'), 'events.evidence'])
            ->whereIn('outlet_id', $outletIds)
            ->where('work_date', $date)
            ->orderBy('check_in_at')
            ->orderBy('id')
            ->get();

        // One session per employee/outlet: the latest recorded session of the day.
        return $sessions->keyBy(fn (AttendanceSession $session): string => $session->employee_id.'|'.$session->outlet_id);
    }

    /** @param array{latitude: float|null, longitude: float|null, radius_meters: int|null}|null $geofence */
    private function sessionView(AttendanceSession $session, ?array $geofence): array
    {
        $checkIn = $session->events->firstWhere('event_type', 'check_in');
        $checkOut = $session->events->firstWhere('event_type', 'check_out');

        return [
            'id' => (int) $session->getKey(),
            'check_in_at' => $session->check_in_at->utc()->toIso8601String(),
            'check_out_at' => $session->check_out_at?->utc()->toIso8601String(),
            'status' => $session->status,
            'review_indicators' => $session->review_indicators ?? [],
            'check_in' => $checkIn === null ? null : $this->presenter->boardEvidence($checkIn, $geofence),
            'check_out' => $checkOut === null ? null : $this->presenter->boardEvidence($checkOut, $geofence),
        ];
    }
}
