import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { sampledPosition } from "@/lib/geolocation"
import { resolveMaxAccuracyMeters } from "./-location"
import type { LocationEvidence, PersonalLocationPolicy } from "./-types"

export function useLocation({
  locationIdentity,
}: {
  locationIdentity: string
}) {
  const [currentLocation, setCurrentLocation] =
    useState<LocationEvidence | null>(null)
  const [locating, setLocating] = useState(false)
  const locationAbortRef = useRef<AbortController | null>(null)
  useEffect(() => () => locationAbortRef.current?.abort(), [])
  const locationContext = useRef(locationIdentity)
  // Sync before paint so a tap right as the button enables sees the current
  // identity instead of discarding GPS/location results against a stale ref.
  useLayoutEffect(() => {
    if (locationContext.current !== locationIdentity) {
      locationContext.current = locationIdentity
      setCurrentLocation(null)
    }
  }, [locationIdentity])

  async function captureLocation(
    policy: PersonalLocationPolicy | null | undefined
  ): Promise<LocationEvidence> {
    locationAbortRef.current?.abort()
    if (!policy?.required) {
      return { status: "unavailable" }
    }
    if (!navigator.geolocation) {
      setCurrentLocation({ status: "unavailable" })
      return { status: "unavailable" }
    }

    const context = locationContext.current
    const controller = new AbortController()
    locationAbortRef.current = controller
    setLocating(true)
    try {
      const location = await sampledPosition({
        durationMs: 15000,
        targetAccuracy: resolveMaxAccuracyMeters(policy),
        signal: controller.signal,
        onSample: (sample) => {
          if (
            context === locationContext.current &&
            !controller.signal.aborted
          ) {
            setCurrentLocation({ status: "provided", ...sample })
          }
        },
      })
      if (context === locationContext.current && !controller.signal.aborted) {
        setCurrentLocation(location)
      }
      return location
    } finally {
      if (locationAbortRef.current === controller) {
        locationAbortRef.current = null
        setLocating(false)
      }
    }
  }

  return {
    currentLocation,
    setCurrentLocation,
    locating,
    locationAbortRef,
    locationContext,
    captureLocation,
  }
}
