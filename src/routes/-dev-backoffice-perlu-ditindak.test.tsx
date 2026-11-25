// @vitest-environment jsdom

import { readFileSync } from "node:fs"
import {
  act,
  cleanup,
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
    expect(screen.getByRole("status").textContent).toContain("Sedang mencari")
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
    fireEvent.click(screen.getByText("Pratinjau DEV"))
    const state = screen.getByLabelText("Keadaan antrean")
    fireEvent.change(state, { target: { value: "memuat" } })
    expect(screen.getByLabelText("Antrean sedang dimuat")).toBeTruthy()
    fireEvent.change(state, { target: { value: "kosong" } })
    expect(screen.getByText("Semua beres")).toBeTruthy()
    fireEvent.change(state, { target: { value: "gagal" } })
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }))
    expect(screen.getByRole("button", { name: "Setujui" })).toBeTruthy()
    fireEvent.change(state, { target: { value: "tidak-berwenang" } })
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
    expect(screen.queryByRole("img", { name: "Timeline presensi" })).toBeNull()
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
    expect(screen.getByRole("img", { name: "Timeline presensi" })).toBeTruthy()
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
    expect(screen.getByRole("img", { name: "Timeline presensi" })).toBeTruthy()
    expect(screen.getByText("16.58")).toBeTruthy()
  })

  it("uses opacity-only detail entry and disables it for reduced motion", async () => {
    render(<Page />)
    fireEvent.click(
      screen.getByRole("button", {
        name: /Karyawan Contoh 01, Permintaan izin keluarga/,
      })
    )
    await waitFor(() => {
      const card = screen.getByRole("region", {
        name: "Rincian kasus",
      }).firstElementChild
      expect(card?.className).toContain("dev-review-motion-card")
      expect(card?.className).not.toMatch(/translate|transform/)
    })
    const queueRow = screen.getByRole("button", {
      name: /Karyawan Contoh 04, Koreksi presensi keluar/,
    })
    expect(queueRow.className).toContain("motion-reduce:transition-none")
    const stylesheet = readFileSync("src/styles.css", "utf8")
    expect(stylesheet).toMatch(
      /@media \(prefers-reduced-motion: no-preference\)\s*\{\s*\.case-detail-enter\s*\{\s*animation: case-detail-enter 120ms ease-out/s
    )
    expect(stylesheet).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.dev-review-motion-card,\s*\.review-row-collapse\s*\{\s*transition: none/s
    )
  })
})
