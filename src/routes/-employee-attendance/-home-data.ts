import { ApiError, apiRequest } from "@/lib/api"
import type { AttendancePhotoIdentity } from "@/lib/attendance-photo-recovery"
import {
  attendanceDurationMinutes,
  formatAttendanceDuration,
} from "@/lib/attendance-presentation"
import { revalidate } from "@/lib/backoffice/swr-cache"
import type {
  AttendanceHome,
  AttendanceOperation,
  AttendanceReady,
  AttendanceReceipt,
  AttendanceState,
  CheckoutDestination,
  CheckoutSelection,
  OperationResult,
  PendingOperation,
} from "./-types"

/** Page-data cache keys; cleared on logout, expiry and tenant switch. */
export const ATTENDANCE_HOME_KEY = "employee:attendance:home"
export const ATTENDANCE_REQUESTS_KEY = "employee:attendance:requests"

/** Well above the 30 s request timeout: a pending op older than this whose
 * key is unknown to the server can never be confirmed there. */
export const PENDING_DISCARD_AFTER_MS = 2 * 60 * 1000
export const PENDING_DISCARD_NOTICE =
  "Absen sebelumnya tidak sampai ke sistem, jadi tidak tercatat. Silakan absen lagi bila perlu."
export const PENDING_RESEND_COPY =
  "Catatan absen belum masuk ke sistem. Pastikan sinyal bagus, lalu tekan Periksa lalu kirim ulang."
export const PENDING_NOT_FOUND_COPY =
  "Belum ada catatan di sistem. Tunggu sebentar lalu periksa status lagi."

export async function loadDefaultAttendanceHome(): Promise<AttendanceHome> {
  return revalidate(ATTENDANCE_HOME_KEY, () => loadAttendanceHome(), {
    force: true,
  })
}

export function attendanceReceiptFrom(
  result: OperationResult,
  operation: AttendanceOperation
): AttendanceReceipt {
  const recordedAt =
    result.event?.recorded_at ??
    (operation === "check_in"
      ? result.session?.check_in_at
      : result.session?.check_out_at) ??
    result.server_time
  return {
    operation,
    time: formatLocalClockTime(recordedAt ?? null, result.session?.timezone),
    totalDuration:
      operation === "check_out" &&
      result.session?.check_in_at &&
      result.session.check_out_at
        ? (() => {
            const minutes = attendanceDurationMinutes(
              result.session.check_in_at,
              result.session.check_out_at
            )
            return minutes === null ? null : formatAttendanceDuration(minutes)
          })()
        : null,
  }
}

export function formatLocalClockTime(
  value: string | null,
  timezone: string | null | undefined
): string | null {
  if (!value) return null
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hourCycle: "h23",
      minute: "2-digit",
      timeZone: timezone || undefined,
    }).formatToParts(new Date(value))
    const hour = parts.find((part) => part.type === "hour")?.value
    const minute = parts.find((part) => part.type === "minute")?.value
    return hour && minute ? `${hour}.${minute}` : null
  } catch {
    return null
  }
}

export function eligibleCheckoutDestination(
  state: AttendanceState,
  employeeId: number,
  sessionId: number,
  outletId: number
): CheckoutDestination | null {
  if (!state.employee || state.employee.id !== employeeId) return null
  const destination = state.checkout_destination
  if (
    state.active_session?.id !== sessionId ||
    destination?.id !== outletId ||
    !destination.mode_allowed ||
    !destination.personal_location.geofence_configured
  )
    return null
  return destination
}

export async function loadAttendanceHome(
  outletId?: number,
  checkout = false
): Promise<AttendanceHome> {
  const query = outletId
    ? `?${checkout ? "checkout_outlet_id" : "outlet_id"}=${outletId}`
    : ""
  const attendance = await apiRequest<AttendanceState>(`/attendance/me${query}`)
  if (!attendance.employee) {
    return {
      attendance,
      selectedOutletId: "",
      selectableOutlets: [],
      crossOutletTargets: [],
      checkoutDestinations: [],
    }
  }
  if (attendance.active_session) {
    const activeSessionId = attendance.active_session.id
    if (checkout && outletId !== undefined) {
      const destination = eligibleCheckoutDestination(
        attendance,
        attendance.employee.id,
        activeSessionId,
        outletId
      )
      return {
        attendance,
        selectedOutletId: destination ? String(destination.id) : "",
        selectableOutlets: attendance.outlets,
        crossOutletTargets: [],
        checkoutDestinations: destination ? [destination] : [],
      }
    }

    const candidateOutlets =
      attendance.checkout_destination &&
      !attendance.outlets.some(
        (outlet) => outlet.id === attendance.checkout_destination?.id
      )
        ? [
            ...attendance.outlets,
            {
              id: attendance.checkout_destination.id,
              name: attendance.checkout_destination.name,
            },
          ]
        : attendance.outlets
    const previews = await Promise.all(
      candidateOutlets.map(async (outlet) => {
        if (attendance.checkout_destination?.id === outlet.id) {
          return { outlet, state: attendance }
        }
        try {
          return {
            outlet,
            state: await apiRequest<AttendanceState>(
              `/attendance/me?checkout_outlet_id=${outlet.id}`
            ),
          }
        } catch (caught) {
          if (caught instanceof ApiError && caught.status === 403) {
            return { outlet, state: null }
          }
          throw caught
        }
      })
    )
    const changed = previews.find(
      ({ state }) =>
        state &&
        (!state.employee ||
          state.employee.id !== attendance.employee.id ||
          state.active_session?.id !== activeSessionId)
    )
    if (changed?.state) {
      return {
        attendance: changed.state,
        selectedOutletId: "",
        selectableOutlets: changed.state.employee ? changed.state.outlets : [],
        crossOutletTargets: [],
        checkoutDestinations: [],
      }
    }
    const checkoutDestinations = previews.flatMap(({ outlet, state }) => {
      const destination = state
        ? eligibleCheckoutDestination(
            state,
            attendance.employee.id,
            activeSessionId,
            outlet.id
          )
        : null
      return destination ? [destination] : []
    })
    return {
      attendance,
      selectedOutletId: "",
      selectableOutlets: attendance.outlets,
      crossOutletTargets: [],
      checkoutDestinations,
    }
  }
  const previews = await Promise.all(
    attendance.outlets.map((outlet) =>
      outlet.id === attendance.selected_outlet_id
        ? attendance
        : apiRequest<AttendanceState>(`/attendance/me?outlet_id=${outlet.id}`)
    )
  )
  const changed = previews.find(
    (preview) =>
      !preview.employee ||
      preview.employee.id !== attendance.employee.id ||
      preview.active_session
  )
  if (changed) {
    return {
      attendance: changed,
      selectedOutletId: "",
      selectableOutlets: changed.employee ? changed.outlets : [],
      crossOutletTargets: [],
      checkoutDestinations: [],
    }
  }
  const eligible = previews.filter(
    (preview): preview is AttendanceReady =>
      preview.employee !== null &&
      preview.employee.id === attendance.employee.id &&
      !preview.active_session &&
      preview.allowed_next_operation === "check_in"
  )
  const scheduled = eligible.filter(
    (preview) =>
      preview.schedule?.status === "scheduled" &&
      preview.schedule.outlet?.id === preview.selected_outlet_id &&
      !preview.schedule.conflicts.includes("contradictory_schedule_rules")
  )
  const chosen = outletId
    ? eligible.find((preview) => preview.selected_outlet_id === outletId)
    : eligible.length === 1
      ? eligible[0]
      : scheduled.length === 1
        ? scheduled[0]
        : undefined
  return {
    attendance: chosen ?? attendance,
    selectedOutletId: chosen?.selected_outlet_id
      ? String(chosen.selected_outlet_id)
      : "",
    selectableOutlets: attendance.outlets.filter((outlet) =>
      eligible.some((preview) => preview.selected_outlet_id === outlet.id)
    ),
    crossOutletTargets:
      chosen?.cross_outlet_targets ?? attendance.cross_outlet_targets ?? [],
    checkoutDestinations: [],
  }
}

export function checkoutSelectionFor(
  operation: PendingOperation
): CheckoutSelection | undefined {
  if (operation.operation !== "check_out") return undefined
  return {
    outletId:
      operation.checkoutSessionId === undefined ? null : operation.outletId,
    sessionId: operation.checkoutSessionId ?? null,
    employeeId: operation.employeeId,
  }
}

export function samePhotoIdentity(
  left: AttendancePhotoIdentity,
  right: AttendancePhotoIdentity
): boolean {
  return (
    left.userId === right.userId &&
    left.tenantId === right.tenantId &&
    left.employeeId === right.employeeId
  )
}
