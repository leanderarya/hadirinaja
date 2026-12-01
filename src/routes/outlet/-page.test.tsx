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
    kiosk_enabled: false,
    personal_photo_required: personalPhotoRequired,
  },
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
    latitude: -6.9,
    longitude: 110.4,
  },
  retroactive_request_limit_days: 7,
  operational_review: {
    schedule_change_reason_required: true,
    minimum_notice_hours: 24,
  },
  require_personal_photo: true,
}

function orgPolicy() {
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
      ],
      outlet_versions: [],
    },
  }
}

function outletPolicy(radius: number | null) {
  return {
    effective_date: TODAY,
    effective: {
      effective_from: "2026-11-02",
      configuration: CONFIGURATION,
      tenant_default: CONFIGURATION,
      outlet_overrides:
        radius === null
          ? {}
          : { personal_location_validation: { radius_meters: radius } },
      tenant_version_id: 5,
      outlet_version_id: radius === null ? null : 9,
    },
    history: {
      tenant_versions: [],
      outlet_versions:
        radius === null
          ? []
          : [
              {
                id: 9,
                effective_from: "2026-11-02",
                overrides: {
                  personal_location_validation: { radius_meters: radius },
                },
                reason: "Dalam mal",
                actor_user_id: 11,
              },
            ],
    },
  }
}

const MEMBERS = {
  members: [
    { id: 3, name: "Sari Pemilik", roles: ["owner"], status: "active" },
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
      return Promise.resolve(orgPolicy())
    }
    const outlet = /^\/management\/scheduling\/policies\?outlet_id=(\d+)$/.exec(
      path
    )
    if (outlet) {
      const id = Number(outlet[1])
      return Promise.resolve(id === 7 ? outletPolicy(75) : outletPolicy(null))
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
  // Pin the clock to TODAY (10.00 WIB) so "tomorrow" never drifts with the
  // real date. Only Date is faked; timers stay real for waitFor.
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

  it("loads the organization and lists outlets with their rules", async () => {
    open()
    await ready()
    expect((await screen.findAllByText("Kopi Contoh")).length).toBeGreaterThan(
      0
    )
    const list = screen.getByRole("list", { name: "Outlet" })
    const rows = within(list).getAllByRole("button")
    expect(rows.map((row) => row.id)).toEqual([
      "outlet-row-org",
      "outlet-row-7",
      "outlet-row-8",
    ])
    expect(rows[1].textContent).toContain("Outlet Utara")
    expect(rows[1].textContent).toContain("8 karyawan")
    expect(rows[1].textContent).toContain("Radius 75 m")
    expect(rows[2].textContent).toContain("Alamat belum diisi")
  })

  it("opens on the organization rules with an editable radius", async () => {
    open()
    await ready()
    const detail = screen.getByRole("region", { name: "Rincian outlet" })
    expect(
      within(detail).getByRole("heading", { name: "Aturan organisasi" })
    ).toBeTruthy()
    expect(screen.getByLabelText("Radius absen")).toBeTruthy()
    expect(screen.getByRole("switch", { name: "Foto saat absen" })).toBeTruthy()
    expect(screen.getByLabelText("Absen keluar otomatis")).toBeTruthy()
    expect(screen.getByLabelText("Cara absen")).toBeTruthy()
  })

  it("locks the photo switch when the system requires photo evidence", async () => {
    apiRequest.mockImplementation(routeApi({ globalPhotoRequired: true }))
    render(<OutletPage />)
    await ready()
    const photoSwitch = screen.getByRole("switch", { name: "Foto saat absen" })
    expect(photoSwitch.getAttribute("aria-checked")).toBe("true")
    expect(photoSwitch.hasAttribute("data-disabled")).toBe(true)
    expect(screen.getByText("Diwajibkan sistem")).toBeTruthy()
  })

  it("shows the outlet geodata with the effective radius", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))
    const detail = screen.getByRole("region", { name: "Rincian outlet" })
    expect(
      within(detail).getByRole("heading", { name: "Outlet Utara" })
    ).toBeTruthy()
    expect(screen.getByTestId("rule-source").textContent).toBe(
      "Aturan khusus outlet"
    )
    expect(
      (screen.getByLabelText("Radius absen") as HTMLInputElement).value
    ).toBe("75")
    expect(
      screen.getByRole("region", { name: "Peta batas lokasi Outlet Utara" })
    ).toBeTruthy()
    // No recent check-in series (B1 not merged): the sentence stays hidden.
    expect(screen.getByTestId("radius-consequence").textContent).toContain(
      "belum dapat dihitung"
    )
  })

  it("replaces the organization body when switching outlets with a dirty draft", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("switch", { name: "Foto saat absen" }))
    fireEvent.click(screen.getByRole("button", { name: /Outlet Selatan/ }))
    const detail = screen.getByRole("region", { name: "Rincian outlet" })
    // One rules section only: the org body must not linger above the outlet.
    expect(
      within(detail).getAllByRole("region", { name: "Aturan presensi" })
    ).toHaveLength(1)
    expect(within(detail).getByText("Titik lokasi belum diisi")).toBeTruthy()
  })

  it("hides the consequence sentence when there are no coordinates", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Selatan/ }))
    expect(screen.getByText("Titik lokasi belum diisi")).toBeTruthy()
    expect(
      screen.queryByRole("region", { name: "Peta batas lokasi Outlet Selatan" })
    ).toBeNull()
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

  it("schedules an organization radius change for tomorrow", async () => {
    const writes: Array<{ path: string; body: unknown }> = []
    apiRequest.mockImplementation(
      routeApi({
        write: (path, body) => {
          writes.push({ path, body })
          return Promise.resolve({ version: { id: 9 } })
        },
      })
    )
    render(<OutletPage />)
    await ready()

    const radius = screen.getByLabelText("Radius absen") as HTMLInputElement
    fireEvent.change(radius, { target: { value: "150" } })
    const bar = screen.getByRole("region", {
      name: "Perubahan belum disimpan",
    })
    expect(
      (within(bar).getByLabelText("Berlaku mulai") as HTMLSelectElement).value
    ).toBe("tomorrow")
    fireEvent.change(within(bar).getByLabelText("Alasan"), {
      target: { value: "Radius baru untuk musim hujan" },
    })
    fireEvent.click(
      within(bar).getByRole("button", { name: "Jadwalkan perubahan" })
    )

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].path).toBe("/management/scheduling/policies/tenant")
    expect(writes[0].body).toMatchObject({
      effective_from: TOMORROW,
      reason: "Radius baru untuk musim hujan",
      configuration: {
        personal_location_validation: { radius_meters: 150 },
      },
    })
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Radius organisasi jadi 150 m mulai besok"
      )
    )
  })

  it("moves an outlet point via the paste field and saves it", async () => {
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
    fireEvent.click(screen.getByRole("button", { name: "Ubah titik" }))
    expect(screen.getAllByRole("button", { name: /lokasi saya/ })).toHaveLength(
      1
    )

    fireEvent.change(
      screen.getByLabelText("Tempel koordinat dari Google Maps"),
      { target: { value: "-6.95, 110.45" } }
    )
    const bar = screen.getByRole("region", {
      name: "Perubahan belum disimpan",
    })
    fireEvent.change(within(bar).getByLabelText("Alasan"), {
      target: { value: "Pintu bergeser ke sisi timur" },
    })
    fireEvent.click(
      within(bar).getByRole("button", { name: "Jadwalkan perubahan" })
    )

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].path).toBe("/management/scheduling/outlets/7/policy")
    expect(writes[0].body).toMatchObject({
      effective_from: TOMORROW,
      reason: "Pintu bergeser ke sisi timur",
      overrides: {
        personal_location_validation: {
          radius_meters: 75,
          latitude: -6.95,
          longitude: 110.45,
        },
      },
    })
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Titik Outlet Utara dipindah mulai besok"
      )
    )
    // One locate action only, and the editor closes once the change is saved.
    await waitFor(() =>
      expect(
        screen.queryByLabelText("Tempel koordinat dari Google Maps")
      ).toBeNull()
    )
    expect(screen.queryByText(/Titik bergeser/)).toBeNull()
    expect(
      screen.queryByRole("button", { name: "Perbarui lokasi saya" })
    ).toBeNull()
  })

  it("cancels a point edit without saving", async () => {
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
    fireEvent.click(screen.getByRole("button", { name: "Ubah titik" }))
    fireEvent.change(
      screen.getByLabelText("Tempel koordinat dari Google Maps"),
      { target: { value: "-6.95, 110.45" } }
    )
    expect(
      screen.queryByRole("region", { name: "Perubahan belum disimpan" })
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Batal ubah titik" }))
    expect(
      screen.queryByRole("region", { name: "Perubahan belum disimpan" })
    ).toBeNull()
    expect(writes).toHaveLength(0)
  })

  it("rejects a pasted coordinate with the wrong format", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))
    fireEvent.click(screen.getByRole("button", { name: "Ubah titik" }))
    fireEvent.change(
      screen.getByLabelText("Tempel koordinat dari Google Maps"),
      { target: { value: "bukan koordinat" } }
    )
    expect(
      screen.getByText("Tempel koordinat dengan format -6.9667, 110.4167.")
    ).toBeTruthy()
    expect(
      screen.queryByRole("region", { name: "Perubahan belum disimpan" })
    ).toBeNull()
  })

  it("requires a reason before scheduling", async () => {
    open()
    await ready()
    fireEvent.change(screen.getByLabelText("Radius absen"), {
      target: { value: "150" },
    })
    const bar = screen.getByRole("region", {
      name: "Perubahan belum disimpan",
    })
    fireEvent.click(
      within(bar).getByRole("button", { name: "Jadwalkan perubahan" })
    )
    expect(within(bar).getByRole("alert").textContent).toBe(
      "Isi alasan perubahan."
    )
  })

  it("sends the outlet override body for an outlet-specific radius", async () => {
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
    fireEvent.change(screen.getByLabelText("Radius absen"), {
      target: { value: "50" },
    })
    const bar = screen.getByRole("region", {
      name: "Perubahan belum disimpan",
    })
    fireEvent.change(within(bar).getByLabelText("Alasan"), {
      target: { value: "Pintu belakang lebih dekat" },
    })
    fireEvent.click(
      within(bar).getByRole("button", { name: "Jadwalkan perubahan" })
    )

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].path).toBe("/management/scheduling/outlets/7/policy")
    expect(writes[0].body).toMatchObject({
      effective_from: TOMORROW,
      reason: "Pintu belakang lebih dekat",
      overrides: {
        personal_location_validation: { radius_meters: 50 },
      },
    })
  })

  it("replaces a version already scheduled on the same date", async () => {
    const writes: Array<{ path: string; body: unknown }> = []
    const withScheduled = orgPolicy()
    apiRequest.mockImplementation(
      (path: string, init?: { method?: string; body?: unknown }) => {
        const method = init?.method ?? "GET"
        if (method !== "GET") {
          writes.push({ path, body: init?.body })
          return Promise.resolve({ version: { id: 9 } })
        }
        if (path === "/auth/me") return Promise.resolve(SESSION(["owner"]))
        if (path === "/management/organization")
          return Promise.resolve(ORGANIZATION)
        if (path === "/management/access") return Promise.resolve(MEMBERS)
        if (path === "/management/scheduling/policies")
          return Promise.resolve({
            ...withScheduled,
            history: {
              ...withScheduled.history,
              tenant_versions: [
                ...withScheduled.history.tenant_versions,
                {
                  id: 6,
                  effective_from: TOMORROW,
                  configuration: CONFIGURATION,
                  reason: "Terjadwal",
                  actor_user_id: 11,
                },
              ],
            },
          })
        return Promise.resolve(outletPolicy(null))
      }
    )
    render(<OutletPage />)
    await ready()

    fireEvent.change(screen.getByLabelText("Radius absen"), {
      target: { value: "150" },
    })
    const bar = screen.getByRole("region", {
      name: "Perubahan belum disimpan",
    })
    fireEvent.change(within(bar).getByLabelText("Alasan"), {
      target: { value: "Ganti rencana" },
    })
    fireEvent.click(
      within(bar).getByRole("button", { name: "Jadwalkan perubahan" })
    )
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].body).toMatchObject({ revise_existing: true })
  })

  it("shows the API's 422 message next to the schedule bar", async () => {
    apiRequest.mockImplementation(
      routeApi({
        write: () =>
          Promise.reject(
            new ApiError(
              "Versi kebijakan sudah ada pada tanggal tersebut.",
              422,
              "VALIDATION",
              {
                effective_from: [
                  "Versi kebijakan sudah ada pada tanggal tersebut.",
                ],
              }
            )
          ),
      })
    )
    render(<OutletPage />)
    await ready()
    fireEvent.change(screen.getByLabelText("Radius absen"), {
      target: { value: "150" },
    })
    const bar = screen.getByRole("region", {
      name: "Perubahan belum disimpan",
    })
    fireEvent.change(within(bar).getByLabelText("Alasan"), {
      target: { value: "Uji konflik" },
    })
    fireEvent.click(
      within(bar).getByRole("button", { name: "Jadwalkan perubahan" })
    )
    await waitFor(() =>
      expect(within(bar).getByRole("alert").textContent).toContain(
        "Versi kebijakan sudah ada pada tanggal tersebut."
      )
    )
  })

  it("saves the optional outlet address and refetches", async () => {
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
    const address = screen.getByLabelText(
      "Alamat (opsional)"
    ) as HTMLTextAreaElement
    fireEvent.change(address, { target: { value: "Jl. Baru No. 8" } })
    fireEvent.click(screen.getByRole("button", { name: "Simpan alamat" }))

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toEqual({
      path: "/management/outlets/7",
      body: { name: "Outlet Utara", address: "Jl. Baru No. 8" },
    })
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Alamat Outlet Utara diperbarui"
      )
    )
  })

  it("reports an address 422 inline", async () => {
    apiRequest.mockImplementation(
      routeApi({
        write: () =>
          Promise.reject(
            new ApiError("Alamat maksimal 500 karakter.", 422, "VALIDATION", {
              address: ["Alamat maksimal 500 karakter."],
            })
          ),
      })
    )
    render(<OutletPage />)
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))
    fireEvent.change(screen.getByLabelText("Alamat (opsional)"), {
      target: { value: "Jl. Baru" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Simpan alamat" }))
    expect(
      await screen.findByText("Alamat maksimal 500 karakter.")
    ).toBeTruthy()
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
    fireEvent.click(within(sheet).getByText("Aturan presensi"))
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

    fireEvent.click(screen.getAllByRole("button", { name: "Tambah outlet" })[0])
    const reopenedSheet = await screen.findByRole("dialog")
    expect(
      (within(reopenedSheet).getByLabelText("Nama outlet") as HTMLInputElement)
        .value
    ).toBe("")
    expect(
      (
        within(reopenedSheet).getByLabelText(
          "Alamat (opsional)"
        ) as HTMLTextAreaElement
      ).value
    ).toBe("")
    expect(
      (within(reopenedSheet).getByLabelText("Titik lokasi") as HTMLInputElement)
        .value
    ).toBe("")
    fireEvent.click(within(reopenedSheet).getByText("Aturan presensi"))
    expect(
      (
        within(reopenedSheet).getByLabelText(
          "Radius absen"
        ) as HTMLSelectElement
      ).value
    ).toBe("organization")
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
    expect(screen.queryByLabelText("Radius absen")).toBeNull()
    expect(screen.queryByRole("slider")).toBeNull()
    expect(screen.queryByText("Atur khusus")).toBeNull()
    expect(screen.queryByRole("button", { name: "Ubah titik" })).toBeNull()
    expect(screen.queryByLabelText("Alamat (opsional)")).toBeNull()
    expect(screen.queryByText(/\/500 karakter/)).toBeNull()
    expect(screen.getByTestId("value-radiusMeters").textContent).toBe("75 m")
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
          return Promise.resolve(outletPolicy(75))
        return Promise.resolve(outletPolicy(null))
      }
    )
    render(<OutletPage />)
    await ready()
    // The organization-scoped read would be a 403 and blank the page.
    expect(paths).not.toContain("/management/scheduling/policies")
    expect(
      screen.queryByText("Anda tidak punya akses ke bagian ini.")
    ).toBeNull()
    // Organization rules still come from the outlet read's tenant default.
    const orgRow = screen.getByRole("button", { name: /Aturan organisasi/ })
    expect(orgRow.textContent).toContain("Radius 100 m")
    expect(orgRow.textContent).toContain("Foto wajib")
    fireEvent.click(screen.getByRole("button", { name: /Outlet Utara/ }))
    expect(screen.getByTestId("value-radiusMeters").textContent).toBe("75 m")
  })

  it("shows a scheduled change read-only without a cancel action", async () => {
    const withScheduled = orgPolicy()
    apiRequest.mockImplementation(
      (path: string, init?: { method?: string }) => {
        if ((init?.method ?? "GET") !== "GET") return Promise.resolve({})
        if (path === "/auth/me") return Promise.resolve(SESSION(["owner"]))
        if (path === "/management/organization")
          return Promise.resolve(ORGANIZATION)
        if (path === "/management/access") return Promise.resolve(MEMBERS)
        if (path === "/management/scheduling/policies")
          return Promise.resolve({
            ...withScheduled,
            history: {
              ...withScheduled.history,
              tenant_versions: [
                ...withScheduled.history.tenant_versions,
                {
                  id: 7,
                  effective_from: TOMORROW,
                  configuration: CONFIGURATION,
                  reason: "Terjadwal",
                  actor_user_id: 11,
                },
              ],
            },
          })
        return Promise.resolve(outletPolicy(null))
      }
    )
    render(<OutletPage />)
    await ready()
    expect(screen.getByTestId("scheduled-badge")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /Riwayat perubahan/ }))
    const scheduled = document.querySelector("[data-change-status=scheduled]")
    expect(scheduled?.textContent).toContain("Terjadwal")
    expect(scheduled?.textContent).toContain("Tidak dapat dibatalkan")
    expect(
      screen.queryByRole("button", { name: "Batalkan perubahan" })
    ).toBeNull()
  })

  it("never renders configuration JSON or preview wording", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Riwayat perubahan/ }))
    const body = document.body.textContent ?? ""
    expect(body).not.toContain("Pratinjau")
    expect(body).not.toContain("personal_location_validation")
    expect(body).not.toContain('"radius_meters"')
    expect(body).not.toContain("Pemilik Contoh")
  })
})
