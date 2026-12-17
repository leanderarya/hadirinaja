import { describe, expect, it } from "vitest"

import {
  claimDefaultTheme,
  isBackofficePath,
  isDefaultThemeClaimed,
  themeForLocation,
  themeForPath,
} from "./backoffice-theme"

describe("themeForLocation", () => {
  it("lets only the UI kit opt out of the Nexus theme", () => {
    expect(themeForLocation("/ui-kit", "default")).toBeUndefined()
    expect(themeForLocation("/ui-kit", undefined)).toBe("nexus")
    expect(themeForLocation("/reports", "default")).toBe("nexus")
    expect(themeForLocation("/attendance", undefined)).toBeUndefined()
  })
})

describe("themeForPath", () => {
  it.each([
    "/reports",
    "/reports/attendance",
    "/reports/audit",
    "/scheduling",
    "/jadwal",
    "/approvals",
    "/access",
    "/settings",
    "/settings/shift-templates",
    "/workspace",
    "/ui-kit",
    "/dev-backoffice-preview",
    "/dev-backoffice-approvals",
    "/dev-backoffice-hari-ini",
    "/dev-backoffice-lainnya",
    "/dev-scheduling-preview",
  ])("uses the Nexus theme on management path %s", (pathname) => {
    expect(themeForPath(pathname)).toBe("nexus")
  })

  it.each([
    "/dev-backoffice-preview",
    "/dev-backoffice-approvals",
    "/dev-backoffice-hari-ini",
    "/dev-backoffice-perlu-ditindak",
    "/dev-backoffice-rekap",
    "/dev-backoffice-karyawan",
    "/dev-backoffice-outlet",
    "/dev-backoffice-lainnya",
    "/dev-backoffice-jadwal",
    "/dev-backoffice-karyawan/emp-1",
  ])("resolves every DEV backoffice route %s to Nexus", (pathname) => {
    expect(themeForPath(pathname)).toBe("nexus")
  })

  it.each([
    "/",
    "/login",
    "/attendance",
    "/requests",
    "/profile",
    "/kiosk",
    "/select-tenant",
    "/activate",
    "/dev-employee-mobile-prototype",
    "/reportsx",
    "/settingsfoo",
    "/dev-backoffice-",
    "/dev-backoffice",
  ])("keeps the default theme on %s", (pathname) => {
    expect(themeForPath(pathname)).toBeUndefined()
    expect(isBackofficePath(pathname)).toBe(false)
  })
})

describe("claimDefaultTheme", () => {
  it("holds the default theme until every claim is released", () => {
    expect(isDefaultThemeClaimed()).toBe(false)
    const first = claimDefaultTheme()
    const second = claimDefaultTheme()
    expect(isDefaultThemeClaimed()).toBe(true)
    first()
    first()
    expect(isDefaultThemeClaimed()).toBe(true)
    second()
    expect(isDefaultThemeClaimed()).toBe(false)
  })
})
