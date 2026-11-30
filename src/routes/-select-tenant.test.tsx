// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import type { ComponentType } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }))
vi.mock("@/lib/api", () => ({ apiRequest }))
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({ options }),
}))

import { Route } from "./select-tenant"

const Page = Route.options.component as ComponentType
const originalLocation = window.location

const employeeSession = {
  user: { id: 1, name: "Karyawan QA", email: "qa@example.test" },
  features: { kiosk_enabled: false },
  active_membership: null,
  memberships: [
    {
      id: 12,
      tenant: { id: 8, name: "Outlet QA" },
      roles: ["employee" as const],
    },
  ],
}

beforeEach(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...originalLocation, assign: vi.fn() },
  })
  apiRequest.mockReset()
})

afterEach(() => {
  cleanup()
  Object.defineProperty(window, "location", {
    configurable: true,
    value: originalLocation,
  })
})

describe("select-tenant route", () => {
  it("redirects accounts with a management membership to the picker modal", async () => {
    apiRequest.mockResolvedValue({
      ...employeeSession,
      memberships: [
        ...employeeSession.memberships,
        {
          id: 13,
          tenant: { id: 9, name: "Organisasi QA" },
          roles: ["owner"],
        },
      ],
    })
    render(<Page />)
    await waitFor(() =>
      expect(window.location.assign).toHaveBeenCalledWith(
        "/hari-ini?organisasi=pilih"
      )
    )
  })

  it("keeps the employee-only selection page and opens attendance after choosing", async () => {
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return employeeSession
      if (path === "/auth/tenant") {
        return { active_membership: employeeSession.memberships[0] }
      }
      throw new Error(`Unexpected endpoint ${path}`)
    })
    render(<Page />)
    const organization = await screen.findByRole("button", {
      name: /Outlet QA/,
    })
    fireEvent.click(organization)
    await waitFor(() =>
      expect(window.location.assign).toHaveBeenCalledWith("/attendance")
    )
  })
})
