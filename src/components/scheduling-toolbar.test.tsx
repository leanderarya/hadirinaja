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
  it.each([
    "header",
    "strip",
  ] as const)("keeps the same accessible controls in %s layout", async (layout) => {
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
          layout={layout}
          actions={
            <SchedulingActionsMenu
              isOwner
              onManageAssignments={vi.fn()}
              onViewExceptions={vi.fn()}
              onAddShift={vi.fn()}
            />
          }
        />
      )
    }
    renderWithRouter(Toolbar)

    await waitFor(() =>
      expect(
        document.querySelector(`[data-toolbar-layout="${layout}"]`)
      ).not.toBeNull()
    )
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
    expect(screen.getByRole("button", { name: "Tambah shift" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Aksi jadwal" })).toBeTruthy()
  })
})
