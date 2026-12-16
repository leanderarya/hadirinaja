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

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }))

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiRequest,
}))
vi.mock("@/components/management-sidebar", () => ({
  useLogout: () => ({
    busy: false,
    error: "",
    logout: vi.fn().mockResolvedValue(undefined),
  }),
}))

import { clearBackofficeSessionStore } from "@/components/backoffice/backoffice-session"
import { ApiError } from "@/lib/api"
import {
  hasCached,
  resetSwrCache,
  revalidate,
} from "@/lib/backoffice/swr-cache"
import { swrKeys } from "@/lib/backoffice/swr-keys"
import { OutletPage } from "./-page"

const TODAY = "2026-11-28"
const TOMORROW = "2026-11-29"

const SESSION = (roles: string[], personalPhotoRequired = false) => ({
  user: { id: 1, name: "Sari Pemilik", email: "sari@example.test" },
  features: {
    kiosk_enabled: true,
    personal_photo_required: personalPhotoRequired,
  },
  available_attendance_modes: personalPhotoRequired
    ? ["personal"]
    : ["personal", "kiosk", "hybrid"],
  memberships: [],
  active_membership: { id: 3, tenant: { id: 2, name: "Kopi Contoh" }, roles },
})

const ORGANIZATION = {
  tenant: { id: 2, name: "Kopi Contoh" },
  roles: ["owner"],
  business_units: [{ id: 2, name: "Pusat" }],
  outlets: [
    {
      id: 7,
      name: "Outlet Utara",
      address: "Jl. Contoh 12",
      business_unit_id: 2,
      latitude: -6.9667,
      longitude: 110.4167,
      radius_meters: 75,
      employee_count: 8,
    },
    {
      id: 8,
      name: "Outlet Selatan",
      address: null,
      business_unit_id: 2,
      latitude: null,
      longitude: null,
      radius_meters: 100,
      employee_count: 3,
    },
  ],
  employee_count: 11,
}

const CONFIGURATION = {
  late_tolerance_minutes: 5,
  check_in_window: { early_minutes: 60, late_minutes: 60 },
  attendance_mode: "personal",
  personal_location_validation: {
    required: true,
    radius_meters: 100,
    max_accuracy_meters: 50,
    latitude: null,
    longitude: null,
  },
  retroactive_request_limit_days: 7,
  operational_review: {
    schedule_change_reason_required: true,
    minimum_notice_hours: 24,
  },
  require_personal_photo: true,
  auto_checkout_hours: 16,
}

function orgPolicy(extraTenantVersions: Array<Record<string, unknown>> = []) {
  return {
    effective_date: TODAY,
    effective: {
      effective_from: "2026-11-01",
      configuration: CONFIGURATION,
      tenant_default: CONFIGURATION,
      outlet_overrides: {},
      tenant_version_id: 5,
      outlet_version_id: null,
    },
    history: {
      tenant_versions: [
        {
          id: 5,
          effective_from: "2026-11-01",
          configuration: CONFIGURATION,
          reason: "Aturan awal",
          actor_user_id: 11,
        },
        ...extraTenantVersions,
      ],
      outlet_versions: [],
    },
  }
}

function outletPolicy(
  overrides: Record<string, unknown> | null,
  extraOutletVersions: Array<Record<string, unknown>> = []
) {
  const effectiveConfig = structuredClone(CONFIGURATION) as Record<
    string,
    unknown
  >
  if (overrides?.late_tolerance_minutes !== undefined)
    effectiveConfig.late_tolerance_minutes = overrides.late_tolerance_minutes
  if (overrides?.personal_location_validation) {
    effectiveConfig.personal_location_validation = {
      ...(effectiveConfig.personal_location_validation as Record<
        string,
        unknown
      >),
      ...(overrides.personal_location_validation as Record<string, unknown>),
    }
  }
  const hasOverride = Boolean(overrides && Object.keys(overrides).length)
  return {
    effective_date: TODAY,
    effective: {
      effective_from: "2026-11-02",
      configuration: effectiveConfig,
      tenant_default: CONFIGURATION,
      outlet_overrides: overrides ?? {},
      tenant_version_id: 5,
      outlet_version_id: hasOverride ? 9 : null,
    },
    history: {
      tenant_versions: [],
      outlet_versions: hasOverride
        ? [
            {
              id: 9,
              effective_from: "2026-11-02",
              overrides,
              reason: "Dalam mal",
              actor_user_id: 11,
            },
            ...extraOutletVersions,
          ]
        : extraOutletVersions,
    },
  }
}

const MEMBERS = {
  members: [
    { id: 3, user_id: 11, name: "Sari Pemilik", roles: ["owner"], status: "active" },
  ],
}

/** Routes the mocked apiRequest by path, mirroring the real endpoints. */
function routeApi(
  options: {
    roles?: string[]
    outlets?: typeof ORGANIZATION.outlets
    outletsFail?: unknown
    policyFail?: unknown
    globalPhotoRequired?: boolean
    orgPolicyOverride?: ReturnType<typeof orgPolicy>
    outlet7Overrides?: Record<string, unknown> | null
    outlet7ExtraVersions?: Array<Record<string, unknown>>
    write?: (path: string, body: unknown) => unknown
  } = {}
) {
  const outlets = options.outlets ?? ORGANIZATION.outlets
  return (path: string, init?: { method?: string; body?: unknown }) => {
    if (path === "/auth/me")
      return Promise.resolve(
        SESSION(options.roles ?? ["owner"], options.globalPhotoRequired)
      )
    const method = init?.method ?? "GET"
    if (method !== "GET" && options.write) {
      const result = options.write(path, init?.body)
      if (result !== undefined) return result
    }
    if (path === "/management/organization") {
      if (options.outletsFail) return Promise.reject(options.outletsFail)
      return Promise.resolve({ ...ORGANIZATION, outlets })
    }
    if (path === "/management/access") return Promise.resolve(MEMBERS)
    const preview = /^\/management\/outlets\/(\d+)\/deletion-preview$/.exec(
      path
    )
    if (preview) {
      const activeEmployees = Array.from({ length: 12 }, (_, index) => ({
        id: index + 1,
        name: [
          "Arya",
          "Budi",
          "Citra",
          ...Array.from({ length: 9 }, (_, n) => `Karyawan ${n + 4}`),
        ][index],
      }))
      return Promise.resolve({
        mode: "archive",
        history: {},
        active_employees: activeEmployees,
        active_sessions: 0,
        can_proceed: false,
        blocked_reason: "Pindahkan karyawan aktif dulu",
        is_last_active_outlet: false,
        outlet: {
          id: Number(preview[1]),
          name: preview[1] === "7" ? "Outlet Utara" : "Outlet Selatan",
        },
      })
    }
    if (path === "/management/scheduling/policies") {
      if (options.policyFail) return Promise.reject(options.policyFail)
      return Promise.resolve(options.orgPolicyOverride ?? orgPolicy())
    }
    const outlet = /^\/management\/scheduling\/policies\?outlet_id=(\d+)$/.exec(
      path
    )
    if (outlet) {
      const id = Number(outlet[1])
      if (id === 7) {
        return Promise.resolve(
          outletPolicy(
            options.outlet7Overrides !== undefined
              ? options.outlet7Overrides
              : {
                  personal_location_validation: {
                    radius_meters: 75,
                    max_accuracy_meters: 35,
                  },
                },
            options.outlet7ExtraVersions ?? []
          )
        )
      }
      return Promise.resolve(outletPolicy(null))
    }
    if (method === "POST" || method === "PUT") return Promise.resolve({})
    return Promise.reject(new Error(`Unexpected request: ${method} ${path}`))
  }
}

function open(roles: string[] = ["owner"]) {
  apiRequest.mockImplementation(routeApi({ roles }))
  return render(<OutletPage />)
}

async function ready() {
  await screen.findByTestId("detail-header")
}

beforeEach(() => {
  // Pin the clock to TODAY (10.00 WIB) so "today" is deterministic.
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date(`${TODAY}T03:00:00Z`))
  apiRequest.mockReset()
  clearBackofficeSessionStore()
  resetSwrCache()
  window.history.replaceState({}, "", "/outlet")
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("production Outlet page", () => {
  it("summarizes blocked employees and links to the filtered roster", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))
    expect(await screen.findByText("Belum bisa diarsipkan")).toBeTruthy()
    expect(screen.getByTestId("blocked-employee-summary").textContent).toBe(
      "Arya, Budi, Citra, dan 9 lainnya."
    )
    expect(screen.queryByRole("button", { name: "Arsipkan outlet" })).toBeNull()
    expect(
      screen
        .getByRole("link", { name: "Lihat karyawan →" })
        .getAttribute("href")
    ).toBe("/karyawan?outlet=7")
  })

  it("moves employees without archiving and invalidates the employee roster cache", async () => {
    const writes: string[] = []
    apiRequest.mockImplementation(
      routeApi({
        write: (path) => {
          writes.push(path)
          return Promise.resolve({
            moved: 12,
            target_outlet: { id: 8, name: "Outlet Selatan" },
          })
        },
      })
    )
    await revalidate(swrKeys.karyawan(), async () => ({ stale: true }))
    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))
    await screen.findByText("Belum bisa diarsipkan")
    fireEvent.click(
      screen.getByRole("button", { name: "Pindahkan semua karyawan…" })
    )
    const dialog = await screen.findByRole("dialog")
    expect(
      within(dialog).getByRole("heading", {
        name: "Pindahkan 12 karyawan dari Outlet Utara",
      })
    ).toBeTruthy()
    fireEvent.click(within(dialog).getByRole("checkbox"))
    fireEvent.click(within(dialog).getByRole("button", { name: "Pindahkan" }))
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "12 karyawan dipindah ke Outlet Selatan"
      )
    )
    expect(writes).toEqual(["/management/outlets/7/move-employees"])
    expect(hasCached(swrKeys.karyawan())).toBe(false)
  })

  it("archives the source outlet after a successful move when checked", async () => {
    const writes: string[] = []
    apiRequest.mockImplementation(
      routeApi({
        write: (path) => {
          writes.push(path)
          if (path.endsWith("move-employees"))
            return Promise.resolve({
              moved: 12,
              target_outlet: { id: 8, name: "Outlet Selatan" },
            })
          return Promise.resolve({ archived: true })
        },
      })
    )
    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))
    await screen.findByText("Belum bisa diarsipkan")
    fireEvent.click(
      screen.getByRole("button", { name: "Pindahkan semua karyawan…" })
    )
    const dialog = await screen.findByRole("dialog")
    expect(
      (within(dialog).getByRole("checkbox") as HTMLButtonElement).getAttribute(
        "aria-checked"
      )
    ).toBe("true")
    fireEvent.click(within(dialog).getByRole("button", { name: "Pindahkan" }))
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "· outlet diarsipkan"
      )
    )
    expect(writes).toEqual([
      "/management/outlets/7/move-employees",
      "/management/outlets/7/archive",
    ])
  })

  it("keeps the move dialog open on a 409 and refreshes the blocked preview", async () => {
    const previewReads: string[] = []
    apiRequest.mockImplementation(
      routeApi({
        write: (path) =>
          path.endsWith("move-employees")
            ? Promise.reject(
                new ApiError(
                  "Ada karyawan yang sedang bekerja di outlet ini.",
                  409
                )
              )
            : undefined,
      })
    )
    const originalImplementation = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(
      (path: string, init?: { method?: string; body?: unknown }) => {
        if (path.includes("deletion-preview")) previewReads.push(path)
        return originalImplementation?.(path, init)
      }
    )
    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))
    await screen.findByText("Belum bisa diarsipkan")
    fireEvent.click(
      screen.getByRole("button", { name: "Pindahkan semua karyawan…" })
    )
    const dialog = await screen.findByRole("dialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Pindahkan" }))
    expect(await within(dialog).findByRole("alert")).toBeTruthy()
    await waitFor(() => expect(previewReads.length).toBeGreaterThan(1))
  })

  it("disables moving when no other active outlet is available", async () => {
    apiRequest.mockImplementation(
      routeApi({ outlets: [ORGANIZATION.outlets[0]] })
    )
    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))
    await screen.findByText("Belum bisa diarsipkan")
    fireEvent.click(
      screen.getByRole("button", { name: "Pindahkan semua karyawan…" })
    )
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByText("Tambah outlet lain dulu")).toBeTruthy()
    expect(
      within(dialog)
        .getByRole("button", { name: "Pindahkan" })
        .hasAttribute("disabled")
    ).toBe(true)
  })

  it("does not show archive or move actions to a Supervisor", async () => {
    open(["supervisor"])
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))
    expect(
      await screen.findByRole("heading", { name: "Outlet Utara" })
    ).toBeTruthy()
    expect(screen.queryByText("Belum bisa diarsipkan")).toBeNull()
    expect(
      screen.queryByRole("button", { name: "Pindahkan semua karyawan…" })
    ).toBeNull()
    expect(screen.queryByRole("button", { name: "Arsipkan outlet" })).toBeNull()
  })

  it("lists Semua outlet on top followed by outlets with overrides and following status", async () => {
    open()
    await ready()
    const list = screen.getByRole("list", { name: "Outlet" })
    const rows = within(list).getAllByRole("button")
    expect(rows.map((row) => row.id)).toEqual([
      "outlet-row-org",
      "outlet-row-7",
      "outlet-row-8",
    ])
    expect(rows[0].textContent).toContain("Semua outlet")
    expect(rows[0].textContent).not.toContain("Aturan organisasi")
    expect(rows[1].textContent).toContain("Outlet Utara")
    expect(rows[1].textContent).toContain("8 karyawan")
    expect(rows[1].textContent).toContain("Aturan khusus")
    expect(rows[2].textContent).toContain("Outlet Selatan")
    expect(rows[2].textContent).toContain("Alamat belum diisi")
    expect(rows[2].textContent).not.toContain("Aturan khusus")
  })

  it("opens Semua outlet in read mode without Info outlet and exposes section Ubah triggers", async () => {
    open()
    await ready()
    const detail = screen.getByRole("region", { name: "Rincian outlet" })
    expect(
      within(detail).getByRole("heading", { name: "Semua outlet" })
    ).toBeTruthy()
    expect(
      within(detail).getByText(
        "Berlaku untuk outlet yang tidak punya aturan khusus."
      )
    ).toBeTruthy()
    expect(within(detail).queryByRole("heading", { name: "Info outlet" })).toBeNull()
    expect(within(detail).getByRole("heading", { name: "Lokasi" })).toBeTruthy()
    expect(within(detail).getByRole("heading", { name: "Jam absen" })).toBeTruthy()
    expect(within(detail).getByRole("heading", { name: "Cara absen" })).toBeTruthy()
    expect(
      within(detail).getByRole("heading", { name: /Pengaturan lanjutan/ })
    ).toBeTruthy()
    expect(within(detail).getByRole("heading", { name: /Riwayat/ })).toBeTruthy()
    // Read mode by default: no input controls visible until Ubah is clicked.
    expect(within(detail).queryByLabelText(/Radius/)).toBeNull()
  })

  it("locks the photo switch when the system requires photo evidence", async () => {
    apiRequest.mockImplementation(routeApi({ globalPhotoRequired: true }))
    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getByRole("button", { name: "Ubah Cara absen" }))
    const photoSwitch = screen.getByRole("switch", { name: "Foto wajib" })
    expect(photoSwitch.getAttribute("aria-checked")).toBe("true")
    expect(photoSwitch.hasAttribute("data-disabled")).toBe(true)
    expect(
      screen.getByText("Diwajibkan sistem untuk semua organisasi.")
    ).toBeTruthy()
  })

  it("shows empty point state with Atur titik button on an outlet without coordinates", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Selatan/ }))
    const detail = screen.getByRole("region", { name: "Rincian outlet" })
    expect(within(detail).getByText(/Titik belum diatur/)).toBeTruthy()
    expect(within(detail).getByText("Titik lokasi belum diisi")).toBeTruthy()
    expect(
      within(detail).getByRole("button", { name: "Atur titik Lokasi" })
    ).toBeTruthy()
  })

  it("opens only one section at a time and prompts Buang perubahan? when dirty", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))

    fireEvent.click(screen.getByRole("button", { name: "Ubah Jam absen" }))
    const toleranceInput = screen.getByLabelText(
      "Toleransi terlambat (menit)"
    ) as HTMLInputElement
    fireEvent.change(toleranceInput, { target: { value: "12" } })

    // Trying to open another section while dirty triggers confirmation.
    fireEvent.click(screen.getByRole("button", { name: "Ubah Cara absen" }))
    const dialog = await screen.findByRole("alertdialog")
    expect(within(dialog).getByText("Buang perubahan?")).toBeTruthy()

    // Cancel keeps the user's draft intact.
    fireEvent.click(within(dialog).getByRole("button", { name: "Lanjut ubah" }))
    expect(
      (screen.getByLabelText("Toleransi terlambat (menit)") as HTMLInputElement)
        .value
    ).toBe("12")

    // Confirming discards the draft and opens the newly chosen section.
    fireEvent.click(screen.getByRole("button", { name: "Ubah Cara absen" }))
    const dialog2 = await screen.findByRole("alertdialog")
    fireEvent.click(
      within(dialog2).getByRole("button", { name: "Buang perubahan" })
    )
    expect(screen.queryByLabelText("Toleransi terlambat (menit)")).toBeNull()
    expect(screen.getByRole("combobox", { name: "Cara absen" })).toBeTruthy()
  })

  it("prompts Buang perubahan? when switching to another outlet with unsaved edits", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: "Ubah Jam absen" }))
    fireEvent.change(screen.getByLabelText("Toleransi terlambat (menit)"), {
      target: { value: "18" },
    })

    fireEvent.click(screen.getByRole("button", { name: /Outlet Selatan/ }))
    const dialog = await screen.findByRole("alertdialog")
    expect(within(dialog).getByText("Buang perubahan?")).toBeTruthy()
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Buang perubahan" })
    )
    expect(
      screen.getByRole("heading", { name: "Outlet Selatan" })
    ).toBeTruthy()
    expect(screen.queryByLabelText("Toleransi terlambat (menit)")).toBeNull()
  })

  it("saves Semua outlet section changes with effective_from = today and revise_existing when today exists", async () => {
    const writes: Array<{ path: string; body: unknown }> = []
    apiRequest.mockImplementation(
      routeApi({
        orgPolicyOverride: orgPolicy([
          {
            id: 6,
            effective_from: TODAY,
            configuration: CONFIGURATION,
            reason: "Versi hari ini",
            actor_user_id: 11,
          },
        ]),
        write: (path, body) => {
          writes.push({ path, body })
          return Promise.resolve({ version: { id: 6 } })
        },
      })
    )
    render(<OutletPage />)
    await ready()

    fireEvent.click(screen.getByRole("button", { name: "Ubah Lokasi" }))
    fireEvent.change(screen.getByLabelText("Radius dari titik lokasi (meter)"), {
      target: { value: "150" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }))

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].path).toBe("/management/scheduling/policies/tenant")
    expect(writes[0].body).toMatchObject({
      effective_from: TODAY,
      revise_existing: true,
      configuration: {
        personal_location_validation: { radius_meters: 150 },
      },
    })
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Aturan semua outlet tersimpan."
      )
    )
  })

  it("edits Pengaturan lanjutan including max_accuracy_meters and validates ranges", async () => {
    const writes: Array<{ path: string; body: unknown }> = []
    apiRequest.mockImplementation(
      routeApi({
        write: (path, body) => {
          writes.push({ path, body })
          return Promise.resolve({ version: { id: 12 } })
        },
      })
    )
    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))

    fireEvent.click(
      screen.getByRole("button", { name: "Ubah Pengaturan lanjutan" })
    )
    const gpsInput = screen.getByLabelText("Batas akurasi GPS (meter)")
    fireEvent.change(gpsInput, { target: { value: "5" } })
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }))
    expect(screen.getByText("Isi bilangan bulat 10–150.")).toBeTruthy()
    expect(writes).toHaveLength(0)

    fireEvent.change(gpsInput, { target: { value: "25" } })
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }))

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].path).toBe("/management/scheduling/outlets/7/policy")
    expect(writes[0].body).toMatchObject({
      effective_from: TODAY,
      overrides: {
        personal_location_validation: {
          radius_meters: 75,
          max_accuracy_meters: 25,
        },
      },
    })
  })

  it("reverts an overridden outlet field via Kembalikan ke semua outlet", async () => {
    const writes: Array<{ path: string; body: unknown }> = []
    apiRequest.mockImplementation(
      routeApi({
        write: (path, body) => {
          writes.push({ path, body })
          return Promise.resolve({ version: { id: 12 } })
        },
      })
    )
    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))

    // Read mode keeps revert links hidden and shows a section badge instead.
    expect(screen.queryByRole("button", { name: /Kembalikan/ })).toBeNull()
    expect(screen.getByTestId("section-override-location").textContent).toBe(
      "Khusus"
    )
    expect(screen.queryByText("Aturan khusus outlet")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Ubah Lokasi" }))
    const revertRadius = screen.getByRole("button", {
      name: "Kembalikan Radius absen ke semua outlet",
    })
    fireEvent.click(revertRadius)

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].path).toBe("/management/scheduling/outlets/7/policy")
    expect(writes[0].body).toEqual({
      effective_from: TODAY,
      reason: "Kembalikan ke semua outlet: Radius absen",
      overrides: {
        personal_location_validation: {
          max_accuracy_meters: 35,
        },
      },
    })
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Radius absen dikembalikan ke semua outlet."
      )
    )
  })

  it("saves Info outlet (name and address) via PUT /management/outlets/{id}", async () => {
    const writes: Array<{ path: string; body: unknown }> = []
    apiRequest.mockImplementation(
      routeApi({
        write: (path, body) => {
          writes.push({ path, body })
          return Promise.resolve({ outlet: { id: 7 } })
        },
      })
    )
    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))
    fireEvent.click(screen.getByRole("button", { name: "Ubah Info outlet" }))
    fireEvent.change(screen.getByLabelText("Nama outlet"), {
      target: { value: "Outlet Utara Baru" },
    })
    fireEvent.change(screen.getByLabelText("Alamat (opsional)"), {
      target: { value: "Jl. Baru No. 8" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }))

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toEqual({
      path: "/management/outlets/7",
      body: { name: "Outlet Utara Baru", address: "Jl. Baru No. 8" },
    })
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Info Outlet Utara Baru diperbarui."
      )
    )
  })

  it("moves an outlet point via paste coordinates in Lokasi edit mode", async () => {
    const writes: Array<{ path: string; body: unknown }> = []
    apiRequest.mockImplementation(
      routeApi({
        write: (path, body) => {
          writes.push({ path, body })
          return Promise.resolve({ version: { id: 12 } })
        },
      })
    )
    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))
    fireEvent.click(screen.getByRole("button", { name: "Ubah Lokasi" }))

    fireEvent.change(
      screen.getByLabelText("Tempel koordinat dari Google Maps"),
      { target: { value: "-6.95, 110.45" } }
    )
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }))

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].path).toBe("/management/scheduling/outlets/7/policy")
    expect(writes[0].body).toMatchObject({
      effective_from: TODAY,
      overrides: {
        personal_location_validation: {
          radius_meters: 75,
          max_accuracy_meters: 35,
          latitude: -6.95,
          longitude: 110.45,
        },
      },
    })
  })

  it("shows conflict message + reload button on 409 without discarding user input", async () => {
    apiRequest.mockImplementation(
      routeApi({
        write: () =>
          Promise.reject(
            new ApiError("Versi sudah berubah.", 409, "POLICY_CONFLICT")
          ),
      })
    )
    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getByRole("button", { name: "Ubah Jam absen" }))
    const input = screen.getByLabelText(
      "Toleransi terlambat (menit)"
    ) as HTMLInputElement
    fireEvent.change(input, { target: { value: "15" } })
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }))

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain(
      "Aturan baru saja diubah orang lain. Muat ulang untuk melihat nilai terbaru."
    )
    // Draft input remains intact until Muat ulang is clicked.
    expect(
      (screen.getByLabelText("Toleransi terlambat (menit)") as HTMLInputElement)
        .value
    ).toBe("15")

    fireEvent.click(within(alert).getByRole("button", { name: "Muat ulang" }))
    await waitFor(() =>
      expect(screen.queryByLabelText("Toleransi terlambat (menit)")).toBeNull()
    )
  })

  it("shows offline error message and keeps form open on network failure", async () => {
    apiRequest.mockImplementation(
      routeApi({
        write: () => Promise.reject(new TypeError("Failed to fetch")),
      })
    )
    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getByRole("button", { name: "Ubah Jam absen" }))
    const input = screen.getByLabelText(
      "Toleransi terlambat (menit)"
    ) as HTMLInputElement
    fireEvent.change(input, { target: { value: "20" } })
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }))

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain(
      "Belum tersimpan. Periksa koneksi lalu coba lagi."
    )
    expect(
      (screen.getByLabelText("Toleransi terlambat (menit)") as HTMLInputElement)
        .value
    ).toBe("20")
  })

  it("shows an empty state when the tenant has no outlets", async () => {
    apiRequest.mockImplementation(routeApi({ outlets: [] }))
    render(<OutletPage />)
    await ready()
    expect(await screen.findByText("Belum ada outlet")).toBeTruthy()
  })

  it("shows a retryable error when the organization cannot load", async () => {
    apiRequest.mockImplementation(
      routeApi({ outletsFail: new ApiError("Jaringan putus", 500) })
    )
    render(<OutletPage />)
    expect((await screen.findByText("Jaringan putus")).textContent).toBe(
      "Jaringan putus"
    )
    const detail = document.querySelector(
      "[aria-label='Rincian outlet']"
    ) as HTMLElement
    const retry = within(detail).getByRole("button", { name: "Coba lagi" })
    apiRequest.mockImplementation(routeApi())
    fireEvent.click(retry)
    await ready()
    expect(await screen.findByText("Outlet Utara")).toBeTruthy()
  })

  it("renders a 403 inline instead of redirecting", async () => {
    apiRequest.mockImplementation(
      routeApi({
        outletsFail: new ApiError("Tidak diizinkan", 403),
      })
    )
    render(<OutletPage />)
    expect(
      await screen.findByText("Anda tidak punya akses ke bagian ini.")
    ).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Tambah outlet" })).toBeNull()
  })

  it("creates an outlet with its geodata in a single POST", async () => {
    const writes: Array<{ path: string; body: unknown }> = []
    apiRequest.mockImplementation(
      routeApi({
        write: (path, body) => {
          writes.push({ path, body })
          return Promise.resolve({ outlet: { id: 20 } })
        },
      })
    )
    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getAllByRole("button", { name: "Tambah outlet" })[0])
    const sheet = await screen.findByRole("dialog")
    fireEvent.change(within(sheet).getByLabelText("Nama outlet"), {
      target: { value: "Outlet Pelabuhan" },
    })
    fireEvent.change(within(sheet).getByLabelText("Alamat (opsional)"), {
      target: { value: "Jl. Pelabuhan 1" },
    })
    fireEvent.change(within(sheet).getByLabelText("Titik lokasi"), {
      target: { value: "-6.95, 110.42" },
    })
    fireEvent.click(within(sheet).getByText("Aturan absen"))
    fireEvent.change(within(sheet).getByLabelText("Radius absen"), {
      target: { value: "custom" },
    })
    fireEvent.change(within(sheet).getByLabelText("Radius absen (m)"), {
      target: { value: "60" },
    })
    fireEvent.click(
      within(sheet).getByRole("button", { name: "Tambah outlet" })
    )

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toEqual({
      path: "/management/outlets",
      body: {
        name: "Outlet Pelabuhan",
        address: "Jl. Pelabuhan 1",
        latitude: -6.95,
        longitude: 110.42,
        radius_meters: 60,
      },
    })
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Outlet Pelabuhan ditambahkan"
      )
    )
  })

  it("shows a create 422 inside the sheet", async () => {
    apiRequest.mockImplementation(
      routeApi({
        write: () =>
          Promise.reject(
            new ApiError(
              "Organisasi memiliki lebih dari satu Business Unit. Pilih Business Unit terlebih dahulu.",
              422,
              "VALIDATION",
              {
                business_unit_id: [
                  "Organisasi memiliki lebih dari satu Business Unit.",
                ],
              }
            )
          ),
      })
    )
    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getAllByRole("button", { name: "Tambah outlet" })[0])
    const sheet = await screen.findByRole("dialog")
    fireEvent.change(within(sheet).getByLabelText("Nama outlet"), {
      target: { value: "Outlet Baru" },
    })
    fireEvent.change(within(sheet).getByLabelText("Titik lokasi"), {
      target: { value: "-6.95, 110.42" },
    })
    fireEvent.click(
      within(sheet).getByRole("button", { name: "Tambah outlet" })
    )
    await waitFor(() =>
      expect(within(sheet).getByRole("alert").textContent).toContain(
        "Business Unit"
      )
    )
  })

  it("gives a Supervisor a read-only page with no edit controls", async () => {
    open(["supervisor"])
    await ready()
    expect(screen.getByText(/Tampilan Supervisor, hanya baca/)).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Tambah outlet" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))
    expect(screen.queryByRole("button", { name: /^Ubah/ })).toBeNull()
    expect(screen.queryByRole("button", { name: /Kembalikan/ })).toBeNull()
    const location = screen.getByRole("region", { name: /^Lokasi/ })
    expect(within(location).getByText(/Radius 75 m/)).toBeTruthy()
    expect(within(location).getByText("Khusus")).toBeTruthy()
    const hours = screen.getByRole("region", { name: /^Jam absen/ })
    expect(within(hours).getByText("Toleransi 5 menit")).toBeTruthy()
  })

  it("never reads the Owner-only organization policy for a Supervisor", async () => {
    const paths: string[] = []
    apiRequest.mockImplementation(
      (path: string, init?: { method?: string }) => {
        paths.push(path)
        if ((init?.method ?? "GET") !== "GET") return Promise.resolve({})
        if (path === "/auth/me") return Promise.resolve(SESSION(["supervisor"]))
        if (path === "/management/organization")
          return Promise.resolve(ORGANIZATION)
        if (path === "/management/access")
          return Promise.resolve({ members: [] })
        if (path === "/management/scheduling/policies")
          return Promise.reject(
            new ApiError("Pilih outlet yang termasuk cakupan akses Anda.", 403)
          )
        if (path.includes("outlet_id=7"))
          return Promise.resolve(
            outletPolicy({
              personal_location_validation: {
                radius_meters: 75,
                max_accuracy_meters: 35,
              },
            })
          )
        return Promise.resolve(outletPolicy(null))
      }
    )
    render(<OutletPage />)
    await ready()
    expect(paths).not.toContain("/management/scheduling/policies")
    expect(
      screen.queryByText("Anda tidak punya akses ke bagian ini.")
    ).toBeNull()
    const orgRow = screen.getByRole("button", { name: /Semua outlet/ })
    expect(orgRow.textContent).toContain("Radius 100 m")
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))
    const location = screen.getByRole("region", { name: /^Lokasi/ })
    expect(within(location).getByText(/Radius 75 m/)).toBeTruthy()
  })

  it("shows a scheduled change read-only without a cancel action", async () => {
    const withScheduled = orgPolicy([
      {
        id: 7,
        effective_from: TOMORROW,
        configuration: CONFIGURATION,
        reason: "Terjadwal",
        actor_user_id: 11,
      },
    ])
    apiRequest.mockImplementation(
      routeApi({ orgPolicyOverride: withScheduled })
    )
    render(<OutletPage />)
    await ready()
    expect(screen.getByTestId("scheduled-badge")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /Riwayat/ }))
    const scheduled = document.querySelector("[data-change-status=scheduled]")
    expect(scheduled?.textContent).toContain("Terjadwal")
    expect(scheduled?.textContent).toContain("Tidak dapat dibatalkan")
    expect(
      screen.queryByRole("button", { name: "Batalkan" })
    ).toBeNull()
  })

  it("updates following outlets after saving Semua outlet", async () => {
    let currentOrgTolerance = 5
    apiRequest.mockImplementation(
      (path: string, init?: { method?: string; body?: unknown }) => {
        const method = init?.method ?? "GET"
        if (path === "/auth/me") return Promise.resolve(SESSION(["owner"]))
        if (path === "/management/organization")
          return Promise.resolve(ORGANIZATION)
        if (path === "/management/access") return Promise.resolve(MEMBERS)
        if (path === "/management/scheduling/policies" && method === "GET") {
          const base = orgPolicy()
          base.effective.configuration.late_tolerance_minutes =
            currentOrgTolerance
          base.effective.tenant_default.late_tolerance_minutes =
            currentOrgTolerance
          return Promise.resolve(base)
        }
        if (path.startsWith("/management/scheduling/policies?outlet_id=")) {
          const id = Number(path.split("outlet_id=")[1])
          const res = outletPolicy(
            id === 7
              ? { personal_location_validation: { radius_meters: 75 } }
              : null
          )
          ;(res.effective.configuration as { late_tolerance_minutes: number }).late_tolerance_minutes =
            currentOrgTolerance
          ;(res.effective.tenant_default as { late_tolerance_minutes: number }).late_tolerance_minutes =
            currentOrgTolerance
          return Promise.resolve(res)
        }
        if (path.includes("deletion-preview")) {
          return Promise.resolve({
            mode: "archive",
            history: {},
            active_employees: [],
            active_sessions: 0,
            can_proceed: true,
            blocked_reason: null,
            is_last_active_outlet: false,
            outlet: { id: 8, name: "Outlet Selatan" },
          })
        }
        if (
          path === "/management/scheduling/policies/tenant" &&
          method === "POST"
        ) {
          const body = init?.body as {
            configuration: { late_tolerance_minutes: number }
          }
          currentOrgTolerance = body.configuration.late_tolerance_minutes
          return Promise.resolve({ version: { id: 9 } })
        }
        return Promise.resolve({})
      }
    )

    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getByRole("button", { name: "Ubah Jam absen" }))
    fireEvent.change(screen.getByLabelText("Toleransi terlambat (menit)"), {
      target: { value: "15" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }))

    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Aturan semua outlet tersimpan."
      )
    )
    fireEvent.click(screen.getByRole("button", { name: /Outlet Selatan/ }))
    const hours = screen.getByRole("region", { name: /^Jam absen/ })
    expect(within(hours).getByText("Toleransi 15 menit")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Ubah Jam absen" }))
    expect(screen.getByText("Ikut semua outlet (15 menit)")).toBeTruthy()
  })

  it("never renders configuration JSON, preview wording, kebijakan, or presensi and places archive after history", async () => {
    const base = routeApi()
    apiRequest.mockImplementation((path, init) => {
      if (path.endsWith("/deletion-preview")) {
        return Promise.resolve({
          mode: "archive",
          history: {},
          active_employees: [],
          active_sessions: 0,
          can_proceed: true,
          blocked_reason: null,
          is_last_active_outlet: false,
          outlet: { id: 7, name: "Outlet Utara" },
        })
      }
      return base(path, init)
    })
    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))
    const detail = screen.getByRole("region", { name: "Rincian outlet" })
    const list = screen.getByRole("region", { name: "Daftar outlet" })
    expect(screen.getByTestId("section-override-advanced").textContent).toBe(
      "Khusus"
    )
    expect(screen.queryByText(/Titik dan radius/)).toBeNull()
    fireEvent.click(
      within(detail).getByRole("button", { name: /^Pengaturan lanjutan/ })
    )
    fireEvent.click(within(detail).getByRole("button", { name: /^Riwayat/ }))
    const outletText = `${list.textContent ?? ""} ${detail.textContent ?? ""}`
    expect(outletText).not.toContain("Pratinjau")
    expect(outletText).not.toContain("personal_location_validation")
    expect(outletText).not.toContain('"radius_meters"')
    expect(outletText.toLowerCase()).not.toContain("kebijakan")
    expect(outletText.toLowerCase()).not.toContain("presensi")

    // Archive sits inside the scrollable section stack after Riwayat, not pinned outside.
    const history = within(detail).getByRole("region", { name: /^Riwayat/ })
    const archiveBtn = await within(detail).findByRole("button", {
      name: "Arsipkan outlet",
    })
    expect(
      Boolean(
        history.compareDocumentPosition(archiveBtn) &
          Node.DOCUMENT_POSITION_FOLLOWING
      )
    ).toBe(true)
    const scrollContainer = history.closest(".overflow-y-auto")
    expect(scrollContainer).not.toBeNull()
    expect(scrollContainer?.contains(archiveBtn)).toBe(true)

    fireEvent.click(screen.getByRole("button", { name: "Ubah Lokasi" }))
    expect(
      screen.getByText(
        "Klik peta atau isi koordinat untuk menentukan titik outlet."
      )
    ).toBeTruthy()
  })
})
