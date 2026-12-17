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
import { KaryawanPage } from "@/routes/karyawan/-page"
import { LainnyaPage } from "@/routes/lainnya/-page"
import { OutletPage } from "@/routes/outlet/-page"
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
  [
    PerluDitindakPage,
    PerluDitindakPageBody,
    "Perlu ditindak",
    "Antrean perlu ditindak",
    false,
  ],
  [RekapPage, RekapPageBody, "Rekap", "Rekap kehadiran", false],
] as const

beforeEach(() => {
  apiRequest.mockReset()
  apiRequest.mockImplementation(async (path: string) => {
    if (path === "/management/approvals")
      return { pending_count: 0, requests: [] }
    if (path === "/management/organization")
      return { outlets: [], tenant: { id: 2, name: "Kopi Contoh" } }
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
    // Pages still on the T0 frame say "Memuat…"; filled pages do not.
    if (placeholder) expect(screen.getByText("Memuat…")).toBeTruthy()
    expect(PageBody).toBeTypeOf("function")
  })

  it("renders Lainnya inside the shell rather than the empty slot", async () => {
    render(<LainnyaPage />)
    expect(await screen.findByRole("heading", { name: "Lainnya" })).toBeTruthy()
    const nav = screen.getByRole("navigation", {
      name: "Navigasi Backoffice",
    })
    const current = within(nav)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page")
    expect(current).toHaveLength(1)
    expect(current[0]?.textContent?.trim()).toBe("Lainnya")
  })

  it("renders the Outlet page with its real body, not a placeholder", async () => {
    apiRequest.mockImplementation((path: string) => {
      if (path === "/auth/me") return Promise.resolve(SESSION)
      if (path === "/management/organization")
        return Promise.resolve({
          tenant: { id: 2, name: "Kopi Contoh" },
          roles: ["owner"],
          business_units: [{ id: 2, name: "Pusat" }],
          outlets: [],
          employee_count: 0,
        })
      if (path === "/management/access") return Promise.resolve({ members: [] })
      if (path.startsWith("/management/scheduling/policies"))
        return Promise.resolve({
          effective_date: "2026-11-28",
          effective: {
            effective_from: null,
            configuration: null,
            tenant_default: null,
            outlet_overrides: {},
            tenant_version_id: null,
            outlet_version_id: null,
          },
          history: null,
        })
      return Promise.reject(new Error(`Unexpected request: ${path}`))
    })
    render(<OutletPage />)
    expect(await screen.findByRole("heading", { name: "Outlet" })).toBeTruthy()
    const nav = screen.getByRole("navigation", { name: "Navigasi Backoffice" })
    const current = within(nav)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page")
    expect(current.map((link) => link.textContent?.trim())).toEqual(["Outlet"])
    expect(await screen.findByText("Belum ada outlet")).toBeTruthy()
    expect(screen.queryByText("Memuat…")).toBeNull()
  })

  it("renders the wired Karyawan page inside the shell", async () => {
    render(<KaryawanPage />)
    expect(
      await screen.findByRole("heading", { name: "Karyawan" })
    ).toBeTruthy()
    const nav = screen.getByRole("navigation", {
      name: "Navigasi Backoffice",
    })
    expect(
      within(nav)
        .getAllByRole("link")
        .filter((link) => link.getAttribute("aria-current") === "page")[0]
        ?.textContent?.trim()
    ).toBe("Karyawan")
  })

  it("renders Hari ini with the live board instead of the placeholder", async () => {
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return SESSION
      if (path.startsWith("/management/attendance/board")) {
        return { date: "2026-11-28", outlets: [], employees: [] }
      }
      throw new Error(`unexpected path ${path}`)
    })
    render(<HariIniPage />)
    expect(
      await screen.findByRole("heading", { name: "Hari ini" })
    ).toBeTruthy()
    expect(await screen.findByText("Belum ada outlet")).toBeTruthy()
    expect(screen.queryByText("Memuat…")).toBeNull()
    expect(HariIniPageBody).toBeTypeOf("function")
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
      "/jadwal",
      "/perlu-ditindak",
      "/rekap",
      "/karyawan",
      "/outlet",
      "/lainnya",
    ])
  })
})
