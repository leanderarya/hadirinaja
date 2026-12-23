import { describe, expect, it } from "vitest"
import {
  DEFAULT_MAX_ACCURACY_METERS,
  HARD_MAX_ACCURACY_METERS,
  MIN_MAX_ACCURACY_METERS,
  personalLocationAssessment,
  resolveMaxAccuracyMeters,
} from "./-location"
import type { PersonalLocationPolicy } from "./-types"

const basePolicy: PersonalLocationPolicy = {
  required: true,
  geofence_configured: true,
  latitude: -6.2607,
  longitude: 106.8135,
  radius_meters: 50,
  max_accuracy_meters: 50,
}

describe("resolveMaxAccuracyMeters", () => {
  it("falls back to default 50 m for missing, invalid, or out-of-range values", () => {
    expect(resolveMaxAccuracyMeters(null)).toBe(DEFAULT_MAX_ACCURACY_METERS)
    expect(resolveMaxAccuracyMeters(undefined)).toBe(
      DEFAULT_MAX_ACCURACY_METERS
    )
    expect(
      resolveMaxAccuracyMeters({ ...basePolicy, max_accuracy_meters: null })
    ).toBe(DEFAULT_MAX_ACCURACY_METERS)
    expect(
      resolveMaxAccuracyMeters({
        ...basePolicy,
        max_accuracy_meters: Number.NaN,
      })
    ).toBe(DEFAULT_MAX_ACCURACY_METERS)
    expect(
      resolveMaxAccuracyMeters({
        ...basePolicy,
        max_accuracy_meters: MIN_MAX_ACCURACY_METERS - 1,
      })
    ).toBe(DEFAULT_MAX_ACCURACY_METERS)
    expect(
      resolveMaxAccuracyMeters({
        ...basePolicy,
        max_accuracy_meters: HARD_MAX_ACCURACY_METERS + 1,
      })
    ).toBe(DEFAULT_MAX_ACCURACY_METERS)
  })

  it("accepts boundary values 10 m, 50 m, and 150 m", () => {
    expect(
      resolveMaxAccuracyMeters({ ...basePolicy, max_accuracy_meters: 10 })
    ).toBe(10)
    expect(
      resolveMaxAccuracyMeters({ ...basePolicy, max_accuracy_meters: 50 })
    ).toBe(50)
    expect(
      resolveMaxAccuracyMeters({ ...basePolicy, max_accuracy_meters: 150 })
    ).toBe(150)
  })
})

describe("personalLocationAssessment", () => {
  it("passes immediately when location validation is not required", () => {
    expect(
      personalLocationAssessment({ ...basePolicy, required: false }, null)
    ).toEqual({
      eligible: true,
      verdict: null,
      message: "Validasi lokasi tidak diwajibkan.",
    })
  })

  it("reports unconfigured, permission_denied, and unavailable states", () => {
    expect(
      personalLocationAssessment(
        { ...basePolicy, latitude: null, longitude: null },
        null
      ).verdict
    ).toBe("unconfigured")

    expect(
      personalLocationAssessment(basePolicy, { status: "permission_denied" })
        .verdict
    ).toBe("permission_denied")

    expect(personalLocationAssessment(basePolicy, null).verdict).toBe(
      "unavailable"
    )
    expect(
      personalLocationAssessment(basePolicy, {
        status: "provided",
        latitude: -6.2607,
        longitude: 106.8135,
        accuracy_meters: 0,
      }).verdict
    ).toBe("unavailable")
  })

  it("handles 10 m, 50 m, and 150 m accuracy boundaries inside radius", () => {
    const inside10 = personalLocationAssessment(
      { ...basePolicy, max_accuracy_meters: 10 },
      {
        status: "provided",
        latitude: -6.2607,
        longitude: 106.8135,
        accuracy_meters: 10,
      }
    )
    expect(inside10.eligible).toBe(true)
    expect(inside10.verdict).toBe("verified")

    const inside50 = personalLocationAssessment(basePolicy, {
      status: "provided",
      latitude: -6.2607,
      longitude: 106.8135,
      accuracy_meters: 50,
    })
    expect(inside50.eligible).toBe(true)
    expect(inside50.verdict).toBe("verified")

    const exactHardMax = personalLocationAssessment(
      { ...basePolicy, max_accuracy_meters: 150 },
      {
        status: "provided",
        latitude: -6.2607,
        longitude: 106.8135,
        accuracy_meters: 150,
      }
    )
    expect(exactHardMax.eligible).toBe(true)
    expect(exactHardMax.verdict).toBe("verified")

    const overHardMax = personalLocationAssessment(
      { ...basePolicy, max_accuracy_meters: 150 },
      {
        status: "provided",
        latitude: -6.2607,
        longitude: 106.8135,
        accuracy_meters: 151,
      }
    )
    expect(overHardMax.eligible).toBe(false)
    expect(overHardMax.verdict).toBe("low_accuracy")
  })

  it("distinguishes verified_low_accuracy from strict cross-outlet rejection", () => {
    const edgeLocation = {
      status: "provided" as const,
      latitude: -6.26125,
      longitude: 106.8135,
      accuracy_meters: 65,
    }
    const allowed = personalLocationAssessment(basePolicy, edgeLocation)
    expect(allowed.eligible).toBe(true)
    expect(allowed.verdict).toBe("verified_low_accuracy")

    const strict = personalLocationAssessment(basePolicy, edgeLocation, {
      allowLowAccuracy: false,
    })
    expect(strict.eligible).toBe(false)
    expect(strict.verdict).toBe("low_accuracy")
  })

  it("reports outside_range with accurate copy for normal and cross-outlet flows", () => {
    const outside = {
      status: "provided" as const,
      latitude: -6.263,
      longitude: 106.8135,
      accuracy_meters: 12,
    }
    const normal = personalLocationAssessment(basePolicy, outside)
    expect(normal.eligible).toBe(false)
    expect(normal.verdict).toBe("outside_range")
    expect(normal.message).toContain("Absen ditolak.")

    const crossOutlet = personalLocationAssessment(basePolicy, outside, {
      allowLowAccuracy: false,
    })
    expect(crossOutlet.eligible).toBe(false)
    expect(crossOutlet.verdict).toBe("outside_range")
    expect(crossOutlet.message).toBe(
      "Lokasi Anda belum berada di radius Outlet tujuan."
    )
  })
})
