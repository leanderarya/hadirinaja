import { describe, expect, it } from "vitest"

import {
  activityKindFor,
  mapAuditEntry,
  mapKioskRow,
  sevenDayRange,
  summarizeRoles,
  wibDate,
} from "./lainnya-api"

describe("Lainnya API adapter", () => {
  it("maps audit source and action to a product activity kind", () => {
    expect(activityKindFor("approval_request", "approval.request.leave")).toBe(
      "persetujuan"
    )
    expect(
      activityKindFor("approval_decision", "approval.decision.approve")
    ).toBe("persetujuan")
    expect(
      activityKindFor("attendance_finalization", "attendance.finalized")
    ).toBe("persetujuan")
    expect(activityKindFor("schedule_change", "schedule.update")).toBe("outlet")
    expect(
      activityKindFor("employee_assignment", "employee.assignment.add")
    ).toBe("karyawan")
    expect(
      activityKindFor("management_change", "attendance_session.corrected")
    ).toBe("koreksi")
    expect(activityKindFor("management_change", "user.role_changed")).toBe(
      "karyawan"
    )
    expect(
      activityKindFor("management_change", "management.tenant.updated")
    ).toBe("karyawan")
    expect(activityKindFor("attendance_event", "attendance.check_in")).toBe(
      "presensi"
    )
    expect(activityKindFor("report_export", "report.export.csv")).toBe(
      "lainnya"
    )
    expect(activityKindFor("something_new", "x")).toBe("lainnya")
  })

  it("maps an audit row and normalises empty change values", () => {
    const entry = mapAuditEntry({
      source_type: "management_change",
      source_id: 901,
      occurred_at: "2026-11-26T10:00:00Z",
      actor_user_id: 1,
      actor_name: "Pemilik Contoh",
      employee_id: 3,
      employee_name: "Karyawan Contoh 03",
      outlet_id: 1,
      outlet_name: "Outlet Utara",
      action:
        "management.attendance_correction.owner_administrative_correction_applied",
      summary:
        "Perubahan attendance correction: owner_administrative_correction_applied",
      reason: null,
      resource_type: "attendance_session",
      resource_id: 901,
      changes: [{ field: "Absen keluar", before: null, after: "17.00" }],
    })

    expect(entry.kind).toBe("koreksi")
    expect(entry.changes).toEqual([
      { field: "Absen keluar", before: "—", after: "17.00" },
    ])
    expect(entry.details).toBeNull()
    // The adapter replaces the raw backend summary with a human label.
    expect(entry.summary).toBe("Koreksi presensi oleh Owner diterapkan")
  })

  it("labels a raw audit summary instead of echoing backend enums", () => {
    const entry = mapAuditEntry({
      source_type: "report_export",
      source_id: 44,
      occurred_at: "2026-11-26 10:00:00",
      actor_user_id: 1,
      actor_name: "Pemilik Contoh",
      employee_id: null,
      employee_name: null,
      outlet_id: null,
      outlet_name: null,
      action: "report.export.attendance_detail_csv",
      summary: "Ekspor CSV attendance_detail_csv (180 baris)",
      reason: null,
      resource_type: "attendance_detail_csv",
      resource_id: 44,
      context: { report_type: "attendance_detail_csv", row_count: 180 },
    })

    expect(entry.summary).toBe("Ekspor CSV rekap · 180 baris")
    expect(entry.source_type).toBe("report_export")
    expect(entry.summary).not.toMatch(/attendance_detail_csv/)
  })

  it("counts owner, supervisor and employee profiles from access data", () => {
    expect(
      summarizeRoles({
        members: [
          { roles: ["owner"] },
          { roles: ["supervisor"] },
          { roles: ["employee"] },
          { roles: ["employee"] },
        ],
        employees: [{ id: 1 }, { id: 2 }, { id: 3 }],
      })
    ).toEqual({ owner: 1, supervisor: 1, employee: 3 })
  })

  it("maps a kiosk device to the card row shape", () => {
    expect(
      mapKioskRow({
        id: 9,
        name: "Kiosk A",
        outlet_id: 1,
        outlet_name: "Outlet Utara",
        paired_at: "2026-11-01T00:00:00Z",
        credential_expires_at: null,
        last_seen_at: null,
        revoked_at: null,
      })
    ).toEqual({
      id: 9,
      name: "Kiosk A",
      outletId: 1,
      outletName: "Outlet Utara",
      pairedAt: "2026-11-01T00:00:00Z",
      lastSeenAt: null,
      expiresAt: null,
      revokedAt: null,
    })
  })

  it("reads the WIB calendar and the inclusive seven-day range", () => {
    // 23:30 UTC on 25 Nov is already 06:30 WIB on 26 Nov.
    expect(wibDate("2026-11-25T23:30:00Z")).toBe("2026-11-26")
    expect(sevenDayRange(new Date("2026-11-26T02:00:00Z"))).toEqual({
      from: "2026-11-20",
      to: "2026-11-26",
    })
  })
})
