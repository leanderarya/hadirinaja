// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { routeTree } from "@/routeTree.gen"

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
// The root shell mounts the devtools in DEV; render nothing so unmount is clean.
vi.mock("@tanstack/react-devtools", () => ({
  TanStackDevtools: () => null,
}))
vi.mock("@tanstack/react-router-devtools", () => ({
  TanStackRouterDevtoolsPanel: () => null,
}))
vi.mock("agentation", () => ({ Agentation: () => null }))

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

const BOARD = {
  date: "2026-11-28",
  outlets: [
    {
      id: 3,
      name: "Outlet Utama",
      address: null,
      latitude: null,
      longitude: null,
      radius_meters: 100,
    },
  ],
  employees: [
    {
      employee_id: 11,
      name: "Karyawan Satu",
      outlet_id: 3,
      photo_url: null,
      state: "bekerja",
      session: {
        id: 250,
        check_in_at: "2026-11-28T01:00:00+00:00",
        check_out_at: null,
        status: "open",
        review_indicators: [],
        check_in: null,
        check_out: null,
      },
    },
  ],
}

const REPORT = { data: [], pagination: { has_more: false } }

function respond() {
  apiRequest.mockImplementation((path: string) => {
    if (path === "/auth/me") return Promise.resolve(SESSION)
    if (path === "/management/approvals")
      return Promise.resolve({ pending_count: 0, requests: [] })
    if (path.startsWith("/management/attendance/board"))
      return Promise.resolve(BOARD)
    if (path.startsWith("/management/reports/attendance"))
      return Promise.resolve(REPORT)
    if (path.startsWith("/management/organization"))
      return Promise.resolve({ outlets: [], tenant: SESSION.active_membership.tenant })
    return Promise.resolve({})
  })
}

function boardCalls() {
  return apiRequest.mock.calls.filter(([path]) =>
    String(path).startsWith("/management/attendance/board")
  )
}

const originalLocation = window.location

beforeEach(() => {
  apiRequest.mockReset()
  respond()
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

function makeRouter(url: string) {
  return createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [url] }),
    defaultPreload: false,
  })
}

describe("backoffice navigation keeps the shell and caches page data", () => {
  it("hari-ini → rekap → hari-ini keeps the sidebar and re-shows data instantly", async () => {
    const router = makeRouter("/hari-ini")
    render(<RouterProvider router={router} />)

    // First visit loads the board and the shell.
    await screen.findByRole("navigation", {
      name: "Navigasi Backoffice",
    })
    expect((await screen.findAllByText("Karyawan Satu")).length).toBeGreaterThan(
      0
    )
    expect(boardCalls()).toHaveLength(1)

    // Navigate to Rekap client-side.
    act(() => {
      void router.navigate({ to: "/rekap" })
    })
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/rekap")
    })
    expect(
      await screen.findByRole("region", { name: "Rekap kehadiran" })
    ).toBeTruthy()
    // The sidebar is present on Rekap and no full-screen loading frame was
    // shown: the cached session renders the shell synchronously.
    expect(
      screen.getByRole("navigation", { name: "Navigasi Backoffice" })
    ).toBeTruthy()
    expect(screen.queryByText(/Memuat (hari ini|rekap)/i)).toBeNull()

    // Navigate back to Hari ini: the cached board shows without a new fetch.
    act(() => {
      void router.navigate({ to: "/hari-ini" })
    })
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/hari-ini")
    })
    // Data is already on screen — no BackofficeStatusFrame.
    expect(screen.getAllByText("Karyawan Satu").length).toBeGreaterThan(0)
    expect(screen.queryByText(/Memuat hari ini/i)).toBeNull()
    // The board was not refetched: the cache served it.
    expect(boardCalls()).toHaveLength(1)
    // Still exactly one shell (the sidebar is shared, not remounted per page).
    expect(
      within(
        screen.getByRole("navigation", { name: "Navigasi Backoffice" })
      ).getAllByRole("link").length
    ).toBe(6)
  })
})
