// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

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
  ["jadwal", "Jadwal", "/jadwal"],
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

/** jsdom has no matchMedia; stub the mobile breakpoint the drawer reads. */
function stubViewport(mobile: boolean) {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: mobile && query.includes("max-width: 1023px"),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        onchange: null,
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList
  )
}

beforeEach(() => stubViewport(true))

afterEach(() => vi.unstubAllGlobals())

describe("BackofficeShell", () => {
  it("follows the final menu: Absen, Organisasi, Lainnya", () => {
    expect(
      backofficeNavSections().map((section) => [
        section.label ?? null,
        section.items.map((item) => item.label),
      ])
    ).toEqual([
      ["Absen", ["Hari ini", "Jadwal", "Perlu ditindak", "Rekap"]],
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

  it("uses the client organization-switch callback", () => {
    const onOrganizationSwitch = vi.fn()
    renderShell({ onOrganizationSwitch })
    fireEvent.click(screen.getByRole("link", { name: /Ganti organisasi/ }))
    expect(onOrganizationSwitch).toHaveBeenCalledOnce()
  })

  it("renders the tenant switcher and a working logout", () => {
    const onLogout = vi.fn()
    renderShell({ onLogout })
    expect(
      screen
        .getByRole("link", { name: /Ganti organisasi/ })
        .getAttribute("href")
    ).toBe("/hari-ini?organisasi=pilih")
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

describe("BackofficeShell mobile drawer", () => {
  function openDrawer() {
    const trigger = screen.getByRole("button", { name: "Buka navigasi" })
    fireEvent.click(trigger)
    return trigger
  }

  it("exposes the trigger's controls target and the open modal semantics", async () => {
    renderShell()
    const trigger = screen.getByRole("button", { name: "Buka navigasi" })
    expect(trigger.getAttribute("aria-controls")).toBe("backoffice-navigation")
    expect(trigger.getAttribute("aria-expanded")).toBe("false")

    openDrawer()
    const dialog = await screen.findByRole("dialog", {
      name: "Navigasi utama",
    })
    expect(dialog.getAttribute("aria-modal")).toBe("true")
    expect(dialog.id).toBe("backoffice-navigation")
    expect(trigger.getAttribute("aria-expanded")).toBe("true")
  })

  it("moves focus into the drawer and makes the background inert", async () => {
    renderShell()
    openDrawer()
    const dialog = await screen.findByRole("dialog", {
      name: "Navigasi utama",
    })
    await waitFor(() =>
      expect(dialog.contains(document.activeElement)).toBe(true)
    )
    // The page column behind the scrim is inert, so Tab cannot reach it.
    const main = screen.getByText("Konten halaman").closest("[inert]")
    expect(main).not.toBeNull()
  })

  it("closes on Escape and returns focus to the trigger", async () => {
    renderShell()
    const trigger = openDrawer()
    await screen.findByRole("dialog", { name: "Navigasi utama" })

    fireEvent.keyDown(document, { key: "Escape" })

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Navigasi utama" })
      ).toBeNull()
    )
    await waitFor(() => expect(document.activeElement).toBe(trigger))
    expect(trigger.getAttribute("aria-expanded")).toBe("false")
  })

  it("closes on a scrim click and returns focus to the trigger", async () => {
    renderShell()
    const trigger = openDrawer()
    await screen.findByRole("dialog", { name: "Navigasi utama" })

    // The scrim is the button labelled "Tutup navigasi"; the X shares the
    // name, so pick the fixed overlay (the one with class `fixed inset-0`).
    const scrim = screen
      .getAllByRole("button", { name: "Tutup navigasi" })
      .find((button) => button.className.includes("fixed inset-0"))
    expect(scrim).toBeTruthy()
    fireEvent.click(scrim as HTMLElement)

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Navigasi utama" })
      ).toBeNull()
    )
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it("keeps Tab inside the drawer", async () => {
    renderShell()
    openDrawer()
    const dialog = await screen.findByRole("dialog", {
      name: "Navigasi utama",
    })
    await waitFor(() =>
      expect(dialog.contains(document.activeElement)).toBe(true)
    )

    const focusables = within(dialog).getAllByRole("link")
    const last = focusables[focusables.length - 1]
    last.focus()
    fireEvent.keyDown(last, { key: "Tab" })
    expect(dialog.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).toBe(focusables[0])

    fireEvent.keyDown(document.activeElement as HTMLElement, {
      key: "Tab",
      shiftKey: true,
    })
    expect(document.activeElement).toBe(last)
  })

  it("closes when a menu item is chosen", async () => {
    renderShell()
    openDrawer()
    const dialog = await screen.findByRole("dialog", {
      name: "Navigasi utama",
    })
    fireEvent.click(within(dialog).getByRole("link", { name: "Rekap" }))
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Navigasi utama" })
      ).toBeNull()
    )
  })

  it("stays a plain sidebar on desktop (no trap, no aria-modal)", () => {
    stubViewport(false)
    renderShell()
    const aside = screen.getByRole("complementary", {
      name: "Navigasi utama",
    })
    expect(aside.getAttribute("role")).toBeNull()
    expect(aside.getAttribute("aria-modal")).toBeNull()
    expect(
      screen
        .getByRole("button", { name: "Buka navigasi" })
        .getAttribute("aria-controls")
    ).toBe("backoffice-navigation")
  })

  it("keeps HadirinAja as the accessible name of the sidebar brand link", () => {
    stubViewport(false)
    renderShell()
    const aside = screen.getByRole("complementary", {
      name: "Navigasi utama",
    })
    const brandLink = within(aside).getByRole("link", { name: "HadirinAja" })
    expect(brandLink.getAttribute("href")).toBe("/hari-ini")
    expect(brandLink.querySelector("svg")?.getAttribute("aria-hidden")).toBe(
      "true"
    )
  })
})
