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
import { LainnyaPage } from "@/routes/lainnya/-page"

type Roles = Array<"owner" | "supervisor" | "employee">

function session(roles: Roles = ["owner"], kiosk = false) {
  return {
    user: { id: 1, name: "Sari Pemilik", email: "sari@example.test" },
    features: { kiosk_enabled: kiosk },
    memberships: [],
    active_membership: {
      id: 3,
      tenant: { id: 2, name: "Kopi Contoh" },
      roles,
    },
  }
}

const AUDIT_ROW = {
  source_type: "management_change",
  source_id: 901,
  occurred_at: "2026-11-26T10:00:00Z",
  actor_user_id: 1,
  actor_name: "Pemilik Contoh",
  employee_id: 3,
  employee_name: "Karyawan Contoh 03",
  outlet_id: 1,
  outlet_name: "Outlet Utara",
  action:
    "management.attendance_correction.owner_administrative_correction_applied",
  summary:
    "Perubahan attendance correction: owner_administrative_correction_applied",
  reason: "Lupa absen keluar.",
  resource_type: "attendance_correction",
  resource_id: 901,
  context: {
    subject_type: "attendance_correction",
    subject_action: "owner_administrative_correction_applied",
  },
  changes: [{ field: "Absen keluar", before: "Belum ada", after: "17.00" }],
}

const AUDIT_ROW_NO_CHANGES = {
  ...AUDIT_ROW,
  source_id: 902,
  source_type: "approval_request",
  occurred_at: "2026-11-26 07:42:00",
  action: "approval.request.leave",
  summary: "Pengajuan leave (pending)",
  context: { request_type: "leave", status: "pending" },
  resource_type: "approval_leave",
  reason: "Keperluan keluarga.",
  changes: [],
}

const ACCESS = {
  members: [
    { roles: ["owner"] },
    { roles: ["supervisor"] },
    { roles: ["employee"] },
  ],
  employees: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }],
  invitations: [],
  outlets: [],
}

const ORGANIZATION = {
  tenant: { id: 2, name: "Kopi Contoh" },
  roles: ["owner"],
  business_units: [],
  outlets: [
    { id: 1, name: "Outlet Utara", address: null, business_unit_id: 1 },
    { id: 2, name: "Outlet Selatan", address: null, business_unit_id: 1 },
  ],
  employee_count: 4,
}

const KIOSK = {
  kiosks: [
    {
      id: 9,
      name: "Kiosk Utara",
      outlet_id: 1,
      outlet_name: "Outlet Utara",
      paired_at: "2026-11-01T00:00:00Z",
      credential_expires_at: "2027-01-01T00:00:00Z",
      last_seen_at: null,
      revoked_at: null,
    },
  ],
}

const originalLocation = window.location

let sessions = session()
let auditRows: Array<Record<string, unknown>> = [AUDIT_ROW]
let auditTotal = 12
let accessResponse: unknown = ACCESS
let pairError: Error | null = null

beforeEach(() => {
  sessions = session()
  auditRows = [AUDIT_ROW]
  auditTotal = 12
  accessResponse = ACCESS
  pairError = null
  apiRequest.mockReset()
  apiRequest.mockImplementation((path: string) => {
    if (path === "/auth/me") return Promise.resolve(sessions)
    if (path.startsWith("/management/reports/audit/")) {
      const entry = auditRows.find((row) =>
        path.includes(`/${row.source_type}/${row.source_id}`)
      )
      return Promise.resolve({
        entry: entry
          ? { ...entry, details: { catatan: "Catatan rinci" } }
          : null,
      })
    }
    if (path.startsWith("/management/reports/audit?"))
      return Promise.resolve({
        data: auditRows,
        pagination: { total: auditTotal },
      })
    if (path === "/management/access") {
      return accessResponse instanceof Error
        ? Promise.reject(accessResponse)
        : Promise.resolve(accessResponse)
    }
    if (path === "/management/organization")
      return Promise.resolve(ORGANIZATION)
    if (path === "/management/kiosks") return Promise.resolve(KIOSK)
    if (path === "/management/kiosks/pairing-codes")
      return pairError
        ? Promise.reject(pairError)
        : Promise.resolve({
            pairing_code: "KODE-123",
            expires_at: "2026-11-26T11:00:00Z",
          })
    if (path.startsWith("/management/kiosks/") && path.endsWith("/revoke"))
      return Promise.resolve({ revoked: true })
    return Promise.resolve({})
  })
})

afterEach(() => {
  cleanup()
  Object.defineProperty(window, "location", {
    configurable: true,
    value: originalLocation,
  })
})

function kioskCalls() {
  return apiRequest.mock.calls.filter(([path]) =>
    String(path).startsWith("/management/kiosks")
  )
}

describe("production Lainnya page", () => {
  it("loads the seven-day activity, access counts, and the disabled kiosk card", async () => {
    render(<LainnyaPage />)

    expect(
      await screen.findByText(/Koreksi absen oleh Owner diterapkan/)
    ).toBeTruthy()
    expect(screen.getByText("12 aktivitas")).toBeTruthy()
    expect(
      screen.getByRole("link", {
        name: /Akses & peran: 4 karyawan, 1 Owner, 1 Supervisor/,
      })
    ).toBeTruthy()
    expect(screen.getByText("Kiosk belum tersedia di versi ini.")).toBeTruthy()
    expect(screen.queryByText("Aplikasi")).toBeNull()
    // V1.0 disables kiosk: no kiosk API call at all.
    expect(kioskCalls()).toHaveLength(0)
  })

  it("shows the activity clock in WIB, not the UTC wall time", async () => {
    // 10:00 UTC is 17.00 WIB; the old naive parse echoed 10.00 here.
    render(<LainnyaPage />)
    await screen.findByText(/Koreksi absen oleh Owner diterapkan/)
    expect(
      screen.getByText(/Koreksi absen oleh Owner diterapkan · 17\.00/)
    ).toBeTruthy()
  })

  it("reads a legacy naive UTC timestamp as UTC and still shows WIB", async () => {
    // The audit API used to emit "2026-11-26 07:42:00" with no offset.
    auditRows = [AUDIT_ROW_NO_CHANGES]
    render(<LainnyaPage />)
    await screen.findByText(/Pengajuan izin \(menunggu\)/)
    // 07:42 UTC is 14.42 WIB.
    expect(
      screen.getByText(/Pengajuan izin \(menunggu\) · 14\.42/)
    ).toBeTruthy()
  })

  it("labels each row from the structured context, never raw enums", async () => {
    render(<LainnyaPage />)
    await screen.findByText(/Koreksi absen oleh Owner diterapkan/)
    const rows = [...document.querySelectorAll("[data-activity-row]")]
    for (const row of rows) expect(row.textContent).not.toMatch(/_[a-z]/)
  })

  it("shows the empty state when there is no activity", async () => {
    auditRows = []
    auditTotal = 0
    render(<LainnyaPage />)
    expect(
      await screen.findByText("Belum ada aktivitas dalam 7 hari terakhir")
    ).toBeTruthy()
    expect(screen.getByText("0 aktivitas")).toBeTruthy()
  })

  it("shows an inline error with Coba lagi and recovers on retry", async () => {
    let calls = 0
    const base = apiRequest.getMockImplementation()
    apiRequest.mockImplementation((path: string, options?: unknown) => {
      if (path.startsWith("/management/reports/audit?")) {
        calls += 1
        if (calls === 1)
          return Promise.reject(new ApiError("Audit sedang sibuk.", 500))
      }
      return base?.(path, options)
    })
    render(<LainnyaPage />)

    expect(
      await screen.findByText(
        "Riwayat aktivitas belum dapat dimuat. Coba lagi."
      )
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }))
    expect(
      await screen.findByText(/Koreksi absen oleh Owner diterapkan/)
    ).toBeTruthy()
  })

  it("shows the inline 403 state without redirecting", async () => {
    accessResponse = new ApiError("Forbidden", 403)
    const assign = vi.fn()
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, assign },
    })
    render(<LainnyaPage />)
    expect(
      await screen.findByText("Anda tidak punya akses ke bagian ini.")
    ).toBeTruthy()
    expect(assign).not.toHaveBeenCalled()
  })

  it("shows tenant rename activity with organization labels and name changes", async () => {
    auditRows = [
      {
        ...AUDIT_ROW,
        source_id: 903,
        employee_id: null,
        employee_name: null,
        outlet_id: null,
        outlet_name: null,
        action: "management.tenant.updated",
        context: { subject_type: "tenant", subject_action: "updated" },
        changes: [{ field: "name", before: "Nama Lama", after: "Nama Baru" }],
      },
    ]
    render(<LainnyaPage />)

    expect(
      await screen.findByText("Nama organisasi diubah · 17.00")
    ).toBeTruthy()
    const row = document.querySelector(
      '[data-activity-row="management_change-903"]'
    )
    expect(row?.textContent).toContain('"Nama Lama" → "Nama Baru"')
    expect(row?.textContent).toContain("Organisasi")
    expect(row?.textContent).not.toContain("Semua outlet")
    expect(row?.textContent).not.toContain("Karyawan & akses")
  })

  it("shows tenant creation activity as organization", async () => {
    auditRows = [
      {
        ...AUDIT_ROW,
        source_id: 904,
        employee_id: null,
        employee_name: null,
        outlet_id: null,
        outlet_name: null,
        action: "management.tenant.created",
        context: { subject_type: "tenant", subject_action: "created" },
        changes: [],
      },
    ]
    render(<LainnyaPage />)

    expect(await screen.findByText("Organisasi dibuat · 17.00")).toBeTruthy()
    const row = document.querySelector(
      '[data-activity-row="management_change-904"]'
    )
    expect(row?.textContent).toContain("Organisasi")
    expect(row?.textContent).not.toContain("Semua outlet")
    expect(row?.textContent).not.toContain("Karyawan & akses")
  })

  it("renames the organization and propagates the session name", async () => {
    render(<LainnyaPage />)
    await screen.findByText(/Koreksi absen oleh Owner diterapkan/)
    expect(screen.getAllByText("Kopi Contoh").length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole("button", { name: "Ubah nama" }))
    const dialog = await screen.findByRole("dialog")
    const input = within(dialog).getByLabelText("Nama organisasi")
    const save = within(dialog).getByRole("button", { name: "Simpan" })
    expect(save.hasAttribute("disabled")).toBe(true)

    fireEvent.change(input, { target: { value: "Kopi Nusantara" } })
    expect(save.hasAttribute("disabled")).toBe(false)
    fireEvent.click(save)

    await waitFor(() =>
      expect(
        screen.getAllByText("Kopi Nusantara").length
      ).toBeGreaterThanOrEqual(3)
    )
    expect(apiRequest).toHaveBeenCalledWith("/management/organization", {
      method: "PUT",
      body: { name: "Kopi Nusantara" },
    })
    expect(screen.getByText("Nama organisasi diperbarui.")).toBeTruthy()
  })

  it("shows the organization card without edit action for supervisors", async () => {
    sessions = session(["supervisor"])
    render(<LainnyaPage />)
    await screen.findByText(/Koreksi absen oleh Owner diterapkan/)
    expect(screen.getAllByText("Kopi Contoh").length).toBeGreaterThan(0)
    expect(screen.queryByRole("button", { name: "Ubah nama" })).toBeNull()
  })

  it("shows organization name validation errors inline", async () => {
    const base = apiRequest.getMockImplementation()
    apiRequest.mockImplementation((path: string, options?: unknown) => {
      if (
        path === "/management/organization" &&
        (options as { method?: string } | undefined)?.method === "PUT"
      )
        return Promise.reject(
          new ApiError("Nama organisasi tidak valid.", 422, undefined, {
            name: ["Nama organisasi harus unik."],
          })
        )
      return base?.(path, options)
    })
    render(<LainnyaPage />)
    await screen.findByText(/Koreksi absen oleh Owner diterapkan/)
    fireEvent.click(screen.getByRole("button", { name: "Ubah nama" }))
    const dialog = await screen.findByRole("dialog")
    fireEvent.change(within(dialog).getByLabelText("Nama organisasi"), {
      target: { value: "Nama Dipakai" },
    })
    fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }))
    expect(
      await within(dialog).findByText("Nama organisasi harus unik.")
    ).toBeTruthy()
  })

  it("keeps the supervisor read-only with a scoped caption", async () => {
    sessions = session(["supervisor"])
    render(<LainnyaPage />)

    expect(
      await screen.findByText(/Koreksi absen oleh Owner diterapkan/)
    ).toBeTruthy()
    expect(screen.queryByRole("link", { name: /Akses & peran/ })).toBeNull()
    expect(screen.getByText("Dikelola Owner")).toBeTruthy()
    expect(
      screen.getByText(
        "Outlet yang dapat Anda akses: Outlet Utara, Outlet Selatan · hanya baca"
      )
    ).toBeTruthy()
    expect(screen.queryByText("Aplikasi")).toBeNull()
  })

  it("opens the detail and shows the before/after changes", async () => {
    render(<LainnyaPage />)
    await screen.findByText(/Koreksi absen oleh Owner diterapkan/)
    fireEvent.click(
      document.querySelector(
        '[data-activity-row="management_change-901"]'
      ) as HTMLElement
    )
    const dialog = await screen.findByRole("dialog")
    const row = await within(dialog).findByRole("row", { name: /Absen keluar/ })
    expect(within(row).getByText("Belum ada")).toBeTruthy()
    expect(within(row).getByText("17.00")).toBeTruthy()
  })

  it("falls back to plain details when a row has no changes", async () => {
    auditRows = [AUDIT_ROW_NO_CHANGES]
    render(<LainnyaPage />)
    await screen.findByText(/Pengajuan izin \(menunggu\)/)
    fireEvent.click(
      document.querySelector(
        '[data-activity-row="approval_request-902"]'
      ) as HTMLElement
    )
    const dialog = await screen.findByRole("dialog")
    expect(await within(dialog).findByText("Catatan rinci")).toBeTruthy()
  })

  it("revokes a kiosk without asking for a reason when kiosk is enabled", async () => {
    sessions = session(["owner"], true)
    render(<LainnyaPage />)

    const card = await screen.findByRole("button", {
      name: /Kiosk: 1 perangkat terdaftar/,
    })
    fireEvent.click(card)
    const dialog = await screen.findByRole("dialog")
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Cabut akses perangkat" })
    )

    await waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith("/management/kiosks/9/revoke", {
        method: "POST",
      })
    )
    expect(
      await screen.findByText("Akses perangkat kiosk dicabut.")
    ).toBeTruthy()
  })

  it("surfaces a 422 pairing error inline in the kiosk sheet", async () => {
    sessions = session(["owner"], true)
    pairError = new ApiError("Nama sudah dipakai.", 422, undefined, {
      name: ["Nama perangkat sudah dipakai."],
    })
    render(<LainnyaPage />)

    fireEvent.click(
      await screen.findByRole("button", {
        name: /Kiosk: 1 perangkat terdaftar/,
      })
    )
    const dialog = await screen.findByRole("dialog")
    fireEvent.change(within(dialog).getByLabelText("Outlet"), {
      target: { value: "1" },
    })
    fireEvent.change(within(dialog).getByLabelText("Nama perangkat"), {
      target: { value: "Kiosk Baru" },
    })
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Buat kode pemasangan" })
    )

    expect(
      await within(dialog).findByText("Nama perangkat sudah dipakai.")
    ).toBeTruthy()
    expect(apiRequest).toHaveBeenCalledWith(
      "/management/kiosks/pairing-codes",
      {
        method: "POST",
        body: { outlet_id: 1, name: "Kiosk Baru" },
      }
    )
  })
})
