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

const apiRequest = vi.hoisted(() => vi.fn())
const toastError = vi.hoisted(() => vi.fn())
vi.mock("sonner", () => ({ toast: { error: toastError } }))
vi.mock("@/lib/api", () => ({
  apiRequest,
  ApiError: class ApiErrorMock extends Error {
    status: number
    constructor(message: string, status: number) {
      super(message)
      this.status = status
    }
  },
}))

import { ApiError as MockApiError } from "@/lib/api"
import { OutletDayAssignment } from "./outlet-day-assignment"

const pattern = {
  shifts: [
    {
      id: 1,
      version_id: 11,
      name: "Pagi",
      start: "08:00",
      end: "16:00",
      crosses_midnight: false,
      target: 2,
      weekdays: [1, 2, 3, 4, 5],
    },
    {
      id: 2,
      version_id: 12,
      name: "Tengah",
      start: "11:00",
      end: "18:00",
      crosses_midnight: false,
      target: null,
      weekdays: [1, 2, 3, 4],
    },
    {
      id: 3,
      version_id: 13,
      name: "Sore",
      start: "16:00",
      end: "22:00",
      crosses_midnight: false,
      target: null,
      weekdays: [1, 2, 3, 4, 5],
    },
  ],
}
const initialWeek = {
  version: 4,
  week_start: "2026-11-23",
  outlet: { id: 1, name: "Outlet", weekly_planner_start_on: null },
  employees: [
    { id: 5, name: "Ayu" },
    { id: 6, name: "Bima" },
  ],
  published_weeks: [],
  draft: {
    revision_id: 2,
    entries: [],
    staffing: null,
    publication_warnings: [],
  },
  published: null,
}
const saveResponse = {
  ...initialWeek,
  version: 5,
  staffing_report: { deficits: [{ missing: 1 }], checksum: "checksum-123" },
}

describe("OutletDayAssignment", () => {
  beforeEach(() => {
    apiRequest.mockReset()
    toastError.mockReset()
    apiRequest.mockImplementation(
      (_path: string, options?: { method?: string }) => {
        if (options?.method === "PUT") return Promise.resolve(saveResponse)
        if (options?.method === "POST") return Promise.resolve({})
        return Promise.resolve(initialWeek)
      }
    )
  })
  afterEach(cleanup)

  async function renderAssignment() {
    render(
      <OutletDayAssignment
        outletId={1}
        week={initialWeek as never}
        shifts={pattern.shifts}
        weekStart="2026-11-23"
      />
    )
    const rows = await screen.findAllByRole("region", { name: /^Jadwal / })
    return rows
  }

  async function openMonday(rows: HTMLElement[]) {
    const trigger = within(rows[0]).getByRole("button", { name: "Ubah hari" })
    fireEvent.click(trigger)
    const dialog = await screen.findByRole("dialog")
    return { dialog, trigger }
  }

  it("shows seven compact weekday rows, keeps deficits explicit, and edits employees in a dialog", async () => {
    const rows = await renderAssignment()
    expect(rows).toHaveLength(7)
    expect(within(rows[0]).getByText(/Pagi/)).toBeTruthy()
    expect(within(rows[0]).getByText(/0 dari 2, kurang 2/)).toBeTruthy()
    expect(within(rows[0]).queryByRole("checkbox")).toBeNull()
    const { dialog } = await openMonday(rows)
    expect(
      within(dialog).getByText(/Pagi · 08:00–16:00 · Target 2/)
    ).toBeTruthy()
    expect(
      within(dialog).getByText("0 orang dijadwalkan · kurang 2 orang")
    ).toBeTruthy()
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Ayu, Pagi" }))
    expect(
      within(dialog).getByText("1 orang dijadwalkan · kurang 1 orang")
    ).toBeTruthy()
    fireEvent.click(within(dialog).getByRole("button", { name: "Terapkan" }))
    expect(within(rows[0]).getByText(/1 dari 2, kurang 1/)).toBeTruthy()
  })

  it("closes the day dialog with Escape and restores focus to its trigger", async () => {
    const rows = await renderAssignment()
    const { dialog, trigger } = await openMonday(rows)
    fireEvent.keyDown(dialog, { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it("shows the week matrix with visible day labels and opens a cell on its day and shift", async () => {
    await renderAssignment()
    fireEvent.click(screen.getByRole("button", { name: "Matriks minggu" }))
    expect(
      screen.getByRole("columnheader", { name: /Sen, 23 Nov/ })
    ).toBeTruthy()
    expect(
      screen.getByRole("columnheader", { name: /Min, 29 Nov/ })
    ).toBeTruthy()
    const cell = screen.getByRole("button", {
      name: "Sen, 23 Nov, Pagi, 0/2. Ubah penugasan",
    })
    expect(within(cell).getByText("0/2")).toBeTruthy()
    expect(within(cell).queryByText(/kurang/)).toBeNull()
    expect(cell.getAttribute("aria-label")).not.toMatch(/kurang/)
    fireEvent.click(cell)
    const dialog = await screen.findByRole("dialog")
    expect(
      within(dialog).getByRole("heading", { name: /Penugasan Sen, 23 Nov/ })
    ).toBeTruthy()
    expect(
      within(dialog).getByText(/Pagi · 08:00–16:00 · Target 2/)
    ).toBeTruthy()
    expect(within(dialog).queryByText(/Tengah ·/)).toBeNull()
  })

  it("omits staffing when the week has no configuration and sends idempotency keys", async () => {
    await renderAssignment()
    fireEvent.click(screen.getAllByRole("button", { name: "Simpan jadwal" })[0])
    await waitFor(() =>
      expect(
        apiRequest.mock.calls.some(([, options]) => options?.method === "POST")
      ).toBe(true)
    )
    const put = apiRequest.mock.calls.find(
      ([, options]) => options?.method === "PUT"
    )
    expect(put).toBeTruthy()
    expect(put?.[1]?.body).not.toHaveProperty("staffing")
    expect(put?.[1]?.headers?.["Idempotency-Key"]).toBeTruthy()
  })

  it("saves the full week, then publishes using the saved version and deficit checksum", async () => {
    const rows = await renderAssignment()
    const { dialog } = await openMonday(rows)
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Ayu, Pagi" }))
    fireEvent.click(within(dialog).getByRole("button", { name: "Terapkan" }))
    fireEvent.click(screen.getAllByRole("button", { name: "Simpan jadwal" })[0])
    await waitFor(() =>
      expect(
        apiRequest.mock.calls.some(([, options]) => options?.method === "POST")
      ).toBe(true)
    )
    const put = apiRequest.mock.calls.find(
      ([, options]) => options?.method === "PUT"
    )
    const post = apiRequest.mock.calls.find(
      ([, options]) => options?.method === "POST"
    )
    if (!put || !post) throw new Error("Save requests were not sent.")
    expect(put[1].method).toBe("PUT")
    expect(put[1].body.expected_version).toBe(4)
    expect(put[1].body.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          employee_id: 5,
          work_date: "2026-11-23",
          status: "work",
          shift_template_version_id: 11,
        }),
        expect.objectContaining({
          employee_id: 6,
          work_date: "2026-11-23",
          status: "rest",
          shift_template_version_id: null,
        }),
      ])
    )
    expect(post[1].method).toBe("POST")
    expect(post[1].body.expected_version).toBe(5)
    expect(post[1].body.expected_published_revision_id).toBeNull()
    expect(post[1].body.warnings_checksum).toBe("checksum-123")
  })

  it("omits the checksum when the saved week has no deficits", async () => {
    apiRequest.mockImplementation(
      (path: string, options?: { method?: string }) => {
        if (options?.method === "PUT")
          return Promise.resolve({
            ...saveResponse,
            staffing_report: { deficits: [], checksum: null },
          })
        if (options?.method === "POST") return Promise.resolve({})
        return Promise.resolve(
          path.includes("shift-pattern") ? pattern : initialWeek
        )
      }
    )
    await renderAssignment()
    fireEvent.click(screen.getAllByRole("button", { name: "Simpan jadwal" })[0])
    await waitFor(() =>
      expect(
        apiRequest.mock.calls.some(([, options]) => options?.method === "POST")
      ).toBe(true)
    )
    const post = apiRequest.mock.calls.find(
      ([, options]) => options?.method === "POST"
    )
    expect(post?.[1].body.warnings_checksum).toBeNull()
  })
  it("reuses the same idempotency keys when retrying after a transport failure", async () => {
    let publishAttempts = 0
    apiRequest.mockImplementation(
      (_path: string, options?: { method?: string }) => {
        if (options?.method === "PUT") return Promise.resolve(saveResponse)
        if (options?.method === "POST") {
          publishAttempts += 1
          if (publishAttempts === 1)
            return Promise.reject(new Error("network down"))
          return Promise.resolve({})
        }
        return Promise.resolve(initialWeek)
      }
    )
    await renderAssignment()
    const saveButton = screen.getAllByRole("button", {
      name: "Simpan jadwal",
    })[0]
    fireEvent.click(saveButton)
    await waitFor(() => expect(toastError).toHaveBeenCalled())
    toastError.mock.calls[0][1].action.onClick()
    await waitFor(() => expect(publishAttempts).toBe(2))
    const draftKeys = apiRequest.mock.calls
      .filter(([, options]) => options?.method === "PUT")
      .map(([, options]) => options?.headers?.["Idempotency-Key"])
    const publishKeys = apiRequest.mock.calls
      .filter(([, options]) => options?.method === "POST")
      .map(([, options]) => options?.headers?.["Idempotency-Key"])
    expect(draftKeys.length).toBe(2)
    expect(draftKeys[0]).toBe(draftKeys[1])
    expect(publishKeys[0]).toBe(publishKeys[1])
  })

  it("uses a fresh idempotency key after a definitive rejection", async () => {
    let draftAttempts = 0
    apiRequest.mockImplementation(
      (_path: string, options?: { method?: string }) => {
        if (options?.method === "PUT") {
          draftAttempts += 1
          if (draftAttempts === 1)
            return Promise.reject(
              new MockApiError("Jadwal ditolak server.", 422)
            )
          return Promise.resolve(saveResponse)
        }
        if (options?.method === "POST") return Promise.resolve({})
        return Promise.resolve(initialWeek)
      }
    )
    await renderAssignment()
    fireEvent.click(screen.getAllByRole("button", { name: "Simpan jadwal" })[0])
    await waitFor(() => expect(toastError).toHaveBeenCalled())
    fireEvent.click(screen.getAllByRole("button", { name: "Simpan jadwal" })[0])
    await waitFor(() => expect(draftAttempts).toBe(2))
    const draftKeys = apiRequest.mock.calls
      .filter(([, options]) => options?.method === "PUT")
      .map(([, options]) => options?.headers?.["Idempotency-Key"])
    expect(draftKeys[0]).not.toBe(draftKeys[1])
  })
})
