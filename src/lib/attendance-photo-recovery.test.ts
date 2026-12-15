// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"

import {
  loadPendingAttendanceMetadata,
  savePendingAttendanceMetadata,
} from "./attendance-photo-recovery"

const identity = { userId: 7, tenantId: 2, employeeId: 17 }
const key = "e7b4e8f7-9c4b-4a2a-9ca4-0cb0cd4d8263"

afterEach(() => {
  window.localStorage.clear()
})

describe("attendance photo recovery metadata", () => {
  it("persists and loads valid cross-outlet check-in metadata", () => {
    savePendingAttendanceMetadata({
      ...identity,
      key,
      operation: "check_in",
      outletId: 8,
      crossOutletReason: "lainnya",
      crossOutletNote: "Ganti shift barista",
      savedAt: 1700000000000,
    })

    expect(loadPendingAttendanceMetadata(identity)).toEqual({
      ...identity,
      key,
      operation: "check_in",
      outletId: 8,
      crossOutletReason: "lainnya",
      crossOutletNote: "Ganti shift barista",
      savedAt: 1700000000000,
    })
  })

  it.each([
    { operation: "check_out", crossOutletReason: "bantu_outlet" },
    { operation: "check_in", crossOutletReason: "invalid_reason" },
    { operation: "check_in", crossOutletReason: "lainnya" },
    {
      operation: "check_in",
      crossOutletReason: "lainnya",
      crossOutletNote: "   ",
    },
    {
      operation: "check_in",
      crossOutletReason: "lainnya",
      crossOutletNote: "a".repeat(201),
    },
    { operation: "check_in", crossOutletNote: "orphan note" },
  ])("rejects tampered cross-outlet metadata (%j)", (badFields) => {
    window.localStorage.setItem(
      `hadirinaja.attendance.pending.v2.${identity.userId}.${identity.tenantId}.${identity.employeeId}`,
      JSON.stringify({
        ...identity,
        key,
        outletId: 8,
        savedAt: 1700000000000,
        ...badFields,
      })
    )

    expect(() => loadPendingAttendanceMetadata(identity)).toThrow(
      "Status operasi tersimpan tidak valid; presensi diblokir."
    )
  })
})
