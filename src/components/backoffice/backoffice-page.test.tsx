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

import { resetSwrCache, revalidate } from "@/lib/backoffice/swr-cache"
import { swrKeys } from "@/lib/backoffice/swr-keys"
import { fetchSchedulingHealth } from "@/routes/jadwal/-api"
import { BackofficePage, useBackofficePageSession } from "./backoffice-page"
import { clearBackofficeSessionStore } from "./backoffice-session-store"

function SessionProbe() {
  const session = useBackofficePageSession()
  return <p>Peran: {session.roles.join(",")}</p>
}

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

beforeEach(() => {
  clearBackofficeSessionStore()
  resetSwrCache()
  apiRequest.mockReset()
  apiRequest.mockImplementation(async (path: string) => {
    if (path === "/auth/me") return SESSION
    if (path === "/management/scheduling/health") {
      return {
        generated_at: "2026-12-14T02:00:00Z",
        timezone: "Asia/Jakarta",
        outlets: [],
      }
    }
    return {}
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

describe("BackofficePage", () => {
  it("renders the shell and page header for a manager", async () => {
    render(
      <BackofficePage activeRoute="rekap" title="Rekap">
        <p>Isi halaman</p>
      </BackofficePage>
    )
    expect(await screen.findByRole("heading", { name: "Rekap" })).toBeTruthy()
    expect(screen.getByText("Isi halaman")).toBeTruthy()
    expect(
      screen.getByRole("navigation", { name: "Navigasi Backoffice" })
    ).toBeTruthy()
    expect(screen.getByText("Sari Pemilik")).toBeTruthy()
    expect(
      within(screen.getByRole("navigation", { name: "Navigasi Backoffice" }))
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

  it("shows a loading state before the session resolves", () => {
    apiRequest.mockReturnValue(new Promise(() => undefined))
    render(
      <BackofficePage activeRoute="hari-ini" title="Hari ini">
        <p>Isi halaman</p>
      </BackofficePage>
    )
    expect(screen.getByRole("status").textContent).toContain("Memuat")
    expect(screen.queryByText("Isi halaman")).toBeNull()
  })

  it("exposes the loaded session to page bodies without refetching", async () => {
    render(
      <BackofficePage activeRoute="karyawan" title="Karyawan">
        <SessionProbe />
      </BackofficePage>
    )
    expect(await screen.findByText("Peran: owner")).toBeTruthy()
    expect(
      apiRequest.mock.calls.filter(([path]) => path === "/auth/me")
    ).toHaveLength(1)
  })

  it("shows a retryable error state on a failed load", async () => {
    apiRequest.mockRejectedValue(new Error("jaringan putus"))
    render(
      <BackofficePage activeRoute="hari-ini" title="Hari ini">
        <p>Isi halaman</p>
      </BackofficePage>
    )
    expect(await screen.findByRole("alert")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Coba lagi" })).toBeTruthy()
  })

  it("shows Jadwal menu count when health has issues, hides it at 0 or on error, and updates after refreshHealth", async () => {
    let healthOutlets = [
      {
        outlet_id: 1,
        name: "Kopi Kemang",
        active: true,
        planner_start_on: "2026-12-14",
        this_week: { week_start: "2026-12-14", status: "published" },
        next_week: {
          week_start: "2026-12-21",
          status: "published",
          deficits: [
            {
              work_date: "2026-12-22",
              required: 2,
              assigned: 1,
              missing: 1,
            },
          ],
        },
        unscheduled_employees: [],
        unscheduled_sessions_this_week: 2,
      },
    ]

    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return SESSION
      if (path === "/management/scheduling/health") {
        return {
          generated_at: "2026-12-14T02:00:00Z",
          timezone: "Asia/Jakarta",
          outlets: healthOutlets,
        }
      }
      return {}
    })

    const { unmount } = render(
      <BackofficePage activeRoute="hari-ini" title="Hari ini">
        <p>Isi halaman</p>
      </BackofficePage>
    )

    const nav = await screen.findByRole("navigation", {
      name: "Navigasi Backoffice",
    })
    expect(
      await within(nav).findByRole("link", { name: "Jadwal 2" })
    ).toBeTruthy()

    // Simulate refreshHealth() after resolving issues -> count disappears without reload
    healthOutlets = []
    await revalidate(
      swrKeys.jadwalHealth(),
      (signal) => fetchSchedulingHealth(signal),
      { force: true }
    )
    expect(
      await within(nav).findByRole("link", { name: "Jadwal" })
    ).toBeTruthy()
    expect(within(nav).queryByRole("link", { name: "Jadwal 2" })).toBeNull()
    unmount()

    // Health error -> silent, no count, page still renders
    clearBackofficeSessionStore()
    resetSwrCache()
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return SESSION
      if (path === "/management/scheduling/health") {
        throw new Error("health down")
      }
      return {}
    })
    render(
      <BackofficePage activeRoute="hari-ini" title="Hari ini">
        <p>Isi halaman</p>
      </BackofficePage>
    )
    const errorNav = await screen.findByRole("navigation", {
      name: "Navigasi Backoffice",
    })
    expect(within(errorNav).getByRole("link", { name: "Jadwal" })).toBeTruthy()
    expect(screen.getByText("Isi halaman")).toBeTruthy()
  })
})
