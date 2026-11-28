<?php

namespace App\Services;

use App\Models\AttendanceEvent;
use App\Support\Geo;

/**
 * Presents the location and evidence metadata of a recorded attendance event.
 *
 * The photo binary and raw storage path are never exposed: `available` only says
 * whether evidence exists and is still within its retention window, and the
 * frontend fetches the image through the existing evidence endpoint.
 */
final class AttendanceEventPresenter
{
    /**
     * Management index event shape: the legacy fields (kept verbatim) plus the
     * additive evidence/location metadata.
     *
     * @param  array{latitude: float|null, longitude: float|null, radius_meters: int|null}|null  $geofence
     * @return array{id:int, type:string, origin:string, recorded_at:string, has_evidence:bool, available:bool, expires_at:string|null, accuracy_meters:float|null, latitude:float|null, longitude:float|null, distance_meters:float|null}
     */
    public function shape(AttendanceEvent $event, ?array $geofence): array
    {
        $hasEvidence = $event->evidence !== null;
        $availability = $hasEvidence ? [
            'available' => AttendanceEvidenceExpirationService::availableToEmployee($event),
            'expires_at' => AttendanceEvidenceExpirationService::employeeExpiresAt($event)->toIso8601String(),
        ] : null;

        return [
            ...$this->shapeFromFacts($this->facts($event), $availability, $geofence),
            'has_evidence' => $hasEvidence,
        ];
    }

    /**
     * Build the canonical evidence shape from already-loaded physical facts and the
     * read-time availability resolved elsewhere (report rows reuse loaded facts).
     *
     * @param  array{id:int, type:string, origin:string, recorded_at:string, latitude?:float|null, longitude?:float|null, accuracy_meters?:float|null}  $facts
     * @param  array{available:bool, expires_at:string|null}|null  $availability
     * @param  array{latitude: float|null, longitude: float|null, radius_meters: int|null}|null  $geofence
     * @return array{id:int, type:string, origin:string, recorded_at:string, available:bool, expires_at:string|null, accuracy_meters:float|null, latitude:float|null, longitude:float|null, distance_meters:float|null}
     */
    public function shapeFromFacts(array $facts, ?array $availability, ?array $geofence): array
    {
        $latitude = isset($facts['latitude']) && $facts['latitude'] !== null ? (float) $facts['latitude'] : null;
        $longitude = isset($facts['longitude']) && $facts['longitude'] !== null ? (float) $facts['longitude'] : null;

        return [
            'id' => (int) $facts['id'],
            'type' => (string) $facts['type'],
            'origin' => (string) $facts['origin'],
            'recorded_at' => (string) $facts['recorded_at'],
            'available' => (bool) ($availability['available'] ?? false),
            'expires_at' => $availability['expires_at'] ?? null,
            'accuracy_meters' => isset($facts['accuracy_meters']) && $facts['accuracy_meters'] !== null ? (float) $facts['accuracy_meters'] : null,
            'latitude' => $latitude,
            'longitude' => $longitude,
            'distance_meters' => $this->distance($geofence, $latitude, $longitude),
        ];
    }

    /**
     * The board's Evidence object (check-in/check-out slot) built from the same event.
     *
     * @param  array{latitude: float|null, longitude: float|null, radius_meters: int|null}|null  $geofence
     * @return array{event_id:int, recorded_at:string, photo_available:bool, expires_at:string|null, accuracy_meters:float|null, latitude:float|null, longitude:float|null, distance_meters:float|null}
     */
    public function boardEvidence(AttendanceEvent $event, ?array $geofence): array
    {
        $hasEvidence = $event->evidence !== null;
        $availability = $hasEvidence ? [
            'available' => AttendanceEvidenceExpirationService::availableToEmployee($event),
            'expires_at' => AttendanceEvidenceExpirationService::employeeExpiresAt($event)->toIso8601String(),
        ] : null;
        $shaped = $this->shapeFromFacts($this->facts($event), $availability, $geofence);

        return [
            'event_id' => $shaped['id'],
            'recorded_at' => $shaped['recorded_at'],
            'photo_available' => $shaped['available'],
            'expires_at' => $shaped['expires_at'],
            'accuracy_meters' => $shaped['accuracy_meters'],
            'latitude' => $shaped['latitude'],
            'longitude' => $shaped['longitude'],
            'distance_meters' => $shaped['distance_meters'],
        ];
    }

    /**
     * @return array{id:int, type:string, origin:string, recorded_at:string, latitude:float|null, longitude:float|null, accuracy_meters:float|null}
     */
    private function facts(AttendanceEvent $event): array
    {
        return [
            'id' => (int) $event->getKey(),
            'type' => (string) $event->event_type,
            'origin' => (string) $event->origin,
            'recorded_at' => $event->recorded_at->utc()->toIso8601String(),
            'latitude' => $event->location_latitude === null ? null : (float) $event->location_latitude,
            'longitude' => $event->location_longitude === null ? null : (float) $event->location_longitude,
            'accuracy_meters' => $event->location_accuracy_meters === null ? null : (float) $event->location_accuracy_meters,
        ];
    }

    /** @param array{latitude: float|null, longitude: float|null, radius_meters: int|null}|null $geofence */
    private function distance(?array $geofence, ?float $latitude, ?float $longitude): ?float
    {
        if ($geofence === null || $geofence['latitude'] === null || $geofence['longitude'] === null
            || $latitude === null || $longitude === null) {
            return null;
        }

        return round(Geo::distanceMeters($geofence['latitude'], $geofence['longitude'], $latitude, $longitude), 2);
    }
}
