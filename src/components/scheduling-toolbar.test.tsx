// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import type { ComponentType } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { SchedulingActionsMenu, SchedulingToolbar } from "./scheduling-toolbar"

afterEach(cleanup)

function renderWithRouter(component: ComponentType) {
  const Page = component
  const root = createRootRoute({ component: Outlet })
  const route = createRoute({
    getParentRoute: () => root,
    path: "/",
    component: () => <Page />,
  })
  const router = createRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
    defaultPendingMinMs: 0,
  })
  return render(<RouterProvider router={router} />)
}

describe("SchedulingToolbar", () => {
  it("keeps the grouped strip, accessible controls, and action cluster", async () => {
    const onAddShift = vi.fn()
    function Toolbar() {
      return (
        <SchedulingToolbar
          weekStart="2026-11-23"
          outletId="901"
          outlets={[{ id: 901, name: "Outlet Contoh" }]}
          units={[{ id: 31, name: "Operasional" }]}
          businessUnitId="31"
          onBusinessUnitChange={vi.fn()}
          onWeekChange={vi.fn()}
          onOutletChange={vi.fn()}
          actions={
            <SchedulingActionsMenu
              isOwner
              onManageAssignments={vi.fn()}
              onViewExceptions={vi.fn()}
              onAddShift={onAddShift}
            />
          }
        />
      )
    }
    renderWithRouter(Toolbar)

    await waitFor(() =>
      expect(
        screen.getByRole("region", { name: "Pilihan jadwal dan konfigurasi" })
      ).toBeTruthy()
    )
    const toolbar = screen.getByRole("region", {
      name: "Pilihan jadwal dan konfigurasi",
    })
    expect(toolbar.className).toContain("border")
    expect(toolbar.className).not.toContain("shadow")
    // Nexus (DESIGN.md): the strip is a hairline bento surface on the card radius.
    expect(toolbar.className).toContain("rounded-[var(--radius-card)]")
    expect(toolbar.className).toContain("bg-surface")
    const [weekGroup, filtersGroup, actionsGroup] = Array.from(toolbar.children)
    expect(weekGroup?.className).toContain("border-b")
    expect(filtersGroup?.className).toContain("md:border-s")
    expect(actionsGroup?.className).toContain("md:border-s")
    expect(actionsGroup?.querySelector("nav")).toBeNull()
    expect(
      (screen.getByRole("combobox", { name: "Outlet" }) as HTMLSelectElement)
        .value
    ).toBe("901")
    expect(
      (
        screen.getByRole("combobox", {
          name: "Unit bisnis",
        }) as HTMLSelectElement
      ).value
    ).toBe("31")
    expect(
      screen.getByRole("button", { name: "Pilih tanggal minggu kerja" })
    ).toBeTruthy()
    expect(
      screen.getByRole("button", { name: "Pilih tanggal minggu kerja" })
        .textContent
    ).toBe("")
    const addShift = screen.getByRole("button", { name: "Tambah shift" })
    expect(addShift).toBeTruthy()
    addShift.click()
    expect(onAddShift).toHaveBeenCalledOnce()
    expect(screen.getByRole("button", { name: "Aksi jadwal" })).toBeTruthy()
    expect(toolbar.querySelectorAll("select")).toHaveLength(2)
    expect(toolbar.querySelector("nav")).toBeTruthy()
  })
})
