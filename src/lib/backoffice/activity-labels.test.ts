import { describe, expect, it } from "vitest"

import {
  activityLabel,
  detailFieldLabel,
  detailValueLabel,
  labelDate,
  labelRange,
  readable,
} from "./activity-labels"

describe("activityLabel", () => {
  it("names an email-change link event in Indonesian", () => {
    expect(
      activityLabel({
        source_type: "management_change",
        action: "management.membership.email_change_link_issued",
        context: {
          subject_type: "membership",
          subject_action: "email_change_link_issued",
        },
      })
    ).toBe("Tautan ubah email dibuat")
  })

  it("labels an access invitation as 'Undangan dibuat'", () => {
    expect(
      activityLabel({
        source_type: "management_change",
        action: "management.access_invitation.created",
        context: {
          subject_type: "access_invitation",
          subject_action: "created",
        },
      })
    ).toBe("Undangan dibuat")
  })

  it("labels organization creation and rename events", () => {
    expect(
      activityLabel({
        source_type: "management_change",
        action: "management.tenant.created",
        context: { subject_type: "tenant", subject_action: "created" },
      })
    ).toBe("Organisasi dibuat")
    expect(
      activityLabel({
        source_type: "management_change",
        action: "management.tenant.updated",
        context: { subject_type: "tenant", subject_action: "updated" },
      })
    ).toBe("Nama organisasi diubah")
  })

  it("labels a CSV export with its Indonesian report name", () => {
    expect(
      activityLabel({
        source_type: "report_export",
        action: "report.export.attendance_detail_csv",
        resource_type: "attendance_detail_csv",
        context: { report_type: "attendance_detail_csv", row_count: 180 },
      })
    ).toBe("Ekspor CSV rekap · 180 baris")
  })

  it("labels a pending attendance-correction request", () => {
    expect(
      activityLabel({
        source_type: "approval_request",
        action: "approval.request.attendance_correction",
        context: { request_type: "attendance_correction", status: "pending" },
      })
    ).toBe("Pengajuan koreksi presensi (menunggu)")
  })

  it("labels a primary placement with readable dates and 'seterusnya'", () => {
    expect(
      activityLabel({
        source_type: "employee_assignment",
        action: "employee.assignment.primary",
        context: {
          assignment_type: "primary",
          effective_from: "2026-01-01",
          effective_until: "9999-12-31",
        },
      })
    ).toBe("Penempatan utama · 1 Jan 2026 – seterusnya")
  })

  it("labels an attendance event by direction", () => {
    expect(
      activityLabel({
        source_type: "attendance_event",
        action: "attendance.check_in",
        context: { event_type: "check_in", origin: "personal" },
      })
    ).toBe("Presensi masuk tercatat")
    expect(
      activityLabel({
        source_type: "attendance_event",
        action: "attendance.check_out",
        context: { event_type: "check_out", origin: "kiosk" },
      })
    ).toBe("Presensi keluar tercatat")
  })

  it("never leaks snake_case for an unknown enum", () => {
    const fallback = activityLabel({
      source_type: "management_change",
      action: "management.membership.something_brand_new",
      context: {
        subject_type: "membership",
        subject_action: "something_brand_new",
      },
    })
    expect(fallback).not.toMatch(/_/)
    expect(fallback).toBe("Akses karyawan Something brand new")
  })

  it("falls back to a readable phrase for an unknown source", () => {
    const fallback = activityLabel({
      source_type: "mystery_source",
      action: "brand_new_thing",
    })
    expect(fallback).not.toMatch(/_/)
    expect(fallback).toBe("Brand new thing")
  })
})

describe("date labels", () => {
  it("formats a calendar date as '1 Jan 2026'", () => {
    expect(labelDate("2026-01-01")).toBe("1 Jan 2026")
    expect(labelDate("2026-12-31")).toBe("31 Des 2026")
    expect(labelDate(null)).toBe("—")
  })

  it("renders the open-ended sentinel as 'seterusnya'", () => {
    expect(labelRange("2026-01-01", "9999-12-31")).toBe(
      "1 Jan 2026 – seterusnya"
    )
    expect(labelRange("2026-01-01", "2026-03-31")).toBe(
      "1 Jan 2026 – 31 Mar 2026"
    )
  })

  it("turns snake_case into a readable sentence fragment", () => {
    expect(readable("attendance_mode")).toBe("Attendance mode")
  })
})

describe("detail labels", () => {
  it("maps raw detail keys to Indonesian field names", () => {
    expect(detailFieldLabel("subject_type")).toBe("Jenis data")
    expect(detailFieldLabel("occurred_at")).toBe("Waktu")
    expect(detailFieldLabel("changed_fields")).toBe("Data yang berubah")
    // Unknown keys still render readably, never raw snake_case.
    expect(detailFieldLabel("brand_new_field")).toBe("Brand new field")
  })

  it("maps enum values to Indonesian", () => {
    expect(detailValueLabel("event_type", "check_in")).toBe("Masuk")
    expect(detailValueLabel("status", "pending")).toBe("menunggu")
    expect(detailValueLabel("assignment_type", "primary")).toBe("Utama")
    expect(detailValueLabel("status", "unmapped")).toBe("unmapped")
  })
})

describe("detailValueLabel", () => {
  it("names management actions in Indonesian", () => {
    expect(detailValueLabel("action", "email_change_link_issued")).toBe(
      "Tautan ubah email dibuat"
    )
    expect(detailValueLabel("action", "revoked")).toBe("Dicabut")
  })

  it("never returns a raw snake_case identifier, but keeps free text", () => {
    expect(detailValueLabel("whatever", "some_unknown_value")).toBe(
      "Some unknown value"
    )
    expect(detailValueLabel("reason", "QA geofence Cabang.")).toBe(
      "QA geofence Cabang."
    )
  })
})
