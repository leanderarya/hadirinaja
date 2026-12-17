import { describe, expect, it } from "vitest"

import {
  getActiveManagementDestination,
  getManagementNavigation,
  getManagementNavigationGroups,
  getSchedulingSection,
} from "@/lib/management-navigation"

const FINAL_MENU = {
  Absen: ["Hari ini", "Jadwal", "Perlu ditindak", "Rekap"],
  Organisasi: ["Karyawan", "Outlet"],
  Lainnya: ["Lainnya"],
}

const FINAL_HREFS: Record<string, string> = {
  "Hari ini": "/hari-ini",
  Jadwal: "/jadwal",
  "Perlu ditindak": "/perlu-ditindak",
  Rekap: "/rekap",
  Karyawan: "/karyawan",
  Outlet: "/outlet",
  Lainnya: "/lainnya",
}

describe("final backoffice menu", () => {
  it.each([
    ["owner"],
    ["supervisor"],
  ])("groups the final menu for %s", (role) => {
    const groups = getManagementNavigationGroups([role])
    expect(
      Object.fromEntries(
        groups.map((group) => [
          group.label,
          group.items.map((item) => item.label),
        ])
      )
    ).toEqual(FINAL_MENU)
  })

  it("links every item to its production route", () => {
    for (const item of getManagementNavigation(["owner"]))
      expect(item.href).toBe(FINAL_HREFS[item.label])
  })

  it("has no Ringkasan entry anymore", () => {
    expect(
      getManagementNavigation(["owner"]).some(
        (item) => item.label === "Ringkasan"
      )
    ).toBe(false)
  })

  it("hides the kiosk entry unless the flag is on", () => {
    const labels = (kioskEnabled: boolean) =>
      getManagementNavigation(["owner"], kioskEnabled).map((item) => item.label)
    expect(labels(false)).not.toContain("Kiosk dan perangkat")
    expect(labels(true)).toContain("Kiosk dan perangkat")
  })

  it("never exposes the kiosk entry to Supervisor even when enabled", () => {
    expect(
      getManagementNavigation(["supervisor"], true).map((item) => item.label)
    ).not.toContain("Kiosk dan perangkat")
  })

  it.each([
    [[]],
    [["employee"]],
    [["support"]],
  ])("does not create management access for roles %j", (...roles) => {
    expect(getManagementNavigation(roles.flat())).toEqual([])
  })

  it("retains Owner capabilities for a multi-role membership", () => {
    expect(getManagementNavigation(["employee", "owner"])).toEqual(
      getManagementNavigation(["owner"])
    )
  })
})

describe("active destination", () => {
  it("maps retired pages onto the final destinations", () => {
    expect(getActiveManagementDestination("reports")).toBe("hari-ini")
    expect(getActiveManagementDestination("approvals")).toBe("perlu-ditindak")
    expect(getActiveManagementDestination("attendance-report")).toBe("rekap")
    expect(getActiveManagementDestination("audit")).toBe("lainnya")
    expect(getActiveManagementDestination("settings")).toBe("lainnya")
    expect(getActiveManagementDestination("scheduling")).toBe("jadwal")
    expect(getActiveManagementDestination("access")).toBe("karyawan")
    expect(getActiveManagementDestination("workspace")).toBe("karyawan")
    expect(getActiveManagementDestination("workspace", "#organization")).toBe(
      "outlet"
    )
  })

  it("keeps every destination inside the rendered menu", () => {
    const pages = [
      "hari-ini",
      "perlu-ditindak",
      "rekap",
      "karyawan",
      "outlet",
      "lainnya",
      "reports",
      "approvals",
      "attendance-report",
      "audit",
      "scheduling",
      "settings",
      "access",
      "workspace",
    ] as const
    for (const role of [["owner"], ["supervisor"]]) {
      const ids = getManagementNavigation(role).map((item) => item.id)
      for (const page of pages)
        expect(ids).toContain(getActiveManagementDestination(page, "", role))
    }
  })
})

describe("scheduling sections", () => {
  it("deep-links existing scheduling tabs without inventing routes", () => {
    expect(getSchedulingSection("#kalender")).toBe("kalender")
    expect(getSchedulingSection("#unknown")).toBe("jadwal")
  })
})
