import { describe, expect, it } from "vitest"
import { type DeriveAttendanceViewInput, deriveAttendanceView } from "./-derive"
import { PENDING_DISCARD_AFTER_MS } from "./-home-data"
import type { AttendanceReady, CheckoutDestination } from "./-types"

const now = new Date("2026-12-23T02:00:00.000Z")
const outletPolicy = {
  required: true,
  geofence_configured: true,
  latitude: -6.2607,
  longitude: 106.8135,
  radius_meters: 50,
  max_accuracy_meters: 50,
}

const checkoutDestination: CheckoutDestination = {
  id: 1,
  name: "Kopi Senja Kemang",
  timezone: "Asia/Jakarta",
  mode_allowed: true,
  personal_location: outletPolicy,
}

const baseReady: AttendanceReady = {
  eligibility: { status: "eligible" },
  require_personal_photo: true,
  server_time: now.toISOString(),
  employee: { id: 101, name: "Siti Rahmawati" },
  outlets: [{ id: 1, name: "Kopi Senja Kemang" }],
  selected_outlet_id: 1,
  cross_outlet_targets: [{ id: 2, name: "Kopi Senja Tebet" }],
  cross_outlet_target: null,
  schedule: {
    work_date: "2026-12-23",
    status: "scheduled",
    outlet: { id: 1, name: "Kopi Senja Kemang" },
    timezone: "Asia/Jakarta",
    shift: { name: "Shift Pagi", start_time: "08:00", end_time: "16:00" },
    scheduled_start: "2026-12-23T08:00:00+07:00",
    scheduled_end: "2026-12-23T16:00:00+07:00",
    outlet_operating: true,
    conflicts: [],
  },
  active_session: null,
  allowed_next_operation: "check_in",
  personal_location: outletPolicy,
  checkout_destination: null,
  effective_attendance: [],
  recent_history: [],
}

function makeInput(
  overrides: Partial<DeriveAttendanceViewInput> = {}
): DeriveAttendanceViewInput {
  return {
    attendance: baseReady,
    requestSummary: [],
    photoIdentity: { userId: 2, tenantId: 1, employeeId: 101 },
    selectableOutlets: baseReady.outlets,
    selectedOutletId: "1",
    checkoutDestinations: [],
    crossOutletTarget: null,
    crossOutletReason: null,
    crossOutletNote: "",
    currentLocation: null,
    locating: false,
    pending: null,
    loading: false,
    busy: false,
    stateFresh: true,
    photoStorageReady: true,
    identityChangeInProgress: false,
    presentationNow: now,
    cameraOpen: false,
    cameraMode: "capture",
    cameraError: "",
    cameraReady: false,
    photoBlob: null,
    verificationStage: "location",
    draft: null,
    nowMs: now.valueOf(),
    ...overrides,
  }
}

describe("deriveAttendanceView", () => {
  it("derives ready check-in state", () => {
    const view = deriveAttendanceView(makeInput())
    expect(view.homeDisplayState).toBe("not-checked-in")
    expect(view.canCheckIn).toBe(true)
    expect(view.canCheckOut).toBe(false)
    expect(view.actionsUnavailable).toBe(false)
    expect(view.pendingDiscardableByAge).toBe(false)
    expect(view.attendanceOutletContext.selectedOutletName).toBe(
      "Kopi Senja Kemang"
    )
  })

  it("derives active check-out state and unresolved previous session", () => {
    const view = deriveAttendanceView(
      makeInput({
        attendance: {
          ...baseReady,
          active_session: {
            id: 501,
            status: "active",
            work_date: "2026-12-22",
            timezone: "Asia/Jakarta",
            check_in_at: "2026-12-23T01:00:00Z",
            check_out_at: null,
            outlet: { id: 1, name: "Kopi Senja Kemang" },
            review_indicators: ["missing_checkout"],
          },
          allowed_next_operation: null,
          checkout_destination: checkoutDestination,
        },
        checkoutDestinations: [checkoutDestination],
      })
    )
    expect(view.homeDisplayState).toBe("working")
    expect(view.canCheckIn).toBe(false)
    expect(view.canCheckOut).toBe(true)
    expect(view.unresolvedSession?.id).toBe(501)
    expect(view.homeCheckInTime).toBe("08.00")
  })

  it("derives cross-outlet validation for missing, long, and valid notes", () => {
    const baseCross = {
      cameraOpen: true,
      verificationStage: "photo" as const,
      cameraMode: "preview" as const,
      photoBlob: new Blob(["ok"], { type: "image/jpeg" }),
      crossOutletTarget: {
        ...checkoutDestination,
        id: 2,
        name: "Kopi Senja Tebet",
      },
      draft: {
        operation: "check_in" as const,
        crossOutlet: true,
        userId: 2,
        tenantId: 1,
        employeeId: 101,
        outletId: 2,
        outletName: "Kopi Senja Tebet",
        location: {
          status: "provided" as const,
          latitude: -6.2607,
          longitude: 106.8135,
          accuracy_meters: 12,
        },
      },
    }

    const noReason = deriveAttendanceView(
      makeInput({ ...baseCross, crossOutletReason: null })
    )
    expect(noReason.canSubmitVerification).toBe(false)
    expect(noReason.verificationSubmitLabel).toBe("Pilih alasan")

    const emptyNote = deriveAttendanceView(
      makeInput({
        ...baseCross,
        crossOutletReason: "lainnya",
        crossOutletNote: "   ",
      })
    )
    expect(emptyNote.crossOutletNoteMissing).toBe(true)
    expect(emptyNote.canSubmitVerification).toBe(false)
    expect(emptyNote.verificationSubmitLabel).toBe("Isi catatan alasan")

    const longNote = deriveAttendanceView(
      makeInput({
        ...baseCross,
        crossOutletReason: "lainnya",
        crossOutletNote: "a".repeat(201),
      })
    )
    expect(longNote.crossOutletNoteTooLong).toBe(true)
    expect(longNote.canSubmitVerification).toBe(false)
    expect(longNote.verificationSubmitLabel).toBe(
      "Catatan maksimal 200 karakter"
    )

    const valid = deriveAttendanceView(
      makeInput({
        ...baseCross,
        crossOutletReason: "lainnya",
        crossOutletNote: "Menggantikan shift rekan",
      })
    )
    expect(valid.crossOutletNoteMissing).toBe(false)
    expect(valid.crossOutletNoteTooLong).toBe(false)
    expect(valid.canSubmitVerification).toBe(true)
    expect(valid.verificationSubmitLabel).toBe("Kirim absen masuk")
  })

  it("derives unlinked employee identity state", () => {
    const view = deriveAttendanceView(
      makeInput({
        attendance: {
          eligibility: { status: "employee_link_required" },
          employee: null,
        },
        photoIdentity: null,
        selectedOutletId: "",
      })
    )
    expect(view.readyAttendance).toBeNull()
    expect(view.identityCopy?.title).toBeTruthy()
    expect(view.homeDisplayState).toBe("unavailable")
    expect(view.canCheckIn).toBe(false)
    expect(view.canCheckOut).toBe(false)
  })

  it("marks old pending operation discardable at the exact age threshold", () => {
    const pendingBase = {
      key: "pending-key",
      operation: "check_in" as const,
      userId: 2,
      tenantId: 1,
      employeeId: 101,
      outletId: 1,
      location: null,
      needsRecovery: false,
    }

    const fresh = deriveAttendanceView(
      makeInput({
        pending: {
          ...pendingBase,
          savedAt: now.valueOf() - PENDING_DISCARD_AFTER_MS + 1,
        },
      })
    )
    expect(fresh.pendingDiscardableByAge).toBe(false)
    expect(fresh.actionsUnavailable).toBe(true)

    const stale = deriveAttendanceView(
      makeInput({
        pending: {
          ...pendingBase,
          savedAt: now.valueOf() - PENDING_DISCARD_AFTER_MS,
        },
      })
    )
    expect(stale.pendingDiscardableByAge).toBe(true)
    expect(stale.verificationSubmitLabel).toBe("Memeriksa status")
  })
})
