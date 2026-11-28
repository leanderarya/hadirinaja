import { describe, expect, it } from "vitest"
import {
  getActiveManagementDestination,
  getManagementNavigation,
  getSchedulingSection,
} from "@/lib/management-navigation"

describe("approved management navigation", () => {
  it("keeps the Owner destinations, including Persetujuan, in order", () => {
    const menu = getManagementNavigation(["owner"])
    expect(menu.map((item) => item.label)).toEqual([
      "Ringkasan",
      "Jadwal",
      "Persetujuan",
      "Presensi",
      "Karyawan",
      "Outlet",
      "Pengaturan",
    ])
    expect(menu.map((item) => item.href)).toEqual([
      "/reports",
      "/scheduling",
      "/approvals",
      "/reports/attendance",
      "/workspace#people-devices",
      "/settings/organization",
      "/settings",
    ])
  })

  it("routes every configuration child to its dedicated settings page", () => {
    const destinations = {
      shift: "/settings/shift-templates",
      kebijakan: "/settings/attendance-policy",
      kalender: "/settings/outlet-calendar",
    }
    const ownerSettings = getManagementNavigation(["owner"]).find(
      (item) => item.id === "settings"
    )
    const supervisorSettings = getManagementNavigation(["supervisor"]).find(
      (item) => item.id === "settings"
    )
    for (const [id, href] of Object.entries(destinations))
      expect(
        ownerSettings?.children?.find((item) => item.id === id)?.href
      ).toBe(href)
    expect(
      supervisorSettings?.children?.find((item) => item.id === "shift")
    ).toBeUndefined()
    for (const id of ["kebijakan", "kalender"])
      expect(
        supervisorSettings?.children?.find((item) => item.id === id)?.href
      ).toBe(destinations[id as "kebijakan" | "kalender"])
    expect(
      getManagementNavigation(["supervisor"]).map((item) => item.label)
    ).toEqual([
      "Ringkasan",
      "Tim",
      "Jadwal",
      "Persetujuan",
      "Laporan",
      "Pengaturan",
    ])
  })

  it("excludes Owner-only settings for Supervisor without hiding readable configuration", () => {
    const settings = getManagementNavigation(["supervisor"]).find(
      (item) => item.id === "settings"
    )
    expect(settings?.children?.map((item) => item.id)).toEqual([
      "kebijakan",
      "kalender",
    ])
    expect(settings?.children?.every((item) => !item.ownerOnly)).toBe(true)
  })

  it("shows kiosk settings only when the feature is enabled", () => {
    const settings = (kioskEnabled: boolean) =>
      getManagementNavigation(["owner"], kioskEnabled)
        .find((item) => item.id === "settings")
        ?.children?.map((item) => item.id)

    expect(settings(false)).not.toContain("kiosk-devices")
    expect(settings(true)).toContain("kiosk-devices")
  })

  it.each([
    [],
    ["employee"],
    ["support"],
  ])("does not create management access for roles %j", (...roles) => {
    expect(getManagementNavigation(roles.flat())).toEqual([])
  })

  it("retains Owner capabilities for multi-role membership without a role switch", () => {
    expect(getManagementNavigation(["employee", "owner"])).toEqual(
      getManagementNavigation(["owner"])
    )
  })

  it("keeps secondary screens from falsely activating a mobile shortcut", () => {
    expect(getActiveManagementDestination("attendance-report")).toBe(
      "reporting"
    )
    expect(getActiveManagementDestination("audit")).toBe("reporting")
    expect(getActiveManagementDestination("workspace", "#organization")).toBe(
      "settings"
    )
    expect(getActiveManagementDestination("workspace", "#people-devices")).toBe(
      "team"
    )
    expect(getActiveManagementDestination("access")).toBe("settings")
  })

  it("selects one Owner destination for nested pages and workspace anchors", () => {
    expect(getActiveManagementDestination("reports", "", ["owner"])).toBe(
      "overview"
    )
    expect(
      getActiveManagementDestination("attendance-report", "", ["owner"])
    ).toBe("attendance")
    expect(getActiveManagementDestination("audit", "", ["owner"])).toBe(
      "attendance"
    )
    expect(getActiveManagementDestination("approvals", "", ["owner"])).toBe(
      "requests"
    )
    expect(getActiveManagementDestination("workspace", "", ["owner"])).toBe(
      "employees"
    )
    expect(
      getActiveManagementDestination("workspace", "#people-devices", ["owner"])
    ).toBe("employees")
    expect(
      getActiveManagementDestination("workspace", "#organization", ["owner"])
    ).toBe("outlet")
    expect(
      getActiveManagementDestination("workspace", "#kiosk-devices", ["owner"])
    ).toBe("settings")
    expect(getActiveManagementDestination("outlet", "", ["owner"])).toBe(
      "outlet"
    )
    expect(
      getActiveManagementDestination("scheduling", "#kebijakan", ["owner"])
    ).toBe("settings")
  })

  it("deep-links existing scheduling tabs without inventing routes", () => {
    expect(getSchedulingSection("#kalender")).toBe("kalender")
    expect(getSchedulingSection("#unknown")).toBe("jadwal")
    expect(getActiveManagementDestination("scheduling", "#kebijakan")).toBe(
      "settings"
    )
    expect(getActiveManagementDestination("scheduling")).toBe("schedule")
  })
})

describe("B1 landing", () => {
  it("links managers to their existing role-specific landing", () => {
    for (const role of ["owner", "supervisor"])
      expect(
        getManagementNavigation([role]).find((item) => item.id === "settings")
          ?.href
      ).toBe("/settings")
    expect(getActiveManagementDestination("settings", "", ["owner"])).toBe(
      "settings"
    )
  })
})

describe("active destination always exists in the menu", () => {
  const pages = [
    ["reports", ""],
    ["approvals", ""],
    ["attendance-report", ""],
    ["audit", ""],
    ["scheduling", ""],
    ["scheduling", "#kebijakan"],
    ["workspace", ""],
    ["workspace", "#organization"],
    ["workspace", "#kiosk-devices"],
    ["settings", ""],
    ["access", ""],
  ] as const

  it.each([["owner"], ["supervisor"]])("for %s", (role) => {
    const ids = getManagementNavigation([role]).map((item) => item.id)
    for (const [page, hash] of pages)
      expect(ids).toContain(getActiveManagementDestination(page, hash, [role]))
  })

  it("maps Owner approvals to Persetujuan and the attendance report to Presensi", () => {
    expect(getActiveManagementDestination("approvals", "", ["owner"])).toBe(
      "requests"
    )
    expect(
      getActiveManagementDestination("attendance-report", "", ["owner"])
    ).toBe("attendance")
  })
})
