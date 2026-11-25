// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import {
  BACKOFFICE_NAV_SECTIONS,
  BackofficePreviewShell,
  type BackofficeRoute,
} from "./backoffice-preview-shell"

afterEach(cleanup)

const ENABLED: [BackofficeRoute, string, string][] = [
  ["hari-ini", "Hari ini", "/dev-backoffice-hari-ini"],
  ["perlu-ditindak", "Perlu ditindak", "/dev-backoffice-perlu-ditindak"],
  ["karyawan", "Karyawan", "/dev-backoffice-karyawan"],
  ["outlet", "Outlet", "/dev-backoffice-outlet"],
  ["lainnya", "Lainnya", "/dev-backoffice-lainnya"],
]

function renderShell(
  props: Partial<Parameters<typeof BackofficePreviewShell>[0]> = {}
) {
  return render(
    <BackofficePreviewShell activeRoute="hari-ini" {...props}>
      <p>Konten</p>
    </BackofficePreviewShell>
  )
}

function nav() {
  return screen.getByRole("navigation", { name: "Navigasi Backoffice" })
}

describe("BackofficePreviewShell", () => {
  it("follows the final menu: Presensi, Organisasi, Lainnya", () => {
    expect(
      BACKOFFICE_NAV_SECTIONS.map((section) => [
        section.label ?? null,
        section.items.map((item) => item.label),
      ])
    ).toEqual([
      ["Presensi", ["Hari ini", "Perlu ditindak", "Rekap"]],
      ["Organisasi", ["Karyawan", "Outlet"]],
      [null, ["Lainnya"]],
    ])
  })

  it.each(
    ENABLED
  )("marks %s as the current page and links every enabled module", (route, label) => {
    renderShell({ activeRoute: route })
    const links = within(nav()).getAllByRole("link")
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      ENABLED.map(([, , href]) => href)
    )
    const current = links.filter(
      (link) => link.getAttribute("aria-current") === "page"
    )
    expect(current).toHaveLength(1)
    expect(current[0]?.textContent?.trim()).toBe(label)
  })

  it("shows Rekap as a disabled 'Segera' item until its preview lands", () => {
    renderShell()
    const rekap = within(nav()).getByText("Rekap").parentElement
    expect(rekap?.tagName).toBe("SPAN")
    expect(rekap?.getAttribute("aria-disabled")).toBe("true")
    expect(rekap?.textContent).toBe("Rekap Segera")
    expect(within(nav()).getAllByText("Segera")).toHaveLength(1)
  })

  it("renders a count badge only for positive counts", () => {
    renderShell({ counts: { "perlu-ditindak": 4, karyawan: 0 } })
    expect(
      within(nav()).getByRole("link", { name: "Perlu ditindak 4" })
    ).toBeTruthy()
    expect(within(nav()).getByRole("link", { name: "Karyawan" })).toBeTruthy()
  })

  it("renders custom DEV controls instead of the built-in disclosure", () => {
    renderShell({
      devControls: <button type="button">Atur pratinjau</button>,
      organization: "Toko Contoh",
    })
    expect(screen.getByRole("button", { name: "Atur pratinjau" })).toBeTruthy()
    expect(screen.queryByText("Pratinjau DEV")).toBeNull()
    expect(screen.getAllByText("Toko Contoh")).toHaveLength(2)
  })

  it("keeps the built-in disclosure when only popover content is given", () => {
    renderShell({ popover: <span>Keadaan</span> })
    expect(screen.getByText("Pratinjau DEV")).toBeTruthy()
    expect(
      screen.getByText("Organisasi Contoh", { selector: "header p" })
    ).toBeTruthy()
  })
})
