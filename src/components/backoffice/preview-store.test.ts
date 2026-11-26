// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest"
import type { PreviewCorrection } from "./preview-store"

const STORAGE_KEY = "hadirinaja:backoffice-preview-corrections:v1"

const correction: PreviewCorrection = {
  id: "rekap-e02-2026-11-24",
  employee: "Karyawan Contoh 02",
  employeeId: "e02",
  outletId: "utara",
  outlet: "Outlet Utara",
  date: "Sel 24 Nov",
  sessionDate: "2026-11-24",
  correctionKind: "adjust",
  recordedIn: "07:48",
  recordedOut: "16:43",
  recordedEvidence: ["check_in", "check_out"],
  proposedIn: "07:48",
  proposedOut: "16:00",
  reason: "Jam keluar perlu keputusan Owner",
  requestedBy: "supervisor",
  status: "pending",
  finalized: false,
}

afterEach(() => {
  window.sessionStorage.removeItem(STORAGE_KEY)
  vi.resetModules()
})

describe("preview correction store", () => {
  it("restores fixture corrections after a same-tab page navigation", async () => {
    const store = await import("./preview-store")
    store.upsertPreviewCorrection(correction)
    expect(window.sessionStorage.getItem(STORAGE_KEY)).toContain(correction.id)

    vi.resetModules()
    const restoredStore = await import("./preview-store")
    expect(restoredStore.getSnapshot()).toEqual([correction])
  })

  it("ignores malformed session data", async () => {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([{ id: "incomplete" }])
    )

    const store = await import("./preview-store")
    expect(store.getSnapshot()).toEqual([])
  })
})
