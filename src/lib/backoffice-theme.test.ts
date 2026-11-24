import { describe, expect, it } from "vitest"

import {
  isBackofficePath,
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
    "/approvals",
    "/access",
    "/settings",
    "/settings/shift-templates",
    "/workspace",
    "/ui-kit",
    "/dev-backoffice-preview",
    "/dev-scheduling-preview",
  ])("uses the Nexus theme on management path %s", (pathname) => {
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
  ])("keeps the default theme on %s", (pathname) => {
    expect(themeForPath(pathname)).toBeUndefined()
    expect(isBackofficePath(pathname)).toBe(false)
  })
})
