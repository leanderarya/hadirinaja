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

import { ApiError } from "@/lib/api"
import {
  createCachedKaryawanSource,
  KaryawanPage,
} from "@/routes/karyawan/-page"

const WAIT = { timeout: 3000 }

const OWNER_SESSION = {
  user: { id: 1, name: "Sari Pemilik", email: "sari@example.test" },
  features: { kiosk_enabled: false },
  memberships: [],
  active_membership: {
    id: 3,
    tenant: { id: 2, name: "Kopi Contoh" },
    roles: ["owner"] as const,
  },
}

const SUPERVISOR_SESSION = {
  ...OWNER_SESSION,
  user: { id: 2, name: "Bagus Supervisor", email: "bagus@example.test" },
  active_membership: {
    id: 9,
    tenant: { id: 2, name: "Kopi Contoh" },
    roles: ["supervisor"] as const,
  },
}

const ORGANIZATION = {
  tenant: { id: 2, name: "Kopi Contoh" },
  roles: ["owner"],
  business_units: [{ id: 1, name: "Unit Utama" }],
  outlets: [
    {
      id: 2,
      name: "Outlet Selatan",
      address: null,
      business_unit_id: 1,
      employee_count: 2,
    },
    {
      id: 3,
      name: "Outlet Timur",
      address: null,
      business_unit_id: 1,
      employee_count: 0,
    },
  ],
  employee_count: 2,
}

const EMPLOYEES = {
  employees: [
    {
      id: 4,
      name: "Budi Santoso",
      business_unit_id: 1,
      business_unit_name: "Unit Utama",
      outlet_id: 2,
      outlet_name: "Outlet Selatan",
    },
    {
      id: 5,
      name: "Citra Dewi",
      business_unit_id: 1,
      business_unit_name: "Unit Utama",
      outlet_id: 2,
      outlet_name: "Outlet Selatan",
    },
  ],
}

function access(overrides: Record<string, unknown> = {}) {
  return {
    members: [
      {
        id: 40,
        name: "Budi Santoso",
        email: "budi@contoh.id",
        active_password_reset: null,
        email_change_link: null,
        roles: ["employee"],
        status: "active",
        employee: { id: 4, name: "Budi Santoso" },
        outlets: [],
      },
    ],
    invitations: [],
    employees: [
      { id: 4, name: "Budi Santoso", access_status: "active" },
      { id: 5, name: "Citra Dewi", access_status: "none" },
    ],
    outlets: [
      { id: 2, name: "Outlet Selatan", business_unit_name: "Unit Utama" },
    ],
    ...overrides,
  }
}

const SUMMARY = {
  employee_id: 4,
  month: "2026-11",
  last_attendance_at: "2026-11-28T01:15:00+00:00",
  days_present: 12,
  worked_minutes: 5760,
}

function respond(
  handlers: Record<string, (body?: unknown) => unknown> = {}
): void {
  apiRequest.mockImplementation(
    (path: string, options?: { method?: string }) => {
      const method = (options?.method ?? "GET").toUpperCase()
      const key = `${method} ${path.split("?")[0]}`
      if (handlers[key]) return Promise.resolve(handlers[key](options))
      if (path === "/auth/me") return Promise.resolve(OWNER_SESSION)
      if (path === "/management/access") return Promise.resolve(access())
      if (path === "/management/employees") return Promise.resolve(EMPLOYEES)
      if (path === "/management/organization")
        return Promise.resolve(ORGANIZATION)
      if (path.startsWith("/management/employees/4/summary"))
        return Promise.resolve(SUMMARY)
      return Promise.reject(new Error(`unexpected ${key}`))
    }
  )
}

beforeEach(() => {
  apiRequest.mockReset()
  respond()
  window.history.replaceState({}, "", "/karyawan")
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function listNames() {
  const list = screen.getByRole("list", { name: "Karyawan" })
  return within(list)
    .getAllByRole("button")
    .map((row) => row.querySelector(".text-label")?.textContent)
}

async function openOwned() {
  window.history.replaceState({}, "", "/karyawan?tab=active&id=4")
  render(<KaryawanPage />)
  await screen.findByRole("list", { name: "Karyawan" }, WAIT)
}

describe("Karyawan production page", () => {
  it("Muat ulang asks the server again instead of the cached roster", async () => {
    respond()
    render(<KaryawanPage />)
    await screen.findByRole("list", { name: "Karyawan" }, WAIT)
    const before = apiRequest.mock.calls.filter(
      ([path]) => path === "/management/employees"
    ).length
    respond({
      "GET /management/access": () =>
        access({
          members: [],
          employees: [{ id: 5, name: "Citra Dewi", access_status: "none" }],
        }),
      "GET /management/employees": () => ({
        employees: [EMPLOYEES.employees[1]],
      }),
    })
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }))
    await waitFor(
      () =>
        expect(
          apiRequest.mock.calls.filter(
            ([path]) => path === "/management/employees"
          ).length
        ).toBeGreaterThan(before),
      WAIT
    )
    await waitFor(
      () => expect(screen.getByRole("tab", { name: "Aktif 0" })).toBeTruthy(),
      WAIT
    )
  })

  it("drops the cached roster after delete, archive and restore", async () => {
    for (const action of [
      "deleteProfile",
      "archiveProfile",
      "restoreProfile",
    ] as const) {
      respond({
        "DELETE /management/employees/5": () => ({ deleted: true }),
        "POST /management/employees/5/archive": () => ({ archived: true }),
        "POST /management/employees/5/restore": () => ({ restored: true }),
      })
      const source = createCachedKaryawanSource("owner")
      const first = await source.load()
      expect(first.ok).toBe(true)
      expect(source.bootstrap?.()).not.toBeNull()
      const employee = first.ok
        ? first.body.employees.find((row) => row.apiId === 5)
        : undefined
      expect(employee).toBeTruthy()
      if (!employee) return
      const result = await source[action](employee)
      expect(result.ok).toBe(true)
      expect(source.bootstrap?.()).toBeNull()
    }
  })

  it("loads the joined roster into the KPI tabs", async () => {
    respond()
    render(<KaryawanPage />)
    await screen.findByRole("list", { name: "Karyawan" }, WAIT)
    expect(screen.getByRole("tab", { name: "Aktif 1" })).toBeTruthy()
    expect(screen.getByRole("tab", { name: "Belum punya akun 1" })).toBeTruthy()
    expect(listNames()).toEqual(["Budi Santoso"])
    expect(apiRequest).toHaveBeenCalledWith("/management/access")
    expect(apiRequest).toHaveBeenCalledWith("/management/employees")
    expect(apiRequest).toHaveBeenCalledWith("/management/organization")
  })

  it("renders the empty roster without any fixture row", async () => {
    respond({
      "GET /management/access": () =>
        access({ employees: [], members: [], invitations: [] }),
      "GET /management/employees": () => ({ employees: [] }),
    })
    render(<KaryawanPage />)
    expect(await screen.findByText("Belum ada karyawan", {}, WAIT)).toBeTruthy()
    expect(screen.queryByText("Karyawan Contoh 04")).toBeNull()
  })

  it("shows the error state and recovers on Coba lagi", async () => {
    let attempts = 0
    apiRequest.mockImplementation((path: string) => {
      if (path === "/auth/me") return Promise.resolve(OWNER_SESSION)
      if (path === "/management/access") {
        if (attempts++ === 0)
          return Promise.reject(
            new ApiError("Data karyawan belum dapat dimuat.", 500)
          )
        return Promise.resolve(access())
      }
      if (path === "/management/employees") return Promise.resolve(EMPLOYEES)
      if (path === "/management/organization")
        return Promise.resolve(ORGANIZATION)
      return Promise.resolve({})
    })
    render(<KaryawanPage />)
    expect(
      await screen.findByText("Data karyawan belum dapat dimuat.", {}, WAIT)
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }))
    await screen.findByRole("list", { name: "Karyawan" }, WAIT)
  })

  it("renders 403 as the inline no-access message, never a redirect", async () => {
    apiRequest.mockImplementation((path: string) => {
      if (path === "/auth/me") return Promise.resolve(SUPERVISOR_SESSION)
      if (path === "/management/access")
        return Promise.reject(new ApiError("This action is unauthorized.", 403))
      if (path === "/management/employees") return Promise.resolve(EMPLOYEES)
      if (path === "/management/organization")
        return Promise.resolve(ORGANIZATION)
      return Promise.resolve({})
    })
    render(<KaryawanPage />)
    expect(
      await screen.findByText("Anda tidak punya akses ke bagian ini.", {}, WAIT)
    ).toBeTruthy()
    expect(window.location.pathname).toBe("/karyawan")
  })

  it("shows a Supervisor only read + email-change, never owner controls", async () => {
    apiRequest.mockImplementation((path: string) => {
      if (path === "/auth/me") return Promise.resolve(SUPERVISOR_SESSION)
      if (path === "/management/access") return Promise.resolve(access())
      if (path === "/management/employees") return Promise.resolve(EMPLOYEES)
      if (path === "/management/organization")
        return Promise.resolve(ORGANIZATION)
      if (path.startsWith("/management/employees/4/summary"))
        return Promise.resolve(SUMMARY)
      return Promise.resolve({})
    })
    window.history.replaceState({}, "", "/karyawan?id=4")
    render(<KaryawanPage />)
    await screen.findByRole("list", { name: "Karyawan" }, WAIT)
    expect(screen.queryByRole("button", { name: "Tambah karyawan" })).toBeNull()
    const section = screen.getByRole("region", { name: "Akun & akses" })
    expect(
      within(section).queryByRole("button", { name: "Ubah peran" })
    ).toBeNull()
    expect(
      within(section).queryByRole("button", { name: "Lainnya" })
    ).toBeNull()
    expect(
      within(section).getByRole("button", { name: "Buat tautan ubah email" })
    ).toBeTruthy()
  })

  it("creates an invitation link and shows the copy hint, not an email claim", async () => {
    respond({
      "POST /management/access/invitations": () => ({
        invitation: {
          id: 90,
          email: "citra@contoh.id",
          role: "employee",
          status: "pending",
          employee: { id: 5, name: "Citra Dewi" },
          outlets: [],
          invited_by: "Sari Pemilik",
          expires_at: "2026-12-05T01:00:00+00:00",
        },
        activation_token: "a".repeat(64),
      }),
    })
    await openOwned()
    fireEvent.click(screen.getByRole("tab", { name: /Belum punya akun/ }))
    const section = screen.getByRole("region", { name: "Akun & akses" })
    fireEvent.change(within(section).getByLabelText("Email untuk undangan"), {
      target: { value: "citra@contoh.id" },
    })
    fireEvent.click(
      within(section).getByRole("button", { name: "Buat tautan undangan" })
    )
    await waitFor(
      () =>
        expect(screen.getByRole("status").textContent).toContain(
          "Tautan undangan dibuat untuk c***@contoh.id"
        ),
      WAIT
    )
    expect(apiRequest).toHaveBeenCalledWith("/management/access/invitations", {
      method: "POST",
      body: {
        email: "citra@contoh.id",
        role: "employee",
        employee_id: 5,
      },
    })
    expect(screen.queryByText(/terkirim lewat email/)).toBeNull()
  })

  it("shows a 422 message inline when the invitation is rejected", async () => {
    respond({
      "POST /management/access/invitations": () => {
        throw new ApiError("Email ini sudah memiliki akses.", 422, undefined, {
          email: ["Email ini sudah memiliki akses."],
        })
      },
    })
    await openOwned()
    fireEvent.click(screen.getByRole("tab", { name: /Belum punya akun/ }))
    const section = screen.getByRole("region", { name: "Akun & akses" })
    fireEvent.change(within(section).getByLabelText("Email untuk undangan"), {
      target: { value: "citra@contoh.id" },
    })
    fireEvent.click(
      within(section).getByRole("button", { name: "Buat tautan undangan" })
    )
    await waitFor(
      () =>
        expect(screen.getByRole("status").textContent).toContain(
          "Email ini sudah memiliki akses."
        ),
      WAIT
    )
  })

  it("deactivates with a confirmation that names the history, no reason field", async () => {
    respond({
      "PATCH /management/access/members/40": () => ({ updated: true }),
    })
    await openOwned()
    const section = screen.getByRole("region", { name: "Akun & akses" })
    fireEvent.click(within(section).getByRole("button", { name: "Lainnya" }))
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Nonaktifkan akses" })
    )
    const dialog = await screen.findByRole("alertdialog")
    expect(
      within(dialog).getByText(
        "Akun tidak bisa masuk lagi. Riwayat presensi tetap tersimpan."
      )
    ).toBeTruthy()
    expect(within(dialog).queryByLabelText("Alasan")).toBeNull()
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Nonaktifkan akses" })
    )
    await waitFor(
      () =>
        expect(apiRequest).toHaveBeenCalledWith(
          "/management/access/members/40",
          { method: "PATCH", body: { is_active: false } }
        ),
      WAIT
    )
  })

  it("sends the full PUT body for an outlet change with a WIB effective date", async () => {
    respond({
      "PUT /management/employees/4": () => ({
        employee: { ...EMPLOYEES.employees[0], outlet_id: 2 },
      }),
    })
    await openOwned()
    fireEvent.change(screen.getByLabelText("Outlet utama"), {
      target: { value: "3" },
    })
    const bar = screen.getByRole("region", { name: "Perubahan belum disimpan" })
    fireEvent.click(
      within(bar).getByRole("button", { name: "Simpan perubahan" })
    )
    await waitFor(
      () =>
        expect(screen.getByRole("status").textContent).toContain(
          "Perubahan tersimpan"
        ),
      WAIT
    )
    const call = apiRequest.mock.calls.find(
      ([path, options]) =>
        path === "/management/employees/4" && options?.method === "PUT"
    )
    expect(call?.[1].body).toEqual({
      name: "Budi Santoso",
      business_unit_id: 1,
      outlet_id: 3,
      effective_from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    })
  })

  it("surfaces a 422 on the profile save inline", async () => {
    respond({
      "PUT /management/employees/4": () => {
        throw new ApiError(
          "Outlet harus berada di Business Unit.",
          422,
          undefined,
          {
            outlet_id: ["Outlet harus berada di Business Unit."],
          }
        )
      },
    })
    await openOwned()
    fireEvent.change(screen.getByLabelText("Outlet utama"), {
      target: { value: "3" },
    })
    const bar = screen.getByRole("region", { name: "Perubahan belum disimpan" })
    fireEvent.click(
      within(bar).getByRole("button", { name: "Simpan perubahan" })
    )
    await waitFor(
      () =>
        expect(
          screen.getByText("Outlet harus berada di Business Unit.")
        ).toBeTruthy(),
      WAIT
    )
  })

  it("drops the phone field and column from the production page", async () => {
    respond()
    await openOwned()
    const detail = screen.getByRole("region", { name: "Rincian karyawan" })
    expect(within(detail).queryByLabelText("Telepon")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Tambah karyawan" }))
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).queryByLabelText("Telepon")).toBeNull()
    expect(within(dialog).getByLabelText("Email")).toBeTruthy()
  })

  it("reads the month summary for the detail totals", async () => {
    respond({
      "GET /management/employees/4/summary": () => SUMMARY,
    })
    await openOwned()
    await waitFor(() => expect(screen.getByText("12 hari")).toBeTruthy(), WAIT)
  })
})
