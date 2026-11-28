<?php

namespace App\Services;

use App\Models\OutletAttendancePolicyVersion;
use App\Models\TenantAttendancePolicyVersion;

/**
 * Resolves the effective attendance policy geofence point and radius for a set of
 * outlet/date pairs in a bounded number of queries, independent of pair count.
 *
 * The point lives only in the policy versions (never on the outlet row); a pair's
 * value is the tenant configuration merged with that outlet's overrides.
 */
final class AttendanceGeofenceResolver
{
    /**
     * @param  list<array{outlet_id:int, date:string}>  $pairs
     * @return array<string, array{latitude: float|null, longitude: float|null, radius_meters: int|null}>
     */
    public function resolveMany(int $tenantId, array $pairs): array
    {
        if ($pairs === []) {
            return [];
        }

        $outletIds = collect($pairs)->pluck('outlet_id')->map(fn ($id): int => (int) $id)->unique()->values()->all();
        $maxDate = collect($pairs)->pluck('date')->max();

        $tenantVersions = TenantAttendancePolicyVersion::query()->forTenant($tenantId)
            ->where('effective_from', '<=', $maxDate)->orderBy('effective_from')->get();
        $outletVersions = OutletAttendancePolicyVersion::query()->forTenant($tenantId)
            ->whereIn('outlet_id', $outletIds)->where('effective_from', '<=', $maxDate)
            ->orderBy('effective_from')->get()->groupBy('outlet_id');

        $resolved = [];
        foreach ($pairs as $pair) {
            $outletId = (int) $pair['outlet_id'];
            $date = (string) $pair['date'];
            $key = $outletId.'|'.$date;
            if (array_key_exists($key, $resolved)) {
                continue;
            }

            $tenantVersion = $tenantVersions->last(
                fn (TenantAttendancePolicyVersion $version): bool => $version->effective_from->toDateString() <= $date,
            );
            $outletVersion = ($outletVersions->get($outletId) ?? collect())->last(
                fn (OutletAttendancePolicyVersion $version): bool => $version->effective_from->toDateString() <= $date,
            );

            $configuration = $tenantVersion?->configuration;
            if ($configuration !== null && $outletVersion !== null) {
                $configuration = array_replace_recursive($configuration, $outletVersion->overrides);
            }

            $resolved[$key] = $this->extract($configuration);
        }

        return $resolved;
    }

    /**
     * @param  array<string, mixed>|null  $configuration
     * @return array{latitude: float|null, longitude: float|null, radius_meters: int|null}
     */
    private function extract(?array $configuration): array
    {
        $settings = $configuration['personal_location_validation'] ?? [];
        $latitude = isset($settings['latitude']) && is_numeric($settings['latitude']) ? (float) $settings['latitude'] : null;
        $longitude = isset($settings['longitude']) && is_numeric($settings['longitude']) ? (float) $settings['longitude'] : null;
        $radius = isset($settings['radius_meters']) && is_numeric($settings['radius_meters']) ? (int) $settings['radius_meters'] : null;

        if ($latitude === null || $longitude === null || abs($latitude) > 90 || abs($longitude) > 180) {
            $latitude = null;
            $longitude = null;
        }

        return ['latitude' => $latitude, 'longitude' => $longitude, 'radius_meters' => $radius];
    }
}
