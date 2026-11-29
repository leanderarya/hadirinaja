// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ApiError } from "@/lib/api"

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

import { useBackofficeSession } from "./backoffice-session"

const originalLocation = window.location
let assign: ReturnType<typeof vi.fn>

function setLocation() {
  assign = vi.fn()
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...originalLocation, assign },
  })
}

function sessionWith(roles: Array<"owner" | "supervisor" | "employee"> | null) {
  return {
    user: { id: 1, name: "Sari Pemilik", email: "sari@example.test" },
    features: { kiosk_enabled: false },
    memberships: [],
    active_membership: roles
      ? { id: 3, tenant: { id: 2, name: "Kopi Contoh" }, roles }
      : null,
  }
}

beforeEach(() => {
  apiRequest.mockReset()
  logout.mockClear()
  setLocation()
})
afterEach(() => {
  cleanup()
  Object.defineProperty(window, "location", {
    configurable: true,
    value: originalLocation,
  })
})

describe("useBackofficeSession", () => {
  it("exposes the shell session for an owner", async () => {
    apiRequest.mockResolvedValue(sessionWith(["owner"]))
    const { result } = renderHook(() => useBackofficeSession())

    await waitFor(() => expect(result.current.status).toBe("ready"))
    expect(result.current.shellSession).toEqual({
      tenantName: "Kopi Contoh",
      userName: "Sari Pemilik",
      roles: ["owner"],
      kioskEnabled: false,
      auth: expect.objectContaining({ active_membership: expect.anything() }),
    })
    expect(assign).not.toHaveBeenCalled()
  })

  it("exposes the shell session for a supervisor", async () => {
    apiRequest.mockResolvedValue(sessionWith(["supervisor"]))
    const { result } = renderHook(() => useBackofficeSession())

    await waitFor(() => expect(result.current.status).toBe("ready"))
    expect(result.current.shellSession?.roles).toEqual(["supervisor"])
    expect(assign).not.toHaveBeenCalled()
  })

  it("redirects an employee to the personal attendance entry", async () => {
    apiRequest.mockResolvedValue(sessionWith(["employee"]))
    const { result } = renderHook(() => useBackofficeSession())

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/attendance"))
    expect(result.current.status).toBe("loading")
  })

  it("redirects to select-tenant without an active membership", async () => {
    apiRequest.mockResolvedValue(sessionWith(null))
    renderHook(() => useBackofficeSession())

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/select-tenant"))
  })

  it("redirects to the expired login on a 401 response", async () => {
    apiRequest.mockRejectedValue(new ApiError("Unauthorized", 401))
    renderHook(() => useBackofficeSession())

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/login?expired=1"))
  })

  it("redirects to the expired login when the session-expired event fires", async () => {
    apiRequest.mockResolvedValue(sessionWith(["owner"]))
    const { result } = renderHook(() => useBackofficeSession())
    await waitFor(() => expect(result.current.status).toBe("ready"))

    act(() => {
      window.dispatchEvent(new Event("hadirinaja:session-expired"))
    })
    expect(assign).toHaveBeenCalledWith("/login?expired=1")
  })

  it("surfaces a non-auth failure without redirecting", async () => {
    apiRequest.mockRejectedValue(new Error("jaringan putus"))
    const { result } = renderHook(() => useBackofficeSession())

    await waitFor(() => expect(result.current.status).toBe("error"))
    expect(result.current.error).toContain("Sesi belum dapat dimuat")
    expect(assign).not.toHaveBeenCalled()
  })

  it("wires the Perlu ditindak badge from the queue pending count", async () => {
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/management/approvals") return { pending_count: 7 }
      return sessionWith(["owner"])
    })
    const { result } = renderHook(() => useBackofficeSession())
    await waitFor(() => expect(result.current.pendingDecisionCount).toBe(7))
  })

  it("leaves the badge hidden when the queue count cannot be read", async () => {
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/management/approvals") throw new ApiError("Forbidden", 403)
      return sessionWith(["owner"])
    })
    const { result } = renderHook(() => useBackofficeSession())
    await waitFor(() => expect(result.current.status).toBe("ready"))
    expect(result.current.pendingDecisionCount).toBeUndefined()
  })

  it("logs out through the shared useLogout", async () => {
    apiRequest.mockResolvedValue(sessionWith(["owner"]))
    const { result } = renderHook(() => useBackofficeSession())
    await waitFor(() => expect(result.current.status).toBe("ready"))

    await act(async () => {
      await result.current.logout()
    })
    expect(logout).toHaveBeenCalledOnce()
  })
})

describe("useBackofficeSession caching", () => {
  it("a second mount with a cached session is ready synchronously", async () => {
    apiRequest.mockImplementation(async (path: string) =>
      path === "/management/approvals"
        ? { pending_count: 0 }
        : sessionWith(["owner"])
    )
    const first = renderHook(() => useBackofficeSession())
    await waitFor(() => expect(first.result.current.status).toBe("ready"))
    first.unmount()

    // Second navigation: no /auth/me wait, the cached shell is ready at once.
    const second = renderHook(() => useBackofficeSession())
    expect(second.result.current.status).toBe("ready")
    expect(second.result.current.shellSession?.roles).toEqual(["owner"])
  })

  it("reads /auth/me at most once for two quick navigations", async () => {
    let meCalls = 0
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") {
        meCalls += 1
        return sessionWith(["owner"])
      }
      return { pending_count: 0 }
    })

    const first = renderHook(() => useBackofficeSession())
    await waitFor(() => expect(first.result.current.status).toBe("ready"))
    first.unmount()

    const second = renderHook(() => useBackofficeSession())
    await waitFor(() => expect(second.result.current.status).toBe("ready"))
    second.unmount()

    // Both navigations share one /auth/me within the freshness window.
    expect(meCalls).toBe(1)
  })

  it("clears the cache on logout so the next mount re-reads", async () => {
    let meCalls = 0
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") {
        meCalls += 1
        return sessionWith(["owner"])
      }
      return { pending_count: 0 }
    })
    const first = renderHook(() => useBackofficeSession())
    await waitFor(() => expect(first.result.current.status).toBe("ready"))
    await act(async () => {
      await first.result.current.logout()
    })
    first.unmount()

    const second = renderHook(() => useBackofficeSession())
    await waitFor(() => expect(second.result.current.status).toBe("ready"))
    expect(meCalls).toBe(2)
  })

  it("clears the cache when the session-expired event fires", async () => {
    apiRequest.mockImplementation(async (path: string) =>
      path === "/management/approvals"
        ? { pending_count: 0 }
        : sessionWith(["owner"])
    )
    const first = renderHook(() => useBackofficeSession())
    await waitFor(() => expect(first.result.current.status).toBe("ready"))

    // The mounted hook listens for expiry: it clears the store and redirects.
    act(() => {
      window.dispatchEvent(new Event("hadirinaja:session-expired"))
    })
    expect(assign).toHaveBeenCalledWith("/login?expired=1")

    // After the clear the store is back to loading, so a new mount re-reads.
    first.unmount()
    const second = renderHook(() => useBackofficeSession())
    expect(second.result.current.status).toBe("loading")
  })
})
