// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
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

import { PerluDitindakPage } from "./-page"

function session(roles: Array<"owner" | "supervisor" | "employee">) {
  return {
    user: { id: 1, name: "Sari Pemilik", email: "sari@example.test" },
    features: { kiosk_enabled: false },
    memberships: [],
    active_membership: {
      id: 3,
      tenant: { id: 2, name: "Kopi Contoh" },
      roles,
    },
  }
}

function approvalRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 204,
    type: "attendance_correction",
    status: "pending",
    reversed: false,
    employee: { id: 7, name: "Karyawan Contoh 07" },
    outlet: { id: 3, name: "Outlet Utara" },
    requester_user_id: 11,
    work_date: "2026-11-24",
    starts_on: null,
    ends_on: null,
    reason: "Lupa absen keluar.",
    details: {},
    case_type: null,
    source: "supervisor_correction",
    finalized: false,
    finalization: null,
    classification: "routine",
    correction: {
      original_values: {
        check_in_at: "2026-11-24T01:12:00Z",
        check_out_at: null,
      },
      proposed_values: {
        check_in_at: "2026-11-24T01:12:00Z",
        check_out_at: "2026-11-24T10:06:00Z",
      },
    },
    can_decide: true,
    eligibility_reason: null,
    decision_history: [],
    ...overrides,
  }
}

const ORGANIZATION = {
  tenant: { id: 2, name: "Kopi Contoh" },
  roles: ["owner"],
  outlets: [{ id: 3, name: "Outlet Utara" }],
}

const effectiveDay = (overrides: Record<string, unknown> = {}) => ({
  work_date: "2026-11-24",
  outcome: "present",
  approved_leave: null,
  is_finalized: false,
  finalization_review_basis: "b".repeat(64),
  finalization: null,
  review: { status: "clear", indicators: [] },
  unresolved_conflicts: [],
  sessions: [
    {
      id: 12,
      recording_status: "closed",
      original: {
        check_in_at: "2026-11-24T01:12:00Z",
        check_out_at: "2026-11-24T10:06:00Z",
      },
      effective: {
        check_in_at: "2026-11-24T01:12:00Z",
        check_out_at: "2026-11-24T10:06:00Z",
        duration_seconds: 32_040,
        outlet_id: 3,
      },
      evidence: [
        {
          event_id: 501,
          type: "check_in",
          available: true,
          expires_at: "2026-12-24T00:00:00Z",
        },
      ],
    },
  ],
  ...overrides,
})

function mockQueue(options: {
  requests?: unknown[]
  roles?: Array<"owner" | "supervisor" | "employee">
  queueError?: unknown
  onQueue?: () => unknown
}) {
  apiRequest.mockImplementation(
    async (path: string, init?: { method?: string }) => {
      const method = init?.method ?? "GET"
      if (path === "/auth/me") return session(options.roles ?? ["owner"])
      if (path === "/management/organization") return ORGANIZATION
      if (path === "/management/approvals" && method === "GET") {
        if (options.onQueue) return options.onQueue()
        if (options.queueError) throw options.queueError
        return {
          pending_count: options.requests?.length ?? 0,
          requests: options.requests ?? [approvalRow()],
        }
      }
      if (path.startsWith("/management/attendance/effective?"))
        return { attendance: [effectiveDay()] }
      if (path.startsWith("/correction-evidence/"))
        return { files: [], supplement: null }
      if (path === "/management/approvals/204/decision")
        return { request: approvalRow({ status: "approved" }) }
      if (path === "/management/attendance/finalizations")
        return { finalization: { id: 1, revision: 1 } }
      if (path === "/management/approvals/204/reversal")
        return { request: approvalRow({ reversed: true }) }
      if (path === "/management/attendance/reviews/discover")
        return { created: 2, existing: 0 }
      throw new Error(`Unexpected API call: ${method} ${path}`)
    }
  )
}

beforeEach(() => {
  apiRequest.mockReset()
  window.history.replaceState({}, "", "/perlu-ditindak")
})
afterEach(cleanup)

/** Waits only for the shell, so each test can assert its own body state. */
async function renderShell() {
  render(<PerluDitindakPage />)
  await screen.findByRole("heading", { name: "Perlu ditindak" })
}

async function renderPage() {
  await renderShell()
  await screen.findByRole("tab", { name: /Perlu keputusan/ })
}

function decisionCalls() {
  return apiRequest.mock.calls.filter(([path]) =>
    String(path).endsWith("/decision")
  )
}

describe("Perlu ditindak production page", () => {
  it("shows the neutral skeleton before the queue resolves", async () => {
    mockQueue({})
    // Only the queue stays pending; the session and outlets resolve.
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return session(["owner"])
      if (path === "/management/organization") return ORGANIZATION
      if (path === "/management/approvals") return new Promise(() => undefined)
      throw new Error(`Unexpected API call: ${path}`)
    })
    await renderShell()
    expect(
      await screen.findByRole("region", { name: "Antrean sedang dimuat" })
    ).toBeTruthy()
  })

  it("loads the queue, groups by source, and shows the pending count", async () => {
    mockQueue({
      requests: [
        approvalRow({ id: 204, source: "supervisor_correction" }),
        approvalRow({
          id: 205,
          source: "owner_correction",
          type: "attendance_review",
          case_type: "missing_checkout",
          details: { indicators: ["missing_checkout"] },
        }),
      ],
    })
    await renderPage()
    expect(screen.getByRole("tab", { name: /Perlu keputusan 2/ })).toBeTruthy()
    const queue = screen.getByRole("region", {
      name: "Antrean Perlu ditindak",
    })
    expect(within(queue).getByText("Koreksi oleh Owner")).toBeTruthy()
    expect(within(queue).getByText("Koreksi Supervisor")).toBeTruthy()
  })

  it("renders an empty queue without inventing rows", async () => {
    mockQueue({ requests: [] })
    await renderPage()
    expect(screen.getByRole("tab", { name: /Perlu keputusan 0/ })).toBeTruthy()
    expect(screen.getByText("Semua beres")).toBeTruthy()
    expect(
      screen.getByText("Pilih kasus untuk melihat rinciannya")
    ).toBeTruthy()
  })

  it("shows the 403 inline state instead of the shell error", async () => {
    mockQueue({ queueError: new ApiError("Forbidden", 403) })
    await renderShell()
    expect(
      await screen.findByText("Anda tidak punya akses ke bagian ini.")
    ).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull()
  })

  it("shows a retryable error for any other failure", async () => {
    let fail = true
    mockQueue({
      onQueue: () => {
        if (fail) throw new ApiError("Jaringan putus", 500)
        return { pending_count: 1, requests: [approvalRow()] }
      },
    })
    await renderShell()
    expect(await screen.findByText("Antrean gagal dimuat")).toBeTruthy()
    fail = false
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }))
    await waitFor(() =>
      expect(
        screen.getByRole("tab", { name: /Perlu keputusan 1/ })
      ).toBeTruthy()
    )
  })

  it("approves with the API contract and refetches the queue", async () => {
    mockQueue({})
    await renderPage()
    fireEvent.change(screen.getByLabelText(/Alasan keputusan/), {
      target: { value: "Bukti sesuai." },
    })
    fireEvent.click(screen.getByRole("button", { name: "Setujui" }))
    await waitFor(() => expect(decisionCalls()).toHaveLength(1))
    const [, init] = decisionCalls()[0] as [
      string,
      { body: unknown; headers: Record<string, string> },
    ]
    expect(init.body).toEqual({ decision: "approved", reason: "Bukti sesuai." })
    expect(init.headers["Idempotency-Key"]).toBeTruthy()
    await screen.findByText(/Kasus disetujui/)
    expect(
      apiRequest.mock.calls.filter(
        ([path, options]) =>
          path === "/management/approvals" && options?.method === undefined
      ).length
    ).toBeGreaterThan(1)
  })

  it("keeps the 422 message inline and does not advance the row", async () => {
    mockQueue({})
    await renderPage()
    apiRequest.mockImplementationOnce(async () => {
      throw new ApiError("Keputusan sudah diproses.", 422, undefined, {
        decision: ["Kasus ini sudah diputus peninjau lain."],
      })
    })
    fireEvent.click(screen.getByRole("button", { name: "Setujui" }))
    expect(
      await screen.findByText("Kasus ini sudah diputus peninjau lain.")
    ).toBeTruthy()
    expect(screen.getByRole("tab", { name: /Perlu keputusan 1/ })).toBeTruthy()
    // The case stays selected instead of advancing to a neighbour.
    expect(
      within(screen.getByRole("region", { name: "Rincian kasus" })).getByText(
        "Karyawan Contoh 07"
      )
    ).toBeTruthy()
  })

  it("renders a reason validation error inline on the textarea, not only at the top", async () => {
    mockQueue({})
    await renderPage()
    apiRequest.mockImplementationOnce(async () => {
      throw new ApiError("Unprocessable", 422, undefined, {
        reason: [
          "Alasan keputusan wajib diisi untuk penolakan, koreksi, dan review.",
        ],
      })
    })

    fireEvent.click(screen.getByRole("button", { name: "Setujui" }))

    const textarea = await screen.findByLabelText(/Alasan keputusan/)
    const message =
      "Alasan keputusan wajib diisi untuk penolakan, koreksi, dan review."
    // Inline under the field, with the a11y wiring pointing at it.
    await waitFor(() =>
      expect(textarea.getAttribute("aria-invalid")).toBe("true")
    )
    expect(textarea.getAttribute("aria-describedby")).toBe(
      "decision-reason-error"
    )
    const described = document.getElementById("decision-reason-error")
    expect(described?.textContent).toContain(message)
    expect(described?.getAttribute("role")).toBe("alert")
    // Focus moves to the offending field.
    await waitFor(() => expect(document.activeElement).toBe(textarea))
    // The page-top alert must not duplicate this field-scoped message.
    const alerts = screen.getAllByRole("alert")
    expect(
      alerts.filter((alert) => alert.textContent?.includes(message))
    ).toHaveLength(1)
  })

  it("still shows non-field API failures in the page-top alert", async () => {
    mockQueue({})
    await renderPage()
    apiRequest.mockImplementationOnce(async () => {
      throw new ApiError("Server bermasalah", 500)
    })
    fireEvent.click(screen.getByRole("button", { name: "Setujui" }))
    expect(await screen.findByText("Server bermasalah")).toBeTruthy()
    expect(
      screen.getByLabelText(/Alasan keputusan/).getAttribute("aria-invalid")
    ).not.toBe("true")
  })

  it("finalizes with the required outcome and the server review basis", async () => {
    mockQueue({
      requests: [approvalRow({ status: "approved" })],
    })
    window.history.replaceState({}, "", "/perlu-ditindak?stage=finalization")
    render(<PerluDitindakPage />)
    await screen.findByRole("tab", { name: /Menunggu penetapan 1/ })
    fireEvent.change(screen.getByLabelText("Hasil"), {
      target: { value: "exceptional_attendance" },
    })
    fireEvent.change(screen.getByLabelText("Alasan penetapan hasil"), {
      target: { value: "Kerja di luar jadwal disetujui." },
    })
    fireEvent.click(screen.getByRole("button", { name: "Tetapkan hasil" }))
    await waitFor(() =>
      expect(
        apiRequest.mock.calls.filter(
          ([path]) => path === "/management/attendance/finalizations"
        )
      ).toHaveLength(1)
    )
    const [, init] = apiRequest.mock.calls.find(
      ([path]) => path === "/management/attendance/finalizations"
    ) as [string, { body: Record<string, unknown> }]
    expect(init.body).toMatchObject({
      employee_id: 7,
      work_date: "2026-11-24",
      outcome: "exceptional_attendance",
      reason: "Kerja di luar jadwal disetujui.",
      reviewed_basis: "b".repeat(64),
    })
    await screen.findByText(/Hasil ditetapkan: Kehadiran khusus/)
  })

  it("shows a 422 from the finalization next to the form", async () => {
    // Fail on the endpoint itself rather than on call order: the page also
    // refetches in the background.
    apiRequest.mockImplementation(
      async (path: string, init?: { method?: string }) => {
        if (path === "/auth/me") return session(["owner"])
        if (path === "/management/organization") return ORGANIZATION
        if (
          path === "/management/approvals" &&
          (init?.method ?? "GET") === "GET"
        )
          return {
            pending_count: 1,
            requests: [approvalRow({ status: "approved" })],
          }
        if (path.startsWith("/management/attendance/effective?"))
          return { attendance: [effectiveDay()] }
        if (path.startsWith("/correction-evidence/"))
          return { files: [], supplement: null }
        if (path === "/management/attendance/finalizations")
          throw new ApiError("Unprocessable", 422, undefined, {
            reviewed_basis: [
              "Tinjau kembali perubahan kehadiran terbaru sebelum menetapkan hasil.",
            ],
          })
        throw new Error(`Unexpected API call: ${path}`)
      }
    )
    window.history.replaceState({}, "", "/perlu-ditindak?stage=finalization")
    render(<PerluDitindakPage />)
    await screen.findByRole("tab", { name: /Menunggu penetapan 1/ })
    fireEvent.change(screen.getByLabelText("Alasan penetapan hasil"), {
      target: { value: "Sudah dicek." },
    })
    fireEvent.click(screen.getByRole("button", { name: "Tetapkan hasil" }))
    expect(
      await screen.findByText(
        "Tinjau kembali perubahan kehadiran terbaru sebelum menetapkan hasil."
      )
    ).toBeTruthy()
  })

  it("reverses a decided correction by its decision id, Owner only", async () => {
    mockQueue({
      requests: [
        approvalRow({
          status: "approved",
          finalized: true,
          decision_history: [
            {
              id: 91,
              action: "approved",
              reason: "Sesuai bukti.",
              actor_user_id: 1,
              acted_at: "2026-11-25T02:00:00Z",
            },
          ],
        }),
      ],
    })
    window.history.replaceState({}, "", "/perlu-ditindak?stage=history")
    render(<PerluDitindakPage />)
    await screen.findByRole("tab", { name: /Riwayat 1/ })
    fireEvent.click(screen.getByRole("button", { name: "Batalkan keputusan" }))
    fireEvent.change(screen.getByLabelText("Alasan pembatalan"), {
      target: { value: "Karyawan salah orang." },
    })
    fireEvent.click(
      screen.getByRole("button", { name: "Konfirmasi pembatalan" })
    )
    await waitFor(() =>
      expect(
        apiRequest.mock.calls.filter(([path]) =>
          String(path).endsWith("/reversal")
        )
      ).toHaveLength(1)
    )
    const [, init] = apiRequest.mock.calls.find(([path]) =>
      String(path).endsWith("/reversal")
    ) as [string, { body: unknown }]
    expect(init.body).toEqual({
      decision_id: 91,
      reason: "Karyawan salah orang.",
    })
    await screen.findByText(/Keputusan dibatalkan/)
  })

  it("hides the reversal control from a supervisor", async () => {
    mockQueue({
      roles: ["supervisor"],
      requests: [
        approvalRow({
          status: "approved",
          finalized: true,
          decision_history: [
            {
              id: 91,
              action: "approved",
              reason: "Sesuai bukti.",
              actor_user_id: 1,
              acted_at: "2026-11-25T02:00:00Z",
            },
          ],
        }),
      ],
    })
    window.history.replaceState({}, "", "/perlu-ditindak?stage=history")
    render(<PerluDitindakPage />)
    await screen.findByRole("tab", { name: /Riwayat 1/ })
    expect(
      screen.queryByRole("button", { name: "Batalkan keputusan" })
    ).toBeNull()
  })

  it("shows the eligibility reason instead of buttons when the actor cannot decide", async () => {
    mockQueue({
      roles: ["supervisor"],
      requests: [
        approvalRow({
          can_decide: false,
          eligibility_reason: "Pengaju koreksi harus peninjau lain.",
        }),
      ],
    })
    await renderPage()
    expect(
      screen.getByText("Pengaju koreksi harus peninjau lain.")
    ).toBeTruthy()
    expect(
      screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")
    ).toBe(true)
  })

  it("discovers reviews, refetches, and reports the created count", async () => {
    mockQueue({ requests: [] })
    await renderPage()
    fireEvent.click(screen.getByRole("button", { name: "Cari tinjauan baru" }))
    await screen.findByText("2 kasus baru ditemukan")
    expect(
      apiRequest.mock.calls.filter(
        ([path, init]) =>
          path === "/management/attendance/reviews/discover" &&
          init?.method === "POST"
      )
    ).toHaveLength(1)
  })

  it("reports a failed discovery without clearing the queue", async () => {
    mockQueue({ requests: [] })
    await renderPage()
    apiRequest.mockImplementationOnce(async () => {
      throw new ApiError("Pencarian gagal.", 500)
    })
    fireEvent.click(screen.getByRole("button", { name: "Cari tinjauan baru" }))
    expect(await screen.findByText("Pencarian gagal. Coba lagi.")).toBeTruthy()
    expect(
      screen.getByRole("region", { name: "Antrean Perlu ditindak" })
    ).toBeTruthy()
  })

  it("renders session photos from the projection as real evidence links", async () => {
    mockQueue({ requests: [approvalRow({ status: "approved" })] })
    window.history.replaceState({}, "", "/perlu-ditindak?stage=finalization")
    render(<PerluDitindakPage />)
    await screen.findByRole("tab", { name: /Menunggu penetapan 1/ })
    const photo = await screen.findByRole("link", {
      name: /Buka foto absen masuk/,
    })
    expect(photo.getAttribute("href")).toContain(
      "/management/attendance/events/501/evidence"
    )
    // The projection writes back into the row it read, so the effect must not
    // re-trigger itself.
    expect(
      apiRequest.mock.calls.filter(([path]) =>
        String(path).startsWith("/management/attendance/effective?")
      )
    ).toHaveLength(1)
  })

  it("hides the photo block when the projection denies access", async () => {
    mockQueue({ requests: [approvalRow({ status: "approved" })] })
    apiRequest.mockImplementation(
      async (path: string, init?: { method?: string }) => {
        if (path === "/auth/me") return session(["owner"])
        if (path === "/management/organization") return ORGANIZATION
        if (
          path === "/management/approvals" &&
          (init?.method ?? "GET") === "GET"
        )
          return {
            pending_count: 1,
            requests: [approvalRow({ status: "approved" })],
          }
        if (path.startsWith("/management/attendance/effective?"))
          throw new ApiError("Forbidden", 403)
        if (path.startsWith("/correction-evidence/"))
          return { files: [], supplement: null }
        throw new Error(`Unexpected API call: ${path}`)
      }
    )
    window.history.replaceState({}, "", "/perlu-ditindak?stage=finalization")
    render(<PerluDitindakPage />)
    await screen.findByRole("tab", { name: /Menunggu penetapan 1/ })
    await screen.findByText("Foto absen tidak dapat dimuat untuk kasus ini.")
    expect(
      screen.queryByRole("link", { name: /Buka foto absen/ })
    ).toBeNull()
  })

  it("derives the 30-day employee history from the loaded queue", async () => {
    mockQueue({
      requests: [
        approvalRow({ id: 204, work_date: "2026-11-24" }),
        approvalRow({
          id: 300,
          status: "rejected",
          work_date: "2026-11-10",
          type: "attendance_review",
          case_type: "missing_checkout",
          details: { indicators: ["missing_checkout"] },
        }),
      ],
    })
    await renderPage()
    // "Riwayat karyawan" is collapsed by default; open it.
    fireEvent.click(screen.getByRole("button", { name: /Riwayat karyawan/ }))
    const history = await screen.findByText(/Sel 10 Nov · Lupa absen keluar/)
    expect(history).toBeTruthy()
    expect(
      within(history.closest("li") as HTMLElement).getByText("Ditolak")
    ).toBeTruthy()
  })

  it("does not expose DEV controls or preview wording", async () => {
    mockQueue({})
    await renderPage()
    expect(screen.queryByLabelText("Keadaan pratinjau")).toBeNull()
    expect(
      screen.queryByRole("button", { name: "Pratinjau DEV, atur keadaan" })
    ).toBeNull()
    expect(screen.queryByText(/Pratinjau/)).toBeNull()
    expect(screen.queryByText(/fixture/)).toBeNull()
  })

  it("keeps keyboard queue navigation in sync with the detail pane", async () => {
    mockQueue({
      requests: [
        approvalRow({ id: 204 }),
        approvalRow({
          id: 205,
          employee: { id: 8, name: "Karyawan Contoh 08" },
        }),
      ],
    })
    await renderPage()
    const queue = screen.getByRole("region", {
      name: "Antrean Perlu ditindak",
    })
    const rows = within(queue).getAllByRole("button", {
      name: /^Karyawan Contoh/,
    })
    expect(rows[0].getAttribute("aria-current")).toBe("true")
    act(() => {
      fireEvent.keyDown(window, { key: "j" })
    })
    expect(
      screen.getByRole("button", { current: true }).getAttribute("aria-label")
    ).toContain("Karyawan Contoh 08")
  })
})
