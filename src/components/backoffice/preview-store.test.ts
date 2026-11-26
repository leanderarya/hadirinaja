// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest"
import type {
  PreviewActivityEvent,
  PreviewCorrection,
  PreviewEmailChangeLink,
} from "./preview-store"

const STORAGE_KEY = "hadirinaja:backoffice-preview-corrections:v1"
const EMAIL_CHANGE_LINKS_KEY =
  "hadirinaja:backoffice-preview-email-change-links:v1"
const ACTIVITY_KEY = "hadirinaja:backoffice-preview-activity:v1"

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
  window.localStorage.removeItem(EMAIL_CHANGE_LINKS_KEY)
  window.localStorage.removeItem(ACTIVITY_KEY)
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

  it("shares email-change links and activity across tabs", async () => {
    const link: PreviewEmailChangeLink = {
      token: "a".repeat(64),
      employeeId: "emp-04",
      employeeName: "Karyawan Contoh 04",
      currentEmail: "karyawan04@contoh.id",
      outletId: "utara",
      outletName: "Outlet Utara",
      expiresAt: "2026-11-27T01:40:00.000Z",
      status: "active",
    }
    const activity: PreviewActivityEvent = {
      id: "email-link-created:fixture",
      type: "email-link-created",
      occurredAt: "2026-11-26T10:00:00.000Z",
      actorName: "Pemilik Contoh",
      employeeId: link.employeeId,
      employeeName: link.employeeName,
      outletId: link.outletId,
      outletName: link.outletName,
    }
    const firstTab = await import("./preview-store")
    firstTab.upsertEmailChangeLink(link)
    firstTab.upsertPreviewActivityEvent(activity)

    expect(window.localStorage.getItem(EMAIL_CHANGE_LINKS_KEY)).toContain(
      link.token
    )
    expect(window.localStorage.getItem(ACTIVITY_KEY)).toContain(activity.id)

    vi.resetModules()
    const secondTab = await import("./preview-store")
    expect(secondTab.getEmailChangeLink(link.token)).toEqual(link)
    expect(secondTab.getActivityEvents()).toEqual([activity])

    const usedLink = {
      ...link,
      status: "used" as const,
      updatedEmail: "new@example.com",
    }
    window.localStorage.setItem(
      EMAIL_CHANGE_LINKS_KEY,
      JSON.stringify([usedLink])
    )
    const storageEvent = new StorageEvent("storage", {
      key: EMAIL_CHANGE_LINKS_KEY,
      newValue: JSON.stringify([usedLink]),
      storageArea: window.localStorage,
    })
    window.dispatchEvent(storageEvent)

    expect(secondTab.getEmailChangeLink(link.token)).toEqual(usedLink)
  })
})
