import { describe, expect, it } from "vitest"

import {
  LEGACY_REDIRECTS,
  legacyRedirectFor,
  rekapSearchFromLegacy,
} from "./legacy-redirects"

const REDIRECT_CASES: Array<[string, string]> = [
  ["/reports", "/hari-ini"],
  ["/reports/attendance", "/rekap"],
  ["/reports/audit", "/lainnya"],
  ["/approvals", "/perlu-ditindak"],
  ["/access", "/karyawan"],
  ["/workspace", "/karyawan"],
  ["/settings", "/outlet"],
  ["/settings/organization", "/outlet"],
  ["/settings/attendance-policy", "/outlet"],
  ["/settings/shift-templates", "/jadwal"],
  ["/settings/outlet-calendar", "/jadwal"],
  ["/settings/kiosk-devices", "/lainnya"],
]

describe("legacy redirect map", () => {
  it.each(REDIRECT_CASES)("maps %s to %s", (from, to) => {
    expect(legacyRedirectFor(from)).toEqual(expect.objectContaining({ to }))
  })

  it("ignores a trailing slash", () => {
    expect(legacyRedirectFor("/reports/")).toEqual({ to: "/hari-ini" })
  })

  it("leaves routes that must not move alone", () => {
    for (const path of [
      "/attendance",
      "/requests",
      "/profile",
      "/login",
      "/select-tenant",
      "/activate",
      "/reset-password",
      "/ubah-email",
      "/kiosk",
      "/scheduling",
      "/hari-ini",
      "/jadwal",
      "/rekap",
    ])
      expect(legacyRedirectFor(path)).toBeNull()
    expect(Object.keys(LEGACY_REDIRECTS)).toContain("/settings/shift-templates")
  })
})

describe("rekapSearchFromLegacy", () => {
  it("keeps valid from/to/status and drops everything else", () => {
    expect(
      rekapSearchFromLegacy({
        from: "2026-11-01",
        to: "2026-11-24",
        status: "present",
        page: "3",
      })
    ).toEqual({ from: "2026-11-01", to: "2026-11-24", status: "present" })
  })

  it("drops invalid dates", () => {
    expect(
      rekapSearchFromLegacy({ from: "2026-02-30", to: "2026-11-24" })
    ).toEqual({ from: undefined, to: "2026-11-24", status: undefined })
  })
})
