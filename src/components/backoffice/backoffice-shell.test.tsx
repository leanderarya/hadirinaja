// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  BACKOFFICE_ROUTE_HREF,
  BackofficeShell,
  type BackofficeShellSession,
  backofficeNavSections,
} from "./backoffice-shell"

afterEach(cleanup)

const SESSION: BackofficeShellSession = {
  tenantName: "Kopi Contoh",
  userName: "Sari Pemilik",
  roles: ["owner"],
  kioskEnabled: false,
}

const EXPECTED = [
  ["hari-ini", "Hari ini", "/hari-ini"],
  ["perlu-ditindak", "Perlu ditindak", "/perlu-ditindak"],
  ["rekap", "Rekap", "/rekap"],
  ["karyawan", "Karyawan", "/karyawan"],
  ["outlet", "Outlet", "/outlet"],
  ["lainnya", "Lainnya", "/lainnya"],
] as const

function renderShell(
  props: Partial<Parameters<typeof BackofficeShell>[0]> = {}
) {
  return render(
    <BackofficeShell activeRoute="hari-ini" session={SESSION} {...props}>
      <p>Konten halaman</p>
    </BackofficeShell>
  )
}

function nav() {
  return screen.getByRole("navigation", { name: "Navigasi Backoffice" })
}

describe("BackofficeShell", () => {
  it("follows the final menu: Presensi, Organisasi, Lainnya", () => {
    expect(
      backofficeNavSections().map((section) => [
        section.label ?? null,
        section.items.map((item) => item.label),
      ])
    ).toEqual([
      ["Presensi", ["Hari ini", "Perlu ditindak", "Rekap"]],
      ["Organisasi", ["Karyawan", "Outlet"]],
      [null, ["Lainnya"]],
    ])
  })

  it("links every item to its production route and omits Ringkasan", () => {
    renderShell()
    expect(
      within(nav())
        .getAllByRole("link")
        .map((link) => link.getAttribute("href"))
    ).toEqual(EXPECTED.map(([, , href]) => href))
    expect(within(nav()).queryByText("Ringkasan")).toBeNull()
    expect(BACKOFFICE_ROUTE_HREF["hari-ini"]).toBe("/hari-ini")
  })

  it.each(
    EXPECTED
  )("marks %s active and renders the tenant and user", (route, label) => {
    renderShell({ activeRoute: route })
    const current = within(nav())
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page")
    expect(current).toHaveLength(1)
    expect(current[0]?.textContent?.trim()).toBe(label)
    // Tenant appears in the header and the account switcher; the user name once.
    expect(screen.getAllByText("Kopi Contoh").length).toBeGreaterThan(0)
    expect(screen.getByText("Sari Pemilik")).toBeTruthy()
    expect(screen.getByText("Owner")).toBeTruthy()
  })

  it("renders the tenant switcher and a working logout", () => {
    const onLogout = vi.fn()
    renderShell({ onLogout })
    expect(
      screen
        .getByRole("link", { name: /Ganti organisasi/ })
        .getAttribute("href")
    ).toBe("/select-tenant")
    fireEvent.click(screen.getByRole("button", { name: "Keluar dari akun" }))
    expect(onLogout).toHaveBeenCalledOnce()
  })

  it("hides the Perlu ditindak badge when the count is undefined", () => {
    renderShell()
    expect(
      within(nav()).getByRole("link", { name: "Perlu ditindak" })
    ).toBeTruthy()
    expect(within(nav()).queryByText("4")).toBeNull()
  })

  it("shows the Perlu ditindak badge only for a positive count", () => {
    renderShell({ counts: { "perlu-ditindak": 4, rekap: 0 } })
    expect(
      within(nav()).getByRole("link", { name: "Perlu ditindak 4" })
    ).toBeTruthy()
    expect(within(nav()).getByRole("link", { name: "Rekap" })).toBeTruthy()
  })

  it("renders no kiosk item when the flag is false", () => {
    renderShell()
    expect(within(nav()).queryByText(/Kiosk/)).toBeNull()
  })

  it("renders the header controls slot", () => {
    renderShell({ headerControls: <button type="button">Kontrol</button> })
    expect(screen.getByRole("button", { name: "Kontrol" })).toBeTruthy()
  })

  it("falls back to a plain tenant footer without a session", () => {
    render(
      <BackofficeShell activeRoute="rekap" organization="Toko Contoh">
        <p>Konten</p>
      </BackofficeShell>
    )
    expect(screen.getAllByText("Toko Contoh")).toHaveLength(2)
    expect(
      screen.queryByRole("button", { name: "Keluar dari akun" })
    ).toBeNull()
  })
})
