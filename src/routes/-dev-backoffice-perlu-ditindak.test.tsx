// @vitest-environment jsdom

import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import type { ComponentType } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Route } from "./dev-backoffice-perlu-ditindak"

const Page = Route.options.component as ComponentType

beforeEach(() => {
  window.history.replaceState({}, "", "/dev-backoffice-perlu-ditindak")
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("development Perlu ditindak workspace", () => {
  it("shows the three stages, counts by visible type, and excludes unscheduled-only cases", () => {
    render(<Page />)
    expect(screen.getByRole("tab", { name: /Perlu keputusan 9/ })).toBeTruthy()
    expect(
      screen.getByRole("tab", { name: /Menunggu penetapan 2/ })
    ).toBeTruthy()
    expect(screen.getByText(/4 sesi tanpa jadwal dikecualikan/)).toBeTruthy()
    expect(screen.queryByText("Karyawan Contoh 18")).toBeNull()
    expect(screen.getByText("Lupa keluar + tanpa jadwal")).toBeTruthy()
    expect(screen.getByRole("button", { name: /Koreksi 3/ })).toBeTruthy()
    expect(screen.getByRole("button", { name: /Izin 2/ })).toBeTruthy()
  })

  it("filters type counts by outlet and search, with removable filters and reset", () => {
    render(<Page />)
    fireEvent.change(screen.getByLabelText("Outlet"), {
      target: { value: "Outlet Utara" },
    })
    fireEvent.change(screen.getByLabelText("Cari tinjauan"), {
      target: { value: "Karyawan Contoh 04" },
    })
    expect(screen.getByRole("button", { name: /Koreksi 1/ })).toBeTruthy()
    expect(screen.queryByRole("button", { name: /Izin 0/ })).toBeNull()
    expect(window.location.search).toContain("outlet=Outlet+Utara")
    expect(window.location.search).toContain("q=Karyawan")
    fireEvent.click(screen.getByRole("button", { name: "Reset" }))
    expect(screen.getByLabelText("Cari tinjauan")).toHaveProperty("value", "")
    expect(screen.getByLabelText("Outlet")).toHaveProperty("value", "all")
  })

  it("restores stage, filter, outlet, query, and case from URL state", () => {
    window.history.replaceState(
      {},
      "",
      "/dev-backoffice-perlu-ditindak?stage=finalization&type=correction&outlet=Outlet+Utara&case=req-209"
    )
    render(<Page />)
    expect(
      screen
        .getByRole("tab", { name: /Menunggu penetapan/ })
        .getAttribute("aria-selected")
    ).toBe("true")
    expect(screen.getByLabelText("Outlet")).toHaveProperty(
      "value",
      "Outlet Utara"
    )
    expect(screen.getAllByText("Karyawan Contoh 05").length).toBeGreaterThan(1)
    expect(window.location.search).toContain("case=req-209")
  })

  it("uses KPI cards as keyboard-operable stage tabs", () => {
    render(<Page />)
    const decision = screen.getByRole("tab", { name: /Perlu keputusan/ })
    const finalization = screen.getByRole("tab", {
      name: /Menunggu penetapan/,
    })
    expect(screen.getByRole("tablist", { name: "Tahap tinjauan" })).toBeTruthy()
    expect(decision.getAttribute("aria-selected")).toBe("true")
    expect(finalization.getAttribute("aria-selected")).toBe("false")
    fireEvent.keyDown(decision, { key: "ArrowRight" })
    expect(finalization.getAttribute("aria-selected")).toBe("true")
    expect(finalization).toHaveProperty("tabIndex", 0)
    expect(window.location.search).toContain("stage=finalization")
  })

  it("restores the previous queue state after a browser back navigation", () => {
    render(<Page />)
    fireEvent.click(screen.getByRole("button", { name: /Koreksi 3/ }))
    const previousSearch = window.location.search
    fireEvent.click(screen.getByRole("tab", { name: /Menunggu penetapan/ }))
    expect(window.location.search).toContain("stage=finalization")
    act(() => {
      window.history.replaceState(
        {},
        "",
        `/dev-backoffice-perlu-ditindak${previousSearch}`
      )
      window.dispatchEvent(new PopStateEvent("popstate"))
    })
    expect(
      screen
        .getByRole("tab", { name: /Perlu keputusan/ })
        .getAttribute("aria-selected")
    ).toBe("true")
    expect(
      screen
        .getByRole("button", { name: /Koreksi 3/ })
        .getAttribute("aria-pressed")
    ).toBe("true")
  })

  it("approves with optional reason, auto-advances, updates stages, and supports undo", async () => {
    render(<Page />)
    fireEvent.click(screen.getByRole("button", { name: "Tambah alasan" }))
    fireEvent.change(screen.getByLabelText("Alasan persetujuan"), {
      target: { value: "Bukti mendukung koreksi." },
    })
    fireEvent.click(screen.getByRole("button", { name: "Setujui" }))
    expect(
      await screen.findByRole("tab", { name: /Perlu keputusan 8/ })
    ).toBeTruthy()
    expect(
      screen.getByRole("tab", { name: /Menunggu penetapan 3/ })
    ).toBeTruthy()
    await waitFor(() => {
      expect(screen.getAllByText("Karyawan Contoh 01").length).toBeGreaterThan(
        1
      )
    })
    expect(
      await screen.findByText("Disetujui · menunggu penetapan")
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("tab", { name: /Menunggu penetapan/ }))
    expect(
      screen.getByText("Alasan keputusan: Bukti mendukung koreksi.")
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Batalkan" }))
    expect(screen.getByRole("tab", { name: /Perlu keputusan 9/ })).toBeTruthy()
    expect(
      screen.getByRole("tab", { name: /Menunggu penetapan 2/ })
    ).toBeTruthy()
    expect(screen.getAllByText("Karyawan Contoh 04").length).toBeGreaterThan(1)
  })

  it("requires a finalization reason and moves finalized decisions to read-only history", () => {
    window.history.replaceState(
      {},
      "",
      "/dev-backoffice-perlu-ditindak?stage=finalization&case=req-208"
    )
    render(<Page />)
    const finalize = screen.getByRole("button", { name: "Tetapkan hasil" })
    expect(finalize).toHaveProperty("disabled", true)
    fireEvent.change(screen.getByLabelText("Alasan penetapan"), {
      target: { value: "Catatan sesuai bukti yang ditinjau." },
    })
    fireEvent.click(finalize)
    expect(
      screen.getByRole("tab", { name: /Menunggu penetapan 1/ })
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("tab", { name: /Riwayat/ }))
    expect(
      screen.getAllByText("Catatan presensi sudah diperbarui").length
    ).toBeGreaterThan(0)
    expect(
      screen.getByText("Alasan penetapan: Catatan sesuai bukti yang ditinjau.")
    ).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Tetapkan hasil" })).toBeNull()
  })

  it("rejects to read-only history", async () => {
    render(<Page />)
    fireEvent.click(screen.getByRole("button", { name: "Tolak" }))
    expect(
      await screen.findByRole("tab", { name: /Perlu keputusan 8/ })
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("tab", { name: /Riwayat/ }))
    expect(screen.getAllByText("Ditolak").length).toBeGreaterThan(0)
  })

  it("shows compact evidence tiles and launches a titled dialog", () => {
    render(<Page />)
    const detail = screen.getByRole("region", { name: "Rincian kasus" })
    expect(
      within(detail).getByRole("button", {
        name: /Foto keluar · 17.06 · 18 m dari outlet/,
      })
    ).toBeTruthy()
    fireEvent.click(
      within(detail).getByRole("button", { name: /Foto keluar · 17.06/ })
    )
    expect(screen.getByRole("dialog")).toBeTruthy()
    expect(
      screen.getByRole("heading", { name: "Foto keluar · 17.06" })
    ).toBeTruthy()
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("keeps discovery explicit and idempotent", async () => {
    render(<Page />)
    expect(screen.getByRole("tab", { name: /Perlu keputusan 9/ })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Cari tinjauan baru" }))
    expect(screen.getByText("Sedang mencari tinjauan baru…")).toBeTruthy()
    expect(await screen.findByText("2 kasus baru ditemukan")).toBeTruthy()
    expect(screen.getByRole("tab", { name: /Perlu keputusan 11/ })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Cari tinjauan baru" }))
    expect(await screen.findByText("Tidak ada kasus baru")).toBeTruthy()
    expect(screen.getByRole("tab", { name: /Perlu keputusan 11/ })).toBeTruthy()
  })

  it("supports keyboard queue navigation", () => {
    render(<Page />)
    fireEvent.keyDown(window, { key: "j" })
    expect(
      screen
        .getByRole("button", {
          name: /Karyawan Contoh 01, Permintaan izin keluarga/,
        })
        .getAttribute("aria-current")
    ).toBe("true")
    fireEvent.keyDown(window, { key: "ArrowUp" })
    expect(
      screen
        .getByRole("button", {
          name: /Karyawan Contoh 04, Koreksi presensi keluar/,
        })
        .getAttribute("aria-current")
    ).toBe("true")
  })

  it("renders all offline simulation states and retry", () => {
    render(<Page />)
    // Clicking the page closes the popover, so reopen it for each change.
    const setState = (value: string) => {
      if (!screen.queryByLabelText("Keadaan pratinjau")) {
        fireEvent.click(
          screen.getByRole("button", { name: "Pratinjau DEV, atur keadaan" })
        )
      }
      fireEvent.change(screen.getByLabelText("Keadaan pratinjau"), {
        target: { value },
      })
    }
    setState("memuat")
    expect(screen.getByLabelText("Antrean sedang dimuat")).toBeTruthy()
    expect(new URL(window.location.href).searchParams.get("state")).toBe(
      "memuat"
    )
    setState("kosong")
    expect(screen.getByText("Semua beres")).toBeTruthy()
    setState("gagal")
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }))
    expect(screen.getByRole("button", { name: "Setujui" })).toBeTruthy()
    setState("tidak-berwenang")
    expect(screen.getByText("Tidak berwenang melihat antrean ini")).toBeTruthy()
  })

  it("renders leave details without an attendance timeline or time table", () => {
    window.history.replaceState(
      {},
      "",
      "/dev-backoffice-perlu-ditindak?case=req-205"
    )
    render(<Page />)
    expect(screen.getByText("Tanggal izin:")).toBeTruthy()
    expect(screen.getByText("24 Nov")).toBeTruthy()
    expect(screen.getByText("Izin keluarga")).toBeTruthy()
    expect(screen.getByText("Keperluan keluarga.")).toBeTruthy()
    expect(screen.getByText("Presensi pada tanggal itu")).toBeTruthy()
    expect(screen.getByText("Tidak ada presensi")).toBeTruthy()
    expect(screen.queryByRole("img", { name: /^Timeline presensi/ })).toBeNull()
    expect(screen.queryByText("Bandingkan")).toBeNull()
    expect(screen.getByText("Tidak ada bukti")).toBeTruthy()
  })

  it("shows stage-two comparison before the required finalization form", () => {
    window.history.replaceState(
      {},
      "",
      "/dev-backoffice-perlu-ditindak?stage=finalization&case=req-208"
    )
    render(<Page />)
    const comparison = screen.getByText("Bandingkan")
    const form = screen.getByLabelText("Alasan penetapan")
    expect(
      comparison.compareDocumentPosition(form) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(
      screen.getByRole("img", {
        name: "Timeline presensi. Tercatat 08.20–12.00; usulan 08.20–17.00.",
      })
    ).toBeTruthy()
    expect(
      screen.getByText("Disetujui — catatan presensi belum diperbarui")
    ).toBeTruthy()
    expect(screen.getByRole("button", { name: "Tetapkan hasil" })).toBeTruthy()
    expect(screen.getAllByText("+5j 00m")).toHaveLength(2)
  })

  it("shows the leave request context and recorded session for conflicts", () => {
    window.history.replaceState(
      {},
      "",
      "/dev-backoffice-perlu-ditindak?case=rev-302"
    )
    render(<Page />)
    expect(screen.getByText(/Izin keluarga · 22 Nov/)).toBeTruthy()
    expect(screen.getByRole("img", { name: /^Timeline presensi/ })).toBeTruthy()
    expect(screen.getByText("16.58")).toBeTruthy()
  })

  it("labels stage tabs by their visible text and wires them to the workspace panel", () => {
    render(<Page />)
    const history = screen.getByRole("tab", { name: /^Riwayat 3/ })
    const panel = screen.getByRole("tabpanel", { name: /^Perlu keputusan 9/ })
    expect(history.getAttribute("aria-controls")).toBe(panel.id)
    fireEvent.click(history)
    expect(screen.getByRole("tabpanel", { name: /^Riwayat 3/ })).toBeTruthy()
    const queue = screen.getByRole("region", { name: "Antrean Perlu ditindak" })
    expect(
      within(queue).getAllByRole("button", { name: /^Karyawan Contoh/ })
    ).toHaveLength(3)
  })

  it("collapses the decided row first, then advances to the following row and announces", () => {
    vi.useFakeTimers()
    render(<Page />)
    const liveRegion = screen
      .getAllByRole("status")
      .find((node) => node.getAttribute("aria-live") === "polite")
    expect(liveRegion?.textContent).toBe("")
    const row = () =>
      screen.queryByRole("button", {
        name: /Karyawan Contoh 04, Koreksi presensi keluar/,
      })
    const wrapper = row()?.parentElement as HTMLElement
    fireEvent.click(screen.getByRole("button", { name: "Setujui" }))

    // Counts move at once; the row stays until its collapse ends.
    expect(screen.getByRole("tab", { name: /Perlu keputusan 8/ })).toBeTruthy()
    expect(row()).toBeTruthy()
    expect(wrapper.style.height).toBe("0px")
    expect(liveRegion?.textContent).toBe("")

    const transitionEnd = (propertyName: string) => {
      const event = createEvent.transitionEnd(wrapper)
      Object.defineProperty(event, "propertyName", { value: propertyName })
      fireEvent(wrapper, event)
    }
    transitionEnd("opacity")
    expect(row()).toBeTruthy()
    transitionEnd("height")

    expect(row()).toBeNull()
    expect(
      screen
        .getByRole("button", {
          name: /Karyawan Contoh 01, Permintaan izin keluarga/,
        })
        .getAttribute("aria-current")
    ).toBe("true")
    expect(liveRegion?.textContent).toContain("Disetujui · menunggu penetapan")
  })

  it("falls back to a timer started after the collapse begins when transitionend is missing", () => {
    vi.useFakeTimers()
    render(<Page />)
    fireEvent.click(screen.getByRole("button", { name: "Setujui" }))
    act(() => vi.advanceTimersByTime(299))
    expect(
      screen.queryByRole("button", { name: /Karyawan Contoh 04, Koreksi/ })
    ).toBeTruthy()
    act(() => vi.advanceTimersByTime(1))
    expect(
      screen.queryByRole("button", { name: /Karyawan Contoh 04, Koreksi/ })
    ).toBeNull()
  })

  it("advances to the previous row when the last row is decided", () => {
    vi.useFakeTimers()
    window.history.replaceState(
      {},
      "",
      "/dev-backoffice-perlu-ditindak?case=rev-305"
    )
    render(<Page />)
    fireEvent.click(screen.getByRole("button", { name: "Tolak" }))
    act(() => vi.advanceTimersByTime(300))
    expect(window.location.search).toContain("case=rev-304")
    expect(
      screen.getByRole("button", { current: true }).getAttribute("aria-label")
    ).toMatch(/^Karyawan Contoh 02, /)
  })

  it("skips the collapse wait when reduced motion is requested", () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }))
    )
    render(<Page />)
    fireEvent.click(screen.getByRole("button", { name: "Setujui" }))
    act(() => vi.advanceTimersByTime(0))
    expect(
      screen.queryByRole("button", { name: /Karyawan Contoh 04, Koreksi/ })
    ).toBeNull()
    expect(screen.getByText("Disetujui · menunggu penetapan")).toBeTruthy()
  })
})
