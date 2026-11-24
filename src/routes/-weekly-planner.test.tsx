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
import { SchedulingActionsMenu } from "@/components/scheduling-toolbar"
import type { PlannerWeek, StaffingReport } from "@/lib/weekly-planner"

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
function week(id = 1, weekStart = "2026-11-09"): PlannerWeek {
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
  }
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
    render(
      <>
        <SchedulingActionsMenu
          isOwner
          onManageAssignments={vi.fn()}
          onViewExceptions={vi.fn()}
          onAddShift={() =>
            window.dispatchEvent(
              new CustomEvent("hadirinaja:add-shift", {
                detail: { opener: document.activeElement },
              })
            )
          }
        />
        {planner(1, true)}
      </>
    )
    const toolbarAdd = await screen.findByRole("button", {
      name: "Tambah shift",
    })
    expect(
      screen.getAllByRole("button", { name: "Tambah shift" })
    ).toHaveLength(1)
    fireEvent.click(toolbarAdd)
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

  it("returns focus to the toolbar action after closing the pattern editor", async () => {
    render(
      <>
        <SchedulingActionsMenu
          isOwner
          onManageAssignments={vi.fn()}
          onViewExceptions={vi.fn()}
          onAddShift={() =>
            window.dispatchEvent(
              new CustomEvent("hadirinaja:add-shift", {
                detail: { opener: document.activeElement },
              })
            )
          }
        />
        {planner(1, true)}
      </>
    )
    const toolbarAdd = await screen.findByRole("button", {
      name: "Tambah shift",
    })
    toolbarAdd.focus()
    fireEvent.click(toolbarAdd)
    const dialog = await screen.findByRole("dialog")
    fireEvent.keyDown(dialog, { key: "Escape" })
    await waitFor(() => expect(document.activeElement).toBe(toolbarAdd))
    expect(toolbarAdd.textContent?.trim()).toBe("Tambah shift")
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

  it("keeps only shift patterns and date assignments on the scheduling page", async () => {
    render(planner())
    expect(
      await screen.findByRole("heading", { name: "Pola shift" })
    ).toBeTruthy()
    expect(screen.getByText("Penugasan per tanggal")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Simpan jadwal" })).toBeTruthy()
    for (const label of [
      "Planner mingguan",
      "Atur jam shift",
      "Salin minggu lalu",
      "Tinjau publikasi",
      "Jam shift minggu ini belum diatur. Atur dulu untuk bisa mengatur roster.",
    ])
      expect(screen.queryByText(label)).toBeNull()
    expect(
      apiRequest.mock.calls.some(([path]) =>
        String(path).includes("/planner/outlets/1/weeks/2026-11-09")
      )
    ).toBe(true)
  })
})
