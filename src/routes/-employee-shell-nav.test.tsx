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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  getEmployeeSessionSnapshot,
  revalidateEmployeeSession,
} from "@/components/employee/employee-session-store"
import { Route } from "./_employee"

const api = vi.hoisted(() => ({ request: vi.fn() }))

vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      readonly status: number,
      readonly code?: string
    ) {
      super(message)
    }
  },
  apiRequest: api.request,
}))

const EmployeeLayout = Route.options.component as NonNullable<
  typeof Route.options.component
>

function employeeSession() {
  return {
    user: { id: 7, name: "Budi QA", email: "budi@example.test" },
    features: { kiosk_enabled: false },
    active_membership: {
      id: 19,
      tenant: { id: 2, name: "Organisasi QA" },
      roles: ["employee"],
    },
    memberships: [],
  }
}

function stubSessionApi() {
  api.request.mockImplementation(async (path: string) => {
    if (path === "/auth/me") return employeeSession()
    if (path === "/auth/logout") return {}
    throw new Error(`Unexpected API ${path}`)
  })
}

function mountEmployeeRouter(initialPath = "/attendance") {
  const rootRoute = createRootRoute({ component: Outlet })
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: "_employee",
    component: EmployeeLayout,
  })
  const page = (label: string) => () => <p>{`${label}-content`}</p>
  const attendance = createRoute({
    getParentRoute: () => layoutRoute,
    path: "/attendance",
    component: page("attendance"),
  })
  const scheduling = createRoute({
    getParentRoute: () => layoutRoute,
    path: "/scheduling",
    component: page("scheduling"),
  })
  const requests = createRoute({
    getParentRoute: () => layoutRoute,
    path: "/requests",
    component: page("requests"),
  })
  const profile = createRoute({
    getParentRoute: () => layoutRoute,
    path: "/profile",
    component: page("profile"),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      layoutRoute.addChildren([attendance, scheduling, requests, profile]),
    ]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })
  return render(<RouterProvider router={router} />)
}

function authMeCalls() {
  return api.request.mock.calls.filter(([path]) => path === "/auth/me")
}

beforeEach(() => {
  api.request.mockReset()
  stubSessionApi()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function stubLocationAssign() {
  const assign = vi.fn()
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...window.location, assign },
  })
  return assign
}

describe("employee shell navigation", () => {
  it("swaps tabs client-side without a document reload and keeps one /auth/me", async () => {
    mountEmployeeRouter()
    await screen.findByText("attendance-content")
    expect(authMeCalls()).toHaveLength(1)

    const navigation = screen.getByRole("navigation", {
      name: "Navigasi karyawan",
    })
    expect(
      screen.getByRole("link", { name: "Beranda" }).getAttribute("aria-current")
    ).toBe("page")

    const sameDocumentMarker = "employee-nav-marker"
    ;(window as unknown as Record<string, unknown>)[sameDocumentMarker] = true

    fireEvent.click(
      within(navigation).getByRole("link", { name: "Permintaan" })
    )
    await screen.findByText("requests-content")

    // A full page reload would wipe this window global.
    expect(
      (window as unknown as Record<string, unknown>)[sameDocumentMarker]
    ).toBe(true)
    // The shell never re-reads the session for the navigation…
    expect(authMeCalls()).toHaveLength(1)
    // …and the active marker follows the tab.
    expect(
      screen
        .getByRole("link", { name: "Permintaan" })
        .getAttribute("aria-current")
    ).toBe("page")
    expect(
      screen.getByRole("link", { name: "Beranda" }).getAttribute("aria-current")
    ).toBeNull()
    // The shell chrome (topbar + dock) is still mounted above the new page.
    expect(
      screen.getByRole("navigation", { name: "Navigasi karyawan" })
    ).toBeTruthy()
    expect(
      screen.getByRole("button", { name: "Menu akun Budi QA" })
    ).toBeTruthy()
  })

  it("reuses the cached session across two layout mounts", async () => {
    const first = mountEmployeeRouter()
    await screen.findByText("attendance-content")
    expect(authMeCalls()).toHaveLength(1)
    first.unmount()

    mountEmployeeRouter("/requests")
    await screen.findByText("requests-content")
    expect(authMeCalls()).toHaveLength(1)
  })

  it("clears the session cache on logout so the next read refetches", async () => {
    mountEmployeeRouter()
    await screen.findByText("attendance-content")
    expect(authMeCalls()).toHaveLength(1)

    const assign = stubLocationAssign()
    fireEvent.click(screen.getByRole("button", { name: "Menu akun Budi QA" }))
    fireEvent.click(
      await screen.findByRole("button", { name: "Keluar dari akun" })
    )
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/login"))

    await revalidateEmployeeSession()
    expect(authMeCalls()).toHaveLength(2)
    expect(getEmployeeSessionSnapshot().state.status).toBe("ready")
  })

  it("clears the session cache on expiry and redirects to the expired login", async () => {
    mountEmployeeRouter()
    await screen.findByText("attendance-content")

    const assign = stubLocationAssign()
    const { ApiError } = await import("@/lib/api")
    api.request.mockImplementationOnce(async () => {
      throw new ApiError("Unauthenticated.", 401)
    })

    await revalidateEmployeeSession({ force: true })
    expect(assign).toHaveBeenCalledWith("/login?expired=1")
    expect(getEmployeeSessionSnapshot().state.status).toBe("error")

    await revalidateEmployeeSession()
    expect(authMeCalls()).toHaveLength(3)
  })
})
