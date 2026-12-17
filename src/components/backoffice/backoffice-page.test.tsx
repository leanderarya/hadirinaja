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

import { BackofficePage, useBackofficePageSession } from "./backoffice-page"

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
  apiRequest.mockReset()
  apiRequest.mockResolvedValue(SESSION)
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
})
