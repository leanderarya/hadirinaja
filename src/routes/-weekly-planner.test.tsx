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
import type {
  PlannerSettings,
  PlannerWeek,
  StaffingReport,
} from "@/lib/weekly-planner"

const { apiRequest, ApiFailure } = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  ApiFailure: class extends Error {
    constructor(
      message: string,
      public status: number,
      public errors?: Record<string, string[]>
    ) {
      super(message)
    }
  },
}))
vi.mock("@/lib/api", () => ({ apiRequest, ApiError: ApiFailure }))
vi.mock("@/lib/use-configuration-draft", () => ({
  useConfigurationDraft: () => ({
    mark: vi.fn(),
    clear: vi.fn(),
    attempt: (action: () => void) => action(),
    dialog: null,
  }),
}))

import { WeeklyPlanner } from "./-weekly-planner"

const report: StaffingReport = {
  enabled: true,
  days: [],
  deficits: [
    {
      work_date: "2026-11-09",
      role: "morning",
      required: 1,
      assigned: 0,
      missing: 1,
    },
  ],
  conflicts: [],
  checksum: "a".repeat(64),
}
const templates = [
  {
    id: 1,
    name: "Pagi QA",
    versions: [
      {
        id: 1,
        revision: 1,
        start_time: "08:00:00",
        end_time: "16:00:00",
        effective_from: "2026-11-02",
        crosses_midnight: false,
      },
    ],
  },
  {
    id: 2,
    name: "Weekend QA",
    versions: [
      {
        id: 2,
        revision: 1,
        start_time: "16:00:00",
        end_time: "23:00:00",
        effective_from: "2026-11-09",
        crosses_midnight: false,
      },
      {
        id: 3,
        revision: 2,
        start_time: "16:00:00",
        end_time: "23:00:00",
        effective_from: "2026-11-15",
        crosses_midnight: false,
      },
      {
        id: 4,
        revision: 3,
        start_time: "16:00:00",
        end_time: "22:00:00",
        effective_from: "2026-11-09",
        crosses_midnight: false,
      },
      {
        id: 5,
        revision: 4,
        start_time: "16:00:00",
        end_time: "23:00:00",
        effective_from: "2026-11-09",
        crosses_midnight: true,
      },
    ],
  },
  {
    id: 3,
    name: "Middle QA",
    versions: [
      {
        id: 6,
        revision: 1,
        start_time: "11:00:00",
        end_time: "19:00:00",
        effective_from: "2026-11-02",
        crosses_midnight: false,
      },
    ],
  },
  {
    id: 4,
    name: "Middle legacy QA",
    versions: [
      {
        id: 7,
        revision: 1,
        start_time: "11:00:00",
        end_time: "18:00:00",
        effective_from: "2026-11-02",
        crosses_midnight: false,
      },
    ],
  },
]
const fridayWeekendSettings: PlannerSettings = {
  weekend_starts_on: 5,
  weekday_shifts: {
    morning: ["08:00:00", "16:00:00"],
    middle: ["11:00:00", "18:00:00"],
    evening: ["16:00:00", "22:00:00"],
  },
  weekend_evening: ["16:00:00", "23:00:00"],
  custom: true,
}
function week(
  id = 1,
  plannerSettings?: PlannerSettings,
  weekStart = "2026-11-09"
): PlannerWeek {
  return {
    version: 1,
    week_start: weekStart,
    draft: {
      revision_id: id,
      entries: [],
      staffing: { morning: 1, middle: 6, evening: 4 },
      publication_warnings: [],
    },
    published: null,
    staffing_report: report,
    outlet: { id, name: `Outlet QA ${id}`, weekly_planner_start_on: null },
    employees: [{ id: 1, name: "Employee QA" }],
    published_weeks: [],
    ...(plannerSettings ? { planner_settings: plannerSettings } : {}),
  }
}
function reads() {
  return apiRequest.mock.calls.filter(
    ([path, options]) =>
      typeof path === "string" &&
      path.startsWith("/management/") &&
      !options?.method
  )
}
function planner(
  outletId = 1,
  isOwner = false,
  onPublished = vi.fn(),
  weekStart = "2026-11-09",
  shiftTemplates = templates
) {
  return (
    <WeeklyPlanner
      key={outletId}
      outletId={outletId}
      outletName={`Outlet QA ${outletId}`}
      weekStart={weekStart}
      templates={shiftTemplates}
      isOwner={isOwner}
      onBusyChange={vi.fn()}
      onPublished={onPublished}
    />
  )
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
afterEach(cleanup)
beforeEach(() => {
  apiRequest.mockReset()
  apiRequest.mockImplementation(
    async (path: string, options?: { method?: string }) => {
      if (path.endsWith("/shift-pattern")) return { shifts: [] }
      return options?.method === "POST"
        ? { version: 1, staffing_report: report }
        : week()
    }
  )
})

describe("Supervisor weekly planner", () => {
  it("lists outlet shift patterns for Supervisors without edit controls", async () => {
    const pattern = {
      id: 12,
      version_id: 5,
      name: "Tengah",
      start: "11:00",
      end: "18:00",
      crosses_midnight: false,
      target: 4,
      weekdays: [1, 2, 3, 4],
    }
    apiRequest.mockImplementation(async (path: string) =>
      path.endsWith("/shift-pattern") ? { shifts: [pattern] } : week()
    )
    render(planner())
    expect(await screen.findByText(/Senin–Kamis/)).toBeTruthy()
    expect(
      screen.getByText("11:00–18:00 · Senin–Kamis · Target 4 karyawan")
    ).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Tambah shift" })).toBeNull()
    expect(
      screen.queryByRole("button", { name: "Ubah shift Tengah" })
    ).toBeNull()
  })

  it("loads, validates and saves an outlet shift pattern through the management API", async () => {
    const saved = {
      id: 12,
      version_id: 5,
      name: "Tengah",
      start: "11:00",
      end: "18:00",
      crosses_midnight: false,
      target: null,
      weekdays: [1, 2, 3, 4],
    }
    apiRequest.mockImplementation(
      async (path: string, options?: { method?: string; body?: unknown }) => {
        if (!path.endsWith("/shift-pattern")) return week()
        return options?.method === "PUT" ? { shifts: [saved] } : { shifts: [] }
      }
    )
    render(planner(1, true))
    const add = await screen.findByRole("button", { name: "Tambah shift" })
    fireEvent.click(add)
    const dialog = await screen.findByRole("dialog")
    const form = dialog.querySelector("form")
    if (!form) throw new Error("Shift pattern form not found")
    fireEvent.submit(form)
    expect(within(dialog).getByText("Masukkan nama shift.")).toBeTruthy()
    expect(within(dialog).getByText("Pilih waktu mulai.")).toBeTruthy()
    expect(
      apiRequest.mock.calls.filter(([, options]) => options?.method === "PUT")
    ).toHaveLength(0)

    fireEvent.change(within(dialog).getByLabelText("Nama shift"), {
      target: { value: "Tengah" },
    })
    fireEvent.change(within(dialog).getByLabelText("Mulai"), {
      target: { value: "11:00" },
    })
    fireEvent.change(within(dialog).getByLabelText("Selesai"), {
      target: { value: "18:00" },
    })
    fireEvent.click(within(dialog).getByRole("button", { name: "Senin–Kamis" }))
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Simpan shift" })
    )
    await screen.findByRole("status")
    expect(apiRequest).toHaveBeenCalledWith(
      "/management/scheduling/outlets/1/shift-pattern",
      {
        method: "PUT",
        body: {
          reason: "Pola shift diperbarui dari halaman Jadwal",
          shifts: [
            {
              name: "Tengah",
              start_time: "11:00",
              end_time: "18:00",
              crosses_midnight: false,
              target: null,
              weekdays: [1, 2, 3, 4],
            },
          ],
        },
      }
    )
    expect(await screen.findByText("Pola shift tersimpan.")).toBeTruthy()
    expect(screen.getByText(/Senin–Kamis/)).toBeTruthy()
  })

  it("confirms removal in the same dialog and sends the remaining patterns only", async () => {
    const pattern = {
      id: 12,
      version_id: 5,
      name: "Tengah",
      start: "11:00",
      end: "18:00",
      crosses_midnight: false,
      target: null,
      weekdays: [1, 2, 3, 4],
    }
    apiRequest.mockImplementation(
      async (path: string, options?: { method?: string; body?: unknown }) => {
        if (!path.endsWith("/shift-pattern")) return week()
        return options?.method === "PUT"
          ? { shifts: [] }
          : { shifts: [pattern] }
      }
    )
    render(planner(1, true))
    fireEvent.click(
      await screen.findByRole("button", { name: "Ubah shift Tengah" })
    )
    const dialog = await screen.findByRole("dialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Hapus shift" }))
    expect(
      within(dialog).getByRole("heading", { name: "Hapus shift Tengah?" })
    ).toBeTruthy()
    expect(
      within(dialog).getByText(
        "Hari shift ini akan dihapus. Penugasan tersimpan tetap ada."
      )
    ).toBeTruthy()
    fireEvent.click(within(dialog).getByRole("button", { name: "Batal hapus" }))
    fireEvent.click(within(dialog).getByRole("button", { name: "Hapus shift" }))
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Konfirmasi hapus shift" })
    )
    await waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith(
        "/management/scheduling/outlets/1/shift-pattern",
        {
          method: "PUT",
          body: {
            reason: "Pola shift diperbarui dari halaman Jadwal",
            shifts: [],
          },
        }
      )
    )
    expect(
      screen.queryByRole("button", { name: "Ubah shift Tengah" })
    ).toBeNull()
  })

  it("shows a compact neutral staffing deficit status with its count and week", async () => {
    render(planner())
    const status = await screen.findByText(
      "Minggu 9 Nov 2026 memiliki 1 kebutuhan shift yang belum terpenuhi."
    )
    expect(status.id).toBe("planner-staffing-deficits-status")
    expect(status.getAttribute("role")).toBeNull()
    expect(status.closest('[role="alert"]')).toBeNull()
  })

  it("explains all empty rows and offers recovery before any write", async () => {
    const emptyWeekSettings: PlannerSettings = {
      ...fridayWeekendSettings,
      weekday_shifts: {
        morning: ["08:00", "16:00"],
        middle: ["11:00", "19:00"],
        evening: ["16:00", "22:00"],
      },
      weekend_evening: ["16:00", "22:00"],
    }
    const upcomingTemplates = templates.map((template) => ({
      ...template,
      versions: template.versions.map((version) => ({
        ...version,
        effective_from: "2026-11-22",
      })),
    }))
    const emptyWeek = week(1, emptyWeekSettings, "2026-11-16")
    if (emptyWeek.draft) emptyWeek.draft.staffing = null
    apiRequest.mockResolvedValue(emptyWeek)
    render(planner(1, true, vi.fn(), "2026-11-16", upcomingTemplates))
    const setup = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Atur jam shift",
    })
    expect(setup.disabled).toBe(false)
    expect(setup.getAttribute("aria-describedby")).toBe(
      "planner-staffing-unavailable"
    )
    expect(
      screen.getByText(
        (_, element) => element?.id === "planner-staffing-unavailable"
      )
    ).toBeTruthy()
    fireEvent.click(
      await screen.findByRole("button", { name: "Atur roster 2026-11-16" })
    )
    const entryDialog = await screen.findByRole("dialog")
    fireEvent.click(
      within(entryDialog).getByRole("button", {
        name: "Atur jam shift",
      })
    )
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByRole("alert").textContent).toContain(
      "Template 08:00–16:00 baru berlaku 22 Nov 2026"
    )
    expect(
      within(dialog)
        .getAllByRole("link", { name: "Atur template shift" })[0]
        .getAttribute("href")
    ).toBe("/settings/shift-templates")
    expect(
      within(dialog).getByText(
        "Template 08:00–16:00 baru berlaku 22 Nov 2026, sedangkan minggu ini mulai 16 Nov 2026."
      )
    ).toBeTruthy()
    expect(
      within(dialog).getByText(
        "Template 11:00–19:00 baru berlaku 22 Nov 2026, sedangkan minggu ini mulai 16 Nov 2026."
      )
    ).toBeTruthy()
    expect(
      within(dialog).getByText(
        "Template 16:00–22:00 baru berlaku 22 Nov 2026, sedangkan minggu ini mulai 16 Nov 2026."
      )
    ).toBeTruthy()
    for (const id of ["morning", "middle", "evening"])
      expect(
        within(dialog)
          .getByLabelText(
            new RegExp(
              `^${id === "morning" ? "Pagi" : id === "middle" ? "Tengah" : "Sore"}`
            )
          )
          .getAttribute("aria-describedby")
      ).toBe(`planner-${id}-reason`)
  })

  it("explains only the mismatched row when some shift options are available", async () => {
    const partialWeek = week(1, fridayWeekendSettings, "2026-11-23")
    if (partialWeek.draft) partialWeek.draft.staffing = null
    apiRequest.mockResolvedValue(partialWeek)
    render(
      planner(
        1,
        false,
        vi.fn(),
        "2026-11-23",
        templates.filter((template) => template.id !== 4)
      )
    )
    const setup = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Atur jam shift",
    })
    expect(setup.disabled).toBe(false)
    fireEvent.click(setup)
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).queryByRole("alert")).toBeNull()
    expect(
      within(dialog).getByText(
        "Template tersedia 11:00–19:00, tetapi minggu ini perlu 11:00–18:00."
      )
    ).toBeTruthy()
    expect(within(dialog).queryByText(/Template .* baru berlaku/)).toBeNull()
    expect(
      within(dialog)
        .getByLabelText("Tengah · 11:00–18:00")
        .getAttribute("aria-describedby")
    ).toBe("planner-middle-reason")
    expect(
      within(dialog).queryByText("Pilih template shift untuk Tengah.")
    ).toBeNull()
    expect(dialog.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0)
    for (const role of ["morning", "evening"])
      expect(
        within(dialog)
          .getByLabelText(
            role === "morning" ? "Pagi · 08:00–16:00" : "Sore · 16:00–22:00"
          )
          .getAttribute("aria-invalid")
      ).toBeNull()
  })

  it("blocks a missing role without asking for a reason or sending a write", async () => {
    const partialWeek = week(1, fridayWeekendSettings, "2026-11-23")
    if (partialWeek.draft) partialWeek.draft.staffing = null
    apiRequest.mockResolvedValue(partialWeek)
    render(
      planner(
        1,
        false,
        vi.fn(),
        "2026-11-23",
        templates.filter((template) => template.id !== 4)
      )
    )
    fireEvent.click(
      await screen.findByRole("button", { name: "Atur jam shift" })
    )
    const dialog = await screen.findByRole("dialog")
    const save = within(dialog).getByRole("button", {
      name: "Simpan draf",
    }) as HTMLButtonElement
    expect(save.disabled).toBe(true)
    expect(save.getAttribute("aria-describedby")).toBe(
      "planner-staffing-incomplete"
    )
    expect(
      within(dialog).getByText(
        "Sediakan versi shift yang sesuai dan pilih untuk Pagi, Tengah dan Sore sebelum menyimpan."
      )
    ).toBeTruthy()
    expect(within(dialog).queryByLabelText("Alasan perubahan")).toBeNull()
    expect(
      within(dialog).getByText(
        "Template tersedia 11:00–19:00, tetapi minggu ini perlu 11:00–18:00."
      )
    ).toBeTruthy()
    const form = within(dialog)
      .getByRole("button", { name: "Simpan draf" })
      .closest("form")
    if (!form) throw new Error("Staffing form not found")
    fireEvent.submit(form)
    expect(
      within(dialog).queryByText("Pilih template shift untuk Tengah.")
    ).toBeNull()
    expect(within(dialog).getByText(/Minta Owner/)).toBeTruthy()
    expect(
      apiRequest.mock.calls.filter(([, options]) => options?.method)
    ).toHaveLength(0)
    expect(
      within(dialog)
        .getByLabelText("Tengah · 11:00–18:00")
        .getAttribute("aria-invalid")
    ).toBeNull()
    expect(reads()).toHaveLength(2)
  })

  it("saves a complete staffing mapping with exactly one write", async () => {
    const partialWeek = week(1, undefined, "2026-11-23")
    if (partialWeek.draft) partialWeek.draft.staffing = null
    apiRequest.mockResolvedValue(partialWeek)
    render(planner(1, false, vi.fn(), "2026-11-23"))
    fireEvent.click(
      await screen.findByRole("button", { name: "Atur jam shift" })
    )
    const dialog = await screen.findByRole("dialog")
    fireEvent.change(within(dialog).getByLabelText("Pagi · 08:00–16:00"), {
      target: { value: "1" },
    })
    fireEvent.change(within(dialog).getByLabelText("Tengah · 11:00–19:00"), {
      target: { value: "6" },
    })
    fireEvent.change(within(dialog).getByLabelText("Sore · 16:00–22:00"), {
      target: { value: "4" },
    })
    fireEvent.change(within(dialog).getByLabelText("Alasan perubahan"), {
      target: { value: "Penyesuaian jam shift" },
    })
    fireEvent.click(within(dialog).getByRole("button", { name: "Simpan draf" }))
    await waitFor(() =>
      expect(
        apiRequest.mock.calls.filter(([, options]) => options?.method).length
      ).toBe(1)
    )
    const write = apiRequest.mock.calls.find(([, options]) => options?.method)
    expect(write?.[1]?.body).toEqual(
      expect.objectContaining({
        staffing: { morning: 1, middle: 6, evening: 4 },
        reason: "Penyesuaian jam shift",
      })
    )
  })

  it("keeps a stale saved shift visible and prevents it from being rewritten", async () => {
    const existingWeek = week(1, fridayWeekendSettings, "2026-11-23")
    apiRequest.mockResolvedValue(existingWeek)
    render(planner(1, false, vi.fn(), "2026-11-23"))
    fireEvent.click(
      await screen.findByRole("button", { name: "Atur jam shift" })
    )
    const dialog = await screen.findByRole("dialog")
    const middle = within(dialog).getByLabelText(
      "Tengah · 11:00–18:00"
    ) as HTMLSelectElement
    expect(middle.value).toBe("6")
    expect(middle.textContent).toContain("Pilihan sebelumnya tidak tersedia")
    expect(
      (
        within(dialog).getByRole("button", {
          name: "Simpan draf",
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
    expect(
      apiRequest.mock.calls.filter(([, options]) => options?.method)
    ).toHaveLength(0)
  })

  it("explains the 11:00–19:00 gap at both entry points and blocks submit", async () => {
    const targetWeek = week(1, undefined, "2026-11-23")
    const existingElevenToSix = {
      id: 3,
      name: "Shift tengah Outlet 1",
      versions: [
        {
          id: 6,
          revision: 1,
          start_time: "11:00:00",
          end_time: "18:00:00",
          effective_from: "2026-11-02",
          crosses_midnight: false,
        },
      ],
    }
    apiRequest.mockResolvedValue(targetWeek)
    render(
      planner(1, true, vi.fn(), "2026-11-23", [
        ...templates.filter((template) => template.id !== 3),
        existingElevenToSix,
      ])
    )

    fireEvent.click(
      await screen.findByRole("button", { name: "Atur jam shift" })
    )
    let dialog = await screen.findByRole("dialog")
    expect(
      within(dialog).getByText(
        "Template tersedia 11:00–18:00, tetapi minggu ini perlu 11:00–19:00."
      )
    ).toBeTruthy()
    expect(
      within(dialog).getByRole("link", { name: "Atur template shift" })
    ).toBeTruthy()
    expect(
      (
        within(dialog).getByRole("button", {
          name: "Simpan draf",
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
    expect(within(dialog).queryByLabelText("Alasan perubahan")).toBeNull()
    const form = within(dialog)
      .getByRole("button", { name: "Simpan draf" })
      .closest("form")
    if (!form) throw new Error("Staffing form not found")
    fireEvent.submit(form)
    expect(
      apiRequest.mock.calls.filter(([, options]) => options?.method)
    ).toHaveLength(0)
    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }))

    fireEvent.click(
      await screen.findByRole("button", { name: "Atur roster 2026-11-23" })
    )
    dialog = await screen.findByRole("dialog")
    expect(
      within(dialog).getByText(
        /Tengah: Template tersedia 11:00–18:00, tetapi tanggal ini perlu 11:00–19:00\./
      )
    ).toBeTruthy()
    expect(
      within(dialog).getByRole("link", { name: "Atur template shift" })
    ).toBeTruthy()
    expect(
      within(dialog).getByRole("button", { name: "Atur jam shift" })
    ).toBeTruthy()
    expect(within(dialog).queryByLabelText("Penugasan")).toBeNull()
    const dayForm = dialog.querySelector("form")
    if (!dayForm) throw new Error("Day form not found")
    fireEvent.submit(dayForm)
    expect(
      apiRequest.mock.calls.filter(([, options]) => options?.method)
    ).toHaveLength(0)
  })

  it("asks a Supervisor to contact the Owner instead of linking to restricted settings", async () => {
    const targetWeek = week(1, undefined, "2026-11-23")
    targetWeek.published = null
    apiRequest.mockResolvedValue(targetWeek)
    render(
      planner(
        1,
        false,
        vi.fn(),
        "2026-11-23",
        templates.filter((template) => template.id !== 3)
      )
    )
    fireEvent.click(
      await screen.findByRole("button", { name: "Atur roster 2026-11-23" })
    )
    const dialog = await screen.findByRole("dialog")
    expect(
      within(dialog).getByText(/Minta Owner menyiapkan template shift/)
    ).toBeTruthy()
    expect(
      within(dialog).queryByRole("link", { name: "Atur template shift" })
    ).toBeNull()
  })

  it("keeps the fully mapped staffing dialog unchanged", async () => {
    const fullSettings: PlannerSettings = {
      ...fridayWeekendSettings,
      weekday_shifts: {
        morning: ["08:00", "16:00"],
        middle: ["11:00", "18:00"],
        evening: ["16:00", "22:00"],
      },
    }
    const fullTemplates = [
      ...templates,
      {
        id: 4,
        name: "Tengah QA",
        versions: [
          {
            id: 8,
            revision: 1,
            start_time: "11:00:00",
            end_time: "18:00:00",
            effective_from: "2026-11-02",
            crosses_midnight: false,
          },
        ],
      },
    ]
    const fullWeek = week(1, fullSettings, "2026-11-30")
    if (fullWeek.draft) {
      fullWeek.draft.staffing = { morning: 1, middle: 8, evening: 4 }
    }
    apiRequest.mockResolvedValue(fullWeek)
    render(planner(1, false, vi.fn(), "2026-11-30", fullTemplates))
    const setup = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Atur jam shift",
    })
    expect(setup.disabled).toBe(false)
    fireEvent.click(setup)
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).queryByRole("alert")).toBeNull()
    expect(within(dialog).queryByText(/Belum ada template/)).toBeNull()
    expect(within(dialog).queryByText(/baru berlaku/)).toBeNull()
    expect(
      within(dialog).getByText(
        /Penugasan karyawan diatur per tanggal melalui Atur roster hari ini/
      )
    ).toBeTruthy()
    fireEvent.change(within(dialog).getByLabelText("Alasan perubahan"), {
      target: { value: "Penyesuaian staffing" },
    })
    expect(
      (
        within(dialog).getByRole("button", {
          name: "Simpan draf",
        }) as HTMLButtonElement
      ).disabled
    ).toBe(false)
  })

  it("requires acknowledging the server warning checksum and never activates cutover", async () => {
    render(planner())
    fireEvent.click(
      await screen.findByRole("button", { name: "Tinjau publikasi" })
    )
    const dialog = await screen.findByRole("dialog")
    fireEvent.change(within(dialog).getByLabelText("Alasan perubahan"), {
      target: { value: "Kebutuhan QA" },
    })
    const publish = within(dialog).getByRole("button", {
      name: "Publikasikan roster",
    }) as HTMLButtonElement
    expect(
      within(dialog).getByRole("checkbox", {
        name: /Saya memahami 1 kebutuhan shift yang belum terpenuhi pada minggu .* dan tetap memublikasikan roster\./,
      })
    ).toBeTruthy()
    expect(publish.disabled).toBe(true)
    fireEvent.click(within(dialog).getByRole("checkbox"))
    expect(publish.disabled).toBe(false)
    fireEvent.click(publish)
    await waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith(
        expect.stringContaining("/publish"),
        expect.objectContaining({
          body: {
            expected_version: 1,
            expected_published_revision_id: null,
            warnings_checksum: report.checksum,
            reason: "Kebutuhan QA",
          },
        })
      )
    )
  })
  it.each([
    ["2026-11-13", ["Weekend QA · v1"]],
    ["2026-11-14", ["Weekend QA · v1"]],
    ["2026-11-15", ["Weekend QA · v1", "Weekend QA · v2"]],
  ])("offers date-valid configured weekend options on %s and hides middle", async (date, expectedOptions) => {
    const weekendWeek = week(1, fridayWeekendSettings)
    if (weekendWeek.draft) {
      weekendWeek.draft.staffing = { morning: 1, middle: 7, evening: 4 }
    }
    apiRequest.mockResolvedValue(weekendWeek)
    render(
      planner(1, false, vi.fn(), "2026-11-09", [
        ...templates.filter((template) => template.id !== 3),
      ])
    )
    expect(
      await screen.findAllByText("Akhir pekan · tanpa tengah")
    ).toHaveLength(3)
    fireEvent.click(
      await screen.findByRole("button", {
        name: `Atur roster ${date}`,
      })
    )
    const dialog = await screen.findByRole("dialog")
    const assignment = within(dialog).getByLabelText(
      "Penugasan"
    ) as HTMLSelectElement
    const optionLabels = Array.from(assignment.options).map((option) =>
      option.textContent?.trim()
    )

    for (const label of expectedOptions) expect(optionLabels).toContain(label)
    expect(optionLabels).not.toContain("Weekend QA · v3")
    expect(optionLabels).not.toContain("Tengah · 11:00–18:00")
    expect(optionLabels).not.toContain("Weekend QA · v4")
  })
  it("keeps absent planner settings on the existing Saturday-Sunday mapping", async () => {
    const existingWeek = week()
    if (existingWeek.draft) {
      existingWeek.draft.staffing = { morning: 1, middle: 6, evening: 4 }
    }
    apiRequest.mockResolvedValue(existingWeek)
    render(planner())
    expect(
      await screen.findAllByText("Akhir pekan · tanpa tengah")
    ).toHaveLength(2)
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Atur roster 2026-11-14",
      })
    )
    const dialog = await screen.findByRole("dialog")
    const assignment = within(dialog).getByLabelText(
      "Penugasan"
    ) as HTMLSelectElement
    const optionLabels = Array.from(assignment.options).map((option) =>
      option.textContent?.trim()
    )
    expect(optionLabels).toContain("Pagi · 08:00–16:00")
    expect(optionLabels).toContain("Sore · 16:00–22:00")
    expect(optionLabels).not.toContain("Tengah · 11:00–19:00")
  })
  it("blocks stale publication until the latest version is loaded", async () => {
    apiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path.endsWith("/publish"))
          throw new ApiFailure("Versi roster berubah", 409)
        return options?.method
          ? { version: 1, staffing_report: report }
          : week()
      }
    )
    render(planner())
    fireEvent.click(
      await screen.findByRole("button", { name: "Tinjau publikasi" })
    )
    const dialog = await screen.findByRole("dialog")
    fireEvent.change(within(dialog).getByLabelText("Alasan perubahan"), {
      target: { value: "Publish QA" },
    })
    fireEvent.click(within(dialog).getByRole("checkbox"))
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Publikasikan roster" })
    )
    await within(dialog).findByRole("button", { name: "Muat versi terbaru" })
    expect(
      (
        within(dialog).getByRole("button", {
          name: "Publikasikan roster",
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Muat versi terbaru" })
    )
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })
  it("ignores a delayed response after an Outlet switch", async () => {
    const old = deferred<PlannerWeek>()
    apiRequest.mockImplementation((path: string) =>
      path.includes("outlets/1/") ? old.promise : Promise.resolve(week(2))
    )
    const view = render(planner())
    view.rerender(planner(2))
    await screen.findByText(/Draf #2/)
    await act(async () => old.resolve(week(1)))
    expect(screen.queryByText("Draf #1")).toBeNull()
    expect(screen.getByText(/Draf #2/)).toBeTruthy()
  })
  it("retries an uncertain save with the identical idempotency key and body", async () => {
    let attempts = 0
    apiRequest.mockImplementation(
      async (_path: string, options?: { method?: string }) => {
        if (options?.method === "PUT" && ++attempts === 1)
          throw new TypeError("Network failed")
        return week()
      }
    )
    render(planner())
    fireEvent.click(
      await screen.findByRole("button", { name: "Atur roster 2026-11-09" })
    )
    const dialog = await screen.findByRole("dialog")
    fireEvent.change(within(dialog).getByLabelText(/Tambah karyawan/), {
      target: { value: "1" },
    })
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Tambah karyawan ke roster" })
    )
    fireEvent.change(within(dialog).getByLabelText("Alasan perubahan"), {
      target: { value: "Rest QA" },
    })
    fireEvent.click(within(dialog).getByRole("button", { name: "Simpan draf" }))
    await within(dialog).findByText("Jangan kirim perubahan baru")
    expect(
      (
        within(dialog).getByRole("button", {
          name: "Simpan draf",
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Periksa hasil dengan kunci yang sama",
      })
    )
    await waitFor(() => expect(attempts).toBe(2))
    const saves = apiRequest.mock.calls.filter(
      ([, options]) => options?.method === "PUT"
    )
    expect(saves[0][1]).toEqual(saves[1][1])
  })
  it("copies a published week into an empty draft without configuring shifts again", async () => {
    const empty = {
      ...week(),
      version: 0,
      draft: null,
      staffing_report: undefined,
      published_weeks: [{ week_start: "2026-11-02", published_revision_id: 7 }],
    }
    apiRequest.mockImplementation(async (path: string) =>
      path.endsWith("/copy-preview")
        ? {
            available: true,
            can_copy: true,
            source_week_start: "2026-11-02",
            source_revision_id: 7,
            candidate_entries: [
              { employee_id: 1, work_date: "2026-11-09", status: "rest" },
            ],
            conflicts: [],
          }
        : empty
    )
    render(planner())
    const copy = (await screen.findByRole("button", {
      name: "Salin minggu lalu",
    })) as HTMLButtonElement
    expect(copy.disabled).toBe(false)
    fireEvent.click(copy)
    const dialog = await screen.findByRole("dialog")
    expect(
      await within(dialog).findByText(/Employee QA · Istirahat/)
    ).toBeTruthy()
    expect(apiRequest.mock.calls.some(([path]) => path.endsWith("/copy"))).toBe(
      false
    )
    fireEvent.change(within(dialog).getByLabelText("Alasan perubahan"), {
      target: { value: "Copy QA week" },
    })
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Simpan salinan sebagai draf",
      })
    )
    await waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith(
        expect.stringContaining("/copy"),
        expect.objectContaining({
          body: {
            expected_version: 0,
            source_week_start: "2026-11-02",
            source_revision_id: 7,
            reason: "Copy QA week",
          },
        })
      )
    )
  })

  it("never falls back to an older published week when the preceding week is unavailable", async () => {
    apiRequest.mockImplementation(async (path: string) =>
      path.endsWith("/copy-preview")
        ? {
            available: false,
            can_copy: false,
            source_week_start: "2026-11-02",
            source_revision_id: null,
            candidate_entries: [],
            conflicts: [],
          }
        : {
            ...week(),
            draft: null,
            published_weeks: [
              { week_start: "2026-10-26", published_revision_id: 7 },
            ],
          }
    )
    render(planner())
    fireEvent.click(
      await screen.findByRole("button", { name: "Salin minggu lalu" })
    )
    const dialog = await screen.findByRole("dialog")
    expect(
      await within(dialog).findByText(/Belum ada jadwal terbit/)
    ).toBeTruthy()
    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }))
    expect(reads()).toHaveLength(3)
  })

  it("does not offer a middle shift for a weekend assignment", async () => {
    render(planner())
    fireEvent.click(
      await screen.findByRole("button", { name: "Atur roster 2026-11-14" })
    )
    const dialog = await screen.findByRole("dialog")
    const assignment = within(dialog).getByLabelText(
      "Penugasan"
    ) as HTMLSelectElement
    expect(
      [...assignment.options].some((option) => option.text.startsWith("Tengah"))
    ).toBe(false)
    expect(
      [...assignment.options].some((option) => option.text.startsWith("Pagi"))
    ).toBe(true)
  })
  it("can remove an invalidated assignment from the draft without replacing its Employee", async () => {
    const data = week()
    data.employees = []
    if (data.draft)
      data.draft.entries = [
        {
          employee_id: 1,
          work_date: "2026-11-09",
          status: "work",
          shift_template_version_id: 1,
        },
        { employee_id: 2, work_date: "2026-11-10", status: "rest" },
      ]
    apiRequest.mockResolvedValue(data)
    render(planner())
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Ubah Karyawan tidak tersedia 2026-11-09",
      })
    )
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByText("Karyawan #1")).toBeTruthy()
    fireEvent.change(within(dialog).getByLabelText("Alasan perubahan"), {
      target: { value: "Assignment expired QA" },
    })
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Hapus Karyawan #1" })
    )
    fireEvent.click(within(dialog).getByRole("button", { name: "Simpan draf" }))
    await waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith(
        expect.stringContaining("/draft"),
        expect.objectContaining({
          method: "PUT",
          body: expect.objectContaining({
            entries: [
              { employee_id: 2, work_date: "2026-11-10", status: "rest" },
            ],
          }),
        })
      )
    )
  })

  it("adds two employees in one day panel and confirms one atomic draft", async () => {
    const data = week()
    data.employees = [
      { id: 1, name: "Employee One" },
      { id: 2, name: "Employee Two" },
    ]
    data.staffing_report = {
      ...report,
      days: [
        {
          work_date: "2026-11-09",
          targets: { morning: 1, middle: 1, evening: 1 },
          counts: { morning: 0, middle: 0, evening: 0 },
        },
      ],
    }
    apiRequest.mockResolvedValue(data)
    render(planner())
    fireEvent.click(
      await screen.findByRole("button", { name: "Atur roster 2026-11-09" })
    )
    const dialog = await screen.findByRole("dialog")
    expect(
      apiRequest.mock.calls.filter(([, options]) => options?.method)
    ).toHaveLength(0)
    const picker = within(dialog).getByLabelText(
      /Tambah karyawan/
    ) as HTMLSelectElement
    for (const employeeId of ["1", "2"]) {
      fireEvent.change(picker, { target: { value: employeeId } })
      fireEvent.click(
        within(dialog).getByRole("button", {
          name: "Tambah karyawan ke roster",
        })
      )
    }
    expect(within(dialog).getByText("Employee One")).toBeTruthy()
    expect(within(dialog).getByText("Employee Two")).toBeTruthy()
    fireEvent.change(within(dialog).getByLabelText("Alasan perubahan"), {
      target: { value: "Dua karyawan untuk kebutuhan harian" },
    })
    fireEvent.click(within(dialog).getByRole("button", { name: "Simpan draf" }))
    await waitFor(() =>
      expect(
        apiRequest.mock.calls.filter(([, options]) => options?.method === "PUT")
      ).toHaveLength(1)
    )
    const saveCall = apiRequest.mock.calls.find(
      ([, options]) => options?.method === "PUT"
    )
    expect(saveCall).toBeDefined()
    const request = saveCall?.[1]
    expect(request).toBeDefined()
    if (!request) throw new Error("Draft save was not recorded")
    expect(request.body).toEqual(
      expect.objectContaining({
        entries: [
          {
            employee_id: 1,
            work_date: "2026-11-09",
            status: "rest",
            shift_template_version_id: null,
          },
          {
            employee_id: 2,
            work_date: "2026-11-09",
            status: "rest",
            shift_template_version_id: null,
          },
        ],
        reason: "Dua karyawan untuk kebutuhan harian",
      })
    )
    expect(
      Object.keys(request.body).filter((key) => key === "reason")
    ).toHaveLength(1)
  })
})

describe("Owner direct save", () => {
  function publishedWeek(): PlannerWeek {
    const data = week()
    return {
      ...data,
      published: data.draft,
      draft: null,
      outlet: { ...data.outlet, weekly_planner_start_on: data.week_start },
    }
  }

  async function openPublishedEditor() {
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Atur roster 2026-11-09",
      })
    )
    const dialog = within(await screen.findByRole("dialog"))
    fireEvent.change(dialog.getByLabelText(/Tambah karyawan/), {
      target: { value: "1" },
    })
    fireEvent.click(
      dialog.getByRole("button", { name: "Tambah karyawan ke roster" })
    )
    fireEvent.change(dialog.getByLabelText("Alasan perubahan"), {
      target: { value: "Ganti penugasan" },
    })
    fireEvent.click(dialog.getByRole("button", { name: "Tinjau perubahan" }))
    return dialog
  }

  it.each([
    { isOwner: false, cutover: "2026-11-09" },
    { isOwner: true, cutover: null },
    { isOwner: true, cutover: "2026-11-16" },
  ])("keeps published edits locked without Owner access and an effective cutover ($isOwner, $cutover)", async ({
    isOwner,
    cutover,
  }) => {
    const data = publishedWeek()
    apiRequest.mockResolvedValue({
      ...data,
      outlet: { ...data.outlet, weekly_planner_start_on: cutover },
    })
    render(planner(1, isOwner))
    expect(
      (
        await screen.findByRole<HTMLButtonElement>("button", {
          name: "Atur roster 2026-11-09",
        })
      ).disabled
    ).toBe(true)
    expect(reads()).toHaveLength(2)
  })

  it("reviews without writes, requires the acknowledgement, and retries only the same atomic save", async () => {
    const base = publishedWeek()
    const token = "b".repeat(64)
    const onPublished = vi.fn()
    let attempts = 0
    apiRequest.mockImplementation(async (path: string) => {
      if (path.endsWith("/review")) {
        return {
          valid: true,
          version: 1,
          published_revision_id: 1,
          staffing_report: report,
          warnings_acknowledgement: token,
        }
      }
      if (path.endsWith("/save-changes") && ++attempts === 1)
        throw new Error("Koneksi terputus")
      return base
    })
    render(planner(1, true, onPublished))
    const dialog = await openPublishedEditor()
    const save = await dialog.findByRole<HTMLButtonElement>("button", {
      name: "Simpan perubahan",
    })
    expect(
      dialog.getByRole("checkbox", {
        name: /Saya memahami 1 kebutuhan shift yang belum terpenuhi pada minggu .* dan tetap menyimpan perubahan\./,
      })
    ).toBeTruthy()
    expect(save.disabled).toBe(true)
    expect(attempts).toBe(0)
    fireEvent.click(dialog.getByRole("checkbox"))
    fireEvent.click(save)
    fireEvent.click(
      await dialog.findByRole("button", {
        name: "Periksa hasil dengan kunci yang sama",
      })
    )
    await waitFor(() => expect(onPublished).toHaveBeenCalledOnce())
    expect(
      apiRequest.mock.calls.some(([path]) => /\/(draft|publish)$/.test(path))
    ).toBe(false)
    const saves = apiRequest.mock.calls.filter(([path]) =>
      path.endsWith("/save-changes")
    )
    expect(saves).toHaveLength(2)
    expect(saves[0][1]).toEqual(saves[1][1])
    expect(saves[0][1].body).toEqual({
      expected_version: 1,
      expected_published_revision_id: 1,
      entries: [
        {
          employee_id: 1,
          work_date: "2026-11-09",
          status: "rest",
          shift_template_version_id: null,
        },
      ],
      staffing: base.published?.staffing,
      reason: "Ganti penugasan",
      warnings_acknowledgement: token,
    })
  })

  it("retains the editor input on conflict and requires a fresh review", async () => {
    let latest = publishedWeek()
    apiRequest.mockImplementation(async (path: string) => {
      if (path.endsWith("/review")) {
        return {
          valid: true,
          version: latest.version,
          published_revision_id: latest.published?.revision_id,
          staffing_report: report,
          warnings_acknowledgement: String(latest.version).repeat(64),
        }
      }
      if (path.endsWith("/save-changes")) {
        if (!latest.published) throw new Error("Missing published fixture")
        latest = {
          ...latest,
          version: 2,
          published: { ...latest.published, revision_id: 2 },
        }
        throw new ApiFailure("Revisi dasar berubah", 409)
      }
      return latest
    })
    render(planner(1, true))
    const dialog = await openPublishedEditor()
    await dialog.findByRole("button", { name: "Simpan perubahan" })
    fireEvent.click(dialog.getByRole("checkbox"))
    fireEvent.click(dialog.getByRole("button", { name: "Simpan perubahan" }))
    fireEvent.click(
      await dialog.findByRole("button", { name: "Muat versi terbaru" })
    )
    await waitFor(() =>
      expect(
        dialog.getByRole<HTMLButtonElement>("button", {
          name: "Tinjau perubahan",
        }).disabled
      ).toBe(false)
    )
    expect(
      dialog.getByLabelText<HTMLInputElement>("Alasan perubahan").value
    ).toBe("Ganti penugasan")
    fireEvent.click(dialog.getByRole("button", { name: "Tinjau perubahan" }))
    expect(
      (
        await dialog.findByRole<HTMLButtonElement>("button", {
          name: "Simpan perubahan",
        })
      ).disabled
    ).toBe(true)
    expect(apiRequest).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/save-changes\/review$/),
      expect.objectContaining({
        body: expect.objectContaining({
          expected_version: 2,
          expected_published_revision_id: 2,
        }),
      })
    )
  })
})
