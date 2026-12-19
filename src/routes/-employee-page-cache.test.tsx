// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import type { ComponentType, ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { resetEmployeeCache } from "@/components/employee/employee-session-store"

const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  request: vi.fn(),
  navigate: vi.fn(async () => undefined),
  requestRecords: [] as Array<Record<string, unknown>>,
  cancelled: false,
}))

vi.mock("@/lib/notifications", () => ({
  notifications: {
    success: vi.fn(),
    error: vi.fn(),
    confirm: vi.fn(async () => true),
  },
}))
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children?: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useBlocker: () => ({ status: "idle" }),
  useCanGoBack: () => false,
  useRouter: () => ({ history: { back: vi.fn() } }),
  createFileRoute: () => (options: { component: ComponentType }) => ({
    options,
    useSearch: () => state.search,
    useNavigate: () => state.navigate,
  }),
}))

const pendingRequest = {
  id: 5,
  type: "leave",
  status: "pending",
  outlet: { id: 3, name: "Outlet asal" },
  work_date: "2026-11-05",
  starts_on: "2026-11-05",
  ends_on: "2026-11-06",
  reason: "Acara keluarga",
  details: {},
  classification: null,
  correction: null,
  decision_history: [],
}

function requestsPayload() {
  return {
    requests: state.requestRecords,
    request_access: { status: "available", linked: true, can_submit: true },
    reconstruction_outlets: [],
  }
}

function stubRequestsApi() {
  state.request.mockImplementation(async (path: string, options?: unknown) => {
    const method = (options as { method?: string } | undefined)?.method
    if (method === "POST") {
      if (path.endsWith("/cancel")) {
        state.cancelled = true
        return {}
      }
      return { request: pendingRequest }
    }
    if (path === "/auth/me") {
      return {
        user: { id: 7, name: "Karyawan QA", email: "budi@example.test" },
        features: { kiosk_enabled: false },
        active_membership: {
          id: 19,
          tenant: { id: 2, name: "Organisasi QA" },
          roles: ["employee"],
        },
        memberships: [],
      }
    }
    if (path === "/attendance/me/requests") {
      return {
        ...requestsPayload(),
        requests: state.cancelled
          ? state.requestRecords.map((request) =>
              request.id === 5 ? { ...request, status: "cancelled" } : request
            )
          : state.requestRecords,
      }
    }
    if (path === "/management/scheduling/me/changes") {
      return { requests: [], server_now: "2026-11-06T01:00:00Z" }
    }
    if (path.startsWith("/attendance/me/effective?")) {
      return { attendance: [], correction_options: undefined }
    }
    throw new Error(`Unexpected API ${path}`)
  })
}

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
  apiRequest: state.request,
}))

import { Route } from "./_employee.requests"

const RequestsPage = Route.options.component as ComponentType

beforeEach(() => {
  resetEmployeeCache()
  state.request.mockReset()
  state.search = {}
  state.cancelled = false
  state.requestRecords = [pendingRequest]
  stubRequestsApi()
  window.history.replaceState(null, "", "/requests")
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }))
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function requestCalls() {
  return state.request.mock.calls.filter(
    ([path]) => path === "/attendance/me/requests"
  )
}

describe("employee page data cache", () => {
  it("renders a revisited page from cache without the loading skeleton", async () => {
    const first = render(<RequestsPage />)
    await screen.findByRole("heading", { name: "Permintaan" })
    await screen.findByText("Izin")
    expect(requestCalls()).toHaveLength(1)
    first.unmount()

    // Second visit: cached data renders at once, no "Memuat permintaan…".
    render(<RequestsPage />)
    expect(screen.queryByText("Memuat permintaan…")).toBeNull()
    expect(screen.getByText("Izin")).toBeTruthy()
    // The cached view still revalidates in the background.
    await waitFor(() => expect(requestCalls()).toHaveLength(2))
  })

  it("drops the pre-mutation payload: a cancelled request shows as cancelled on revisit", async () => {
    render(<RequestsPage />)
    await screen.findByText("Izin")
    expect(requestCalls()).toHaveLength(1)

    fireEvent.click(
      screen.getByRole("button", {
        name: /Izin/,
      })
    )
    fireEvent.click(
      await screen.findByRole("button", { name: "Batalkan permintaan" })
    )
    fireEvent.click(await screen.findByRole("button", { name: "Batalkan" }))
    await waitFor(() =>
      expect(
        state.request.mock.calls.some(
          ([path, options]) =>
            path === "/attendance/me/requests/5/cancel" &&
            (options as { method?: string } | undefined)?.method === "POST"
        )
      ).toBe(true)
    )
    await screen.findAllByText("Dibatalkan")
    cleanup()

    // The mutation invalidated the cache, and the refresh after it stored the
    // cancelled state: the revisit shows it at once, without the skeleton.
    render(<RequestsPage />)
    expect(screen.queryByText("Memuat permintaan…")).toBeNull()
    expect(screen.getAllByText("Dibatalkan").length).toBeGreaterThan(0)
  })
})
