import { describe, expect, it } from "vitest"
import {
  ADVANCED_RULE_KEYS,
  changeOn,
  changeStatus,
  changeSummary,
  clampRadius,
  countOverridesInKeys,
  effectiveRules,
  formatPolicyRuleValue,
  formatRule,
  FULL_POLICY_DEFAULTS,
  fullChangeSummary,
  hasCustomRuleOverrides,
  orgRules,
  outsideCount,
  overridesOn,
  ruleSummary,
  scheduledChange,
  settingsRowSummary,
  validatePolicyNumberInput,
  visibleRuleKeys,
  whenLabel,
} from "./-rules"
import type { Outlet, PolicyChange } from "./-types"

const TODAY = "2026-11-28"
const TOMORROW = "2026-11-29"

const CHANGES: PolicyChange[] = [
  {
    id: "org-1",
    scope: "org",
    effectiveFrom: "2026-09-01",
    actor: "Owner",
    reason: "awal",
    values: {
      radiusMeters: 100,
      photoRequired: true,
      forgotCheckoutHours: 16,
      attendanceMode: "personal",
      lateToleranceMinutes: 5,
    },
  },
  {
    id: "a-1",
    scope: "a",
    effectiveFrom: "2026-10-01",
    actor: "Owner",
    reason: "mal",
    values: { radiusMeters: 50 },
  },
  {
    id: "a-2",
    scope: "a",
    effectiveFrom: TOMORROW,
    actor: "Owner",
    reason: "baru",
    values: { radiusMeters: 25 },
  },
]

describe("radius helpers", () => {
  it("clamps to 10–500 m in steps of 5", () => {
    expect(clampRadius(5)).toBe(10)
    expect(clampRadius(73)).toBe(75)
    expect(clampRadius(900)).toBe(500)
    expect(clampRadius(Number.NaN)).toBe(10)
  })

  it("counts check-ins beyond a radius", () => {
    const outlet: Outlet = {
      id: "a",
      name: "A",
      address: "",
      latitude: null,
      longitude: null,
      employeeCount: 3,
      checkInDistances: [10, 30, 50],
    }
    expect(outsideCount(outlet, 20)).toBe(2)
    expect(outsideCount(outlet, 100)).toBe(0)
  })
})

describe("rule resolution", () => {
  it("resolves the change in force and the next scheduled one", () => {
    expect(changeOn(CHANGES, "a", TODAY)?.id).toBe("a-1")
    expect(scheduledChange(CHANGES, "a", TODAY)?.id).toBe("a-2")
    expect(scheduledChange(CHANGES, "org", TODAY)).toBeUndefined()
  })

  it("merges outlet overrides onto the organization rules", () => {
    expect(effectiveRules(CHANGES, "a", TODAY)).toEqual({
      radiusMeters: 50,
      photoRequired: true,
      forgotCheckoutHours: 16,
      attendanceMode: "personal",
      lateToleranceMinutes: 5,
    })
    expect(overridesOn(CHANGES, "a", TODAY)).toEqual({ radiusMeters: 50 })
    expect(overrideMissing(CHANGES)).toEqual({})
  })

  it("falls back to the backend defaults without any version", () => {
    expect(orgRules([], TODAY).radiusMeters).toBe(100)
    expect(overridesOn(CHANGES, "a", "2026-09-15")).toEqual({})
  })

  it("labels a change as scheduled, active, previous or cancelled", () => {
    expect(changeStatus(CHANGES[2], CHANGES, TODAY)).toBe("scheduled")
    expect(changeStatus(CHANGES[1], CHANGES, TODAY)).toBe("active")
    expect(
      changeStatus(
        { ...CHANGES[1], id: "a-0", effectiveFrom: "2026-08-01" },
        CHANGES,
        TODAY
      )
    ).toBe("previous")
    expect(
      changeStatus({ ...CHANGES[2], cancelled: true }, CHANGES, TODAY)
    ).toBe("cancelled")
  })

  it("hides lateness unless the tenant uses schedules", () => {
    expect(visibleRuleKeys(false)).not.toContain("lateToleranceMinutes")
    expect(visibleRuleKeys(true)).toContain("lateToleranceMinutes")
  })

  it("formats rule values and summaries", () => {
    expect(formatRule("radiusMeters", 75)).toBe("75 m")
    expect(formatRule("photoRequired", true)).toBe("Wajib")
    expect(formatRule("forgotCheckoutHours", 16)).toBe("16 jam")
    expect(formatRule("lateToleranceMinutes", 0)).toBe("Tanpa toleransi")
    expect(
      ruleSummary({
        radiusMeters: 100,
        photoRequired: false,
        forgotCheckoutHours: 16,
        attendanceMode: "personal",
        lateToleranceMinutes: 5,
      })
    ).toBe("Radius 100 m · Foto tidak wajib · Tutup 16 j")
    expect(settingsRowSummary(FULL_POLICY_DEFAULTS)).toBe(
      "Radius 100 m · Toleransi 5 mnt · Dari HP karyawan"
    )
  })

  it("validates all numeric fields against policy-editor bounds", () => {
    expect(validatePolicyNumberInput("radiusMeters", "10")).toBe("")
    expect(validatePolicyNumberInput("radiusMeters", "5000")).toBe("")
    expect(validatePolicyNumberInput("radiusMeters", "9")).toContain("10–5000")
    expect(validatePolicyNumberInput("maxAccuracyMeters", "35")).toBe("")
    expect(validatePolicyNumberInput("maxAccuracyMeters", "151")).toContain(
      "10–150"
    )
    expect(validatePolicyNumberInput("lateToleranceMinutes", "0")).toBe("")
    expect(validatePolicyNumberInput("lateToleranceMinutes", "181")).toContain(
      "0–180"
    )
    expect(validatePolicyNumberInput("earlyMinutes", "360")).toBe("")
    expect(validatePolicyNumberInput("lateMinutes", "1.5")).toContain("0–360")
    expect(validatePolicyNumberInput("retroactiveRequestLimitDays", "31")).toContain(
      "0–30"
    )
    expect(validatePolicyNumberInput("minimumNoticeHours", "")).toContain("0–168")
  })

  it("formats and summarizes full 11-field changes and override counts", () => {
    expect(formatPolicyRuleValue("maxAccuracyMeters", 35)).toBe("35 m")
    expect(formatPolicyRuleValue("retroactiveRequestLimitDays", 7)).toBe("7 hari")
    expect(formatPolicyRuleValue("minimumNoticeHours", 24)).toBe("24 jam")
    expect(
      fullChangeSummary({ maxAccuracyMeters: 35 }, FULL_POLICY_DEFAULTS, "a")
    ).toBe("Batas akurasi GPS 50 m → 35 m")
    expect(fullChangeSummary({}, FULL_POLICY_DEFAULTS, "a")).toBe(
      "Kembali ikut semua outlet"
    )
    expect(fullChangeSummary(FULL_POLICY_DEFAULTS, FULL_POLICY_DEFAULTS, "org")).toBe(
      "Radius 100 m · Toleransi 5 mnt · Dari HP karyawan"
    )
    expect(hasCustomRuleOverrides({ maxAccuracyMeters: 35 })).toBe(true)
    expect(hasCustomRuleOverrides({})).toBe(false)
    expect(
      countOverridesInKeys(
        { radiusMeters: 50, maxAccuracyMeters: 35, earlyMinutes: 30 },
        ADVANCED_RULE_KEYS
      )
    ).toBe(2)
  })

  it("describes a change against the previous values", () => {
    expect(
      changeSummary(
        { radiusMeters: 25 },
        {
          radiusMeters: 50,
          photoRequired: true,
          forgotCheckoutHours: 16,
          attendanceMode: "personal",
          lateToleranceMinutes: 5,
        },
        false
      )
    ).toBe("Radius absen 50 m → 25 m")
    expect(
      changeSummary(
        {},
        {
          radiusMeters: 50,
          photoRequired: true,
          forgotCheckoutHours: 16,
          attendanceMode: "personal",
          lateToleranceMinutes: 5,
        },
        false
      )
    ).toBe("Kembali mengikuti organisasi")
  })

  it("describes a moved outlet point in plain Indonesian", () => {
    const base = {
      radiusMeters: 50,
      photoRequired: true,
      forgotCheckoutHours: 16,
      attendanceMode: "personal" as const,
      lateToleranceMinutes: 5,
      latitude: -6.9667,
      longitude: 110.4167,
    }
    expect(
      changeSummary({ latitude: -6.966385, longitude: 110.4167 }, base, false)
    ).toBe("Titik outlet dipindah ±35 m")
    expect(
      changeSummary(
        { latitude: -6.96, longitude: 110.41 },
        { ...base, latitude: null, longitude: null },
        false
      )
    ).toBe("Titik outlet ditetapkan")
  })

  it("calls tomorrow besok and any other day its date", () => {
    expect(whenLabel(TOMORROW, TOMORROW)).toBe("besok")
    expect(whenLabel("2026-12-03", TOMORROW)).toMatch(/3 Des/)
  })
})

function overrideMissing(changes: PolicyChange[]) {
  return overridesOn(changes, "unknown", TODAY)
}
