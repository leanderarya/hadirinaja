import type { Coordinates } from "./geofence"

/**
 * Browser geolocation as a promise. Resolves null when the API is missing or
 * the user denies/fails the request, so callers can show one message.
 */
export function currentPosition(): Promise<
  (Coordinates & { accuracy_meters: number }) | null
> {
  if (typeof navigator === "undefined" || !navigator.geolocation)
    return Promise.resolve(null)
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy_meters: position.coords.accuracy,
        }),
      () => resolve(null),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
    )
  })
}
