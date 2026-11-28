// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { apiRequest, logout } = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  logout: vi.fn().mockResolvedValue(undefined),
}))

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiRequest,
}))
vi.mock("@/components/management-sidebar", () => ({
  useLogout: () => ({ busy: false, error: "", logout }),
}))

import { HariIniPage, HariIniPageBody } from "@/routes/hari-ini/-page"
import { KaryawanPage, KaryawanPageBody } from "@/routes/karyawan/-page"
import { LainnyaPage, LainnyaPageBody } from "@/routes/lainnya/-page"
import { OutletPage, OutletPageBody } from "@/routes/outlet/-page"
import {
  PerluDitindakPage,
  PerluDitindakPageBody,
} from "@/routes/perlu-ditindak/-page"
import { RekapPage, RekapPageBody } from "@/routes/rekap/-page"

const originalLocation = window.location

const SESSION = {
  user: { id: 1, name: "Sari Pemilik", email: "sari@example.test" },
  features: { kiosk_enabled: false },
  memberships: [],
  active_membership: {
    id: 3,
    tenant: { id: 2, name: "Kopi Contoh" },
    roles: ["owner"],
  },
}

const PAGES = [
  [HariIniPage, HariIniPageBody, "Hari ini", "Papan kehadiran hari ini", true],
  [
    PerluDitindakPage,
    PerluDitindakPageBody,
    "Perlu ditindak",
    "Antrean perlu ditindak",
    true,
  ],
  [RekapPage, RekapPageBody, "Rekap", "Rekap kehadiran", false],
  [KaryawanPage, KaryawanPageBody, "Karyawan", "Daftar karyawan", true],
  [OutletPage, OutletPageBody, "Outlet", "Daftar outlet", true],
  [LainnyaPage, LainnyaPageBody, "Lainnya", "Lainnya", true],
] as const

beforeEach(() => {
  apiRequest.mockReset()
  apiRequest.mockImplementation(async (path: string) => {
    // Rekap loads every page of the attendance report.
    if (path.startsWith("/management/reports/attendance"))
      return {
        data: [],
        pagination: {
          current_page: 1,
          last_page: 1,
          has_more: false,
        },
      }
    return SESSION
  })
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...originalLocation, assign: vi.fn() },
  })
})
afterEach(() => {
  cleanup()
  Object.defineProperty(window, "location", {
    configurable: true,
    value: originalLocation,
  })
})

describe("production backoffice routes", () => {
  it.each(
    PAGES
  )("%#: renders the shell with an active item and the body slot", async (Page, PageBody, title, bodyLabel, placeholder) => {
    render(<Page />)
    expect(await screen.findByRole("heading", { name: title })).toBeTruthy()
    const nav = screen.getByRole("navigation", {
      name: "Navigasi Backoffice",
    })
    const current = within(nav)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page")
    expect(current).toHaveLength(1)
    expect(current[0]?.textContent?.trim()).toBe(title)
    expect(await screen.findByRole("region", { name: bodyLabel })).toBeTruthy()
    // Pages still on the T0 frame say "Memuat…"; a filled page does not.
    if (placeholder) expect(screen.getByText("Memuat…")).toBeTruthy()
    expect(PageBody).toBeTypeOf("function")
  })

  it("routes the menu to the production URLs", async () => {
    render(<RekapPage />)
    const nav = await screen.findByRole("navigation", {
      name: "Navigasi Backoffice",
    })
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href"))
    ).toEqual([
      "/hari-ini",
      "/perlu-ditindak",
      "/rekap",
      "/karyawan",
      "/outlet",
      "/lainnya",
    ])
  })
})
