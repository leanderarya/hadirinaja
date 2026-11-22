import { describe, expect, it } from "vitest"
import {
  getActiveManagementDestination,
  getManagementNavigation,
  getSchedulingSection,
} from "@/lib/management-navigation"

describe("approved management navigation", () => {
  it("keeps the six Owner destinations in the approved order", () => {
    const menu = getManagementNavigation(["owner"])
    expect(menu.map((item) => item.label)).toEqual([
      "Ringkasan",
      "Jadwal",
      "Presensi",
      "Karyawan",
      "Outlet",
      "Pengaturan",
    ])
    expect(menu.map((item) => item.href)).toEqual([
      "/reports",
      "/scheduling",
      "/reports/attendance",
      "/workspace#people-devices",
      "/settings/organization",
      "/settings",
    ])
  })

  it("keeps the Owner settings entry and Supervisor menu unchanged", () => {
    const shiftHref = (role: string) => getManagementNavigation([role]).find(item => item.id === "settings")?.children?.find(item => item.id === "shift")?.href
    expect(shiftHref("owner")).toBe("/settings/shift-templates")
    expect(shiftHref("supervisor")).toBe("/scheduling#shift")
    expect(getManagementNavigation(["supervisor"]).map(item => item.label)).toEqual([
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
      "shift",
      "kebijakan",
      "kalender",
    ])
    expect(settings?.children?.every((item) => !item.ownerOnly)).toBe(true)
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
      "attendance"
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
