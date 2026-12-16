// @vitest-environment jsdom

import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import type { ReactElement } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  EmployeeNavigation,
  EmployeeShell,
  EmployeeTopbar,
} from "@/components/employee-shell"
import { isDefaultThemeClaimed } from "@/lib/backoffice-theme"

afterEach(cleanup)

// The bottom nav and the account menu render TanStack Router links, which
// need a router context; route content is the UI under test.
function renderWithRouter(
  ui: ReactElement,
  initialPath = "/attendance"
): ReturnType<typeof render> {
  const rootRoute = createRootRoute({ component: Outlet })
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/attendance",
    component: () => ui,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })
  return render(<RouterProvider router={router} />)
}

const authorizedOutlets = [
  { id: 4, name: "Outlet Menteng" },
  { id: 9, name: "Outlet Kemang" },
]

describe("EmployeeTopbar", () => {
  it("shows only the supplied authorized outlet list when view switching is unsupported", async () => {
    render(
      <EmployeeTopbar
        accountName="Rani Employee"
        outletContext={{ outlets: authorizedOutlets, selectedOutletId: null }}
      />
    )

    const outletTrigger = screen.getByRole("button", {
      name: "Outlet aktif: 2 Outlet. Pilih Outlet",
    })
    expect(outletTrigger.className).toContain("h-14")
    expect(outletTrigger.className).toContain("border-transparent")
    expect(outletTrigger.className).toContain("focus-visible:ring-2")
    expect(outletTrigger.getAttribute("aria-expanded")).toBe("false")

    fireEvent.click(outletTrigger)
    await waitFor(() =>
      expect(outletTrigger.getAttribute("aria-expanded")).toBe("true")
    )

    const dialog = screen.getByRole("dialog")
    expect(
      (
        within(dialog).getByRole("button", {
          name: "Outlet Menteng",
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
    expect(
      (
        within(dialog).getByRole("button", {
          name: "Outlet Kemang",
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
    expect(
      within(dialog).queryByRole("button", { name: /Outlet di luar akses/ })
    ).toBeNull()
    expect(
      within(dialog).getByText(/menampilkan semua Outlet sekaligus/)
    ).toBeTruthy()
  })

  it("invokes only the supplied context callback and closes after selection", async () => {
    const onChange = vi.fn()
    render(
      <EmployeeTopbar
        accountName="Rani Employee"
        outletContext={{
          outlets: authorizedOutlets,
          selectedOutletId: null,
          onChange,
        }}
      />
    )

    fireEvent.click(
      screen.getByRole("button", {
        name: "Outlet aktif: Pilih Outlet. Pilih Outlet",
      })
    )
    const dialog = screen.getByRole("dialog")
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Outlet Kemang" })
    )

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(9)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("shows one outlet as plain wrapping text without a picker", () => {
    const longName =
      "Outlet HadirinAja dengan Nama Panjang untuk Pengujian Responsif"
    render(
      <EmployeeTopbar
        accountName="Rani Employee"
        outletContext={{
          outlets: [{ id: 4, name: longName }],
          selectedOutletId: 4,
        }}
      />
    )

    expect(screen.getByText(longName)).toBeTruthy()
    expect(screen.queryByRole("button", { name: /Outlet aktif:/ })).toBeNull()
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("hides the outlet block when the page has no outlet contract", () => {
    render(<EmployeeTopbar accountName="Rani Employee" />)

    expect(screen.queryByText("Outlet")).toBeNull()
    expect(screen.queryByText("Semua Outlet")).toBeNull()
    expect(screen.queryByRole("button", { name: /Outlet aktif:/ })).toBeNull()
  })

  it("exposes the authenticated Profile destination from the account menu", async () => {
    renderWithRouter(
      <EmployeeShell active="today" accountName="Rani Employee">
        <p>Attendance content</p>
      </EmployeeShell>
    )

    fireEvent.click(
      await screen.findByRole("button", { name: "Menu akun Rani Employee" })
    )
    const accountDialog = screen.getByRole("dialog")
    expect(within(accountDialog).getByText("Rani Employee")).toBeTruthy()
    expect(
      within(accountDialog)
        .getByRole("link", { name: "Buka profil" })
        .getAttribute("href")
    ).toBe("/profile")
  })

  it("keeps the four Employee destinations in the shared navigation", async () => {
    renderWithRouter(<EmployeeNavigation active="schedule" />)

    const navigation = await screen.findByRole("navigation", {
      name: "Navigasi karyawan",
    })
    expect(
      within(navigation)
        .getByRole("link", { name: "Beranda" })
        .getAttribute("href")
    ).toBe("/attendance")
    expect(
      within(navigation)
        .getByRole("link", { name: "Jadwal" })
        .getAttribute("aria-current")
    ).toBe("page")
    expect(
      within(navigation)
        .getByRole("link", { name: "Permintaan" })
        .getAttribute("href")
    ).toBe("/requests")
    expect(
      within(navigation)
        .getByRole("link", { name: "Profil" })
        .getAttribute("href")
    ).toBe("/profile")
    expect(
      within(navigation)
        .getByRole("link", { name: "Profil" })
        .getAttribute("aria-current")
    ).toBeNull()
  })

  it("passes logout through the existing account-menu action", async () => {
    const onLogout = vi.fn()
    renderWithRouter(
      <EmployeeTopbar accountName="Rani Employee" onLogout={onLogout} />
    )

    fireEvent.click(
      await screen.findByRole("button", { name: "Menu akun Rani Employee" })
    )
    fireEvent.click(screen.getByRole("button", { name: "Keluar dari akun" }))

    expect(onLogout).toHaveBeenCalledOnce()
  })
})

describe("EmployeeShell theme", () => {
  it("keeps the employee theme on shared paths such as /scheduling", async () => {
    const { unmount } = renderWithRouter(
      <EmployeeShell active="schedule">
        <p>Isi jadwal</p>
      </EmployeeShell>
    )
    await waitFor(() => expect(isDefaultThemeClaimed()).toBe(true))
    unmount()
    expect(isDefaultThemeClaimed()).toBe(false)
  })
})
