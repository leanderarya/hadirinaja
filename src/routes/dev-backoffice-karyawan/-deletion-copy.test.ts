import { describe, expect, it } from "vitest"

import { blockerCounts, blockerNoun, blockerSentence } from "./-deletion-copy"

describe("blockerNoun", () => {
  it("maps the known backend blocker tables to Indonesian nouns", () => {
    expect(blockerNoun("attendance_events.employee_id")).toBe(
      "catatan presensi"
    )
    expect(blockerNoun("attendance_records.employee_id")).toBe(
      "catatan presensi"
    )
    expect(blockerNoun("management_change_events.subject")).toBe(
      "riwayat perubahan"
    )
    expect(blockerNoun("tenant_access_invitations.recipient")).toBe("undangan")
    expect(blockerNoun("employee_outlet_assignments.employee_id")).toBe(
      "riwayat penempatan"
    )
    // Specific wins: shift_change_requests is schedule/shift before a request.
    expect(blockerNoun("shift_change_requests.subject_id")).toBe(
      "jadwal atau pergantian shift"
    )
    expect(blockerNoun("schedule_entries.target_entry_id")).toBe(
      "jadwal atau pergantian shift"
    )
    expect(blockerNoun("approval_requests.subject_id")).toBe("pengajuan")
  })

  it("falls back to a generic noun for unknown tables", () => {
    expect(blockerNoun("future_table.future_column")).toBe("data terkait")
  })
})

describe("blockerCounts", () => {
  it("aggregates references that share a label", () => {
    expect(
      blockerCounts({
        "attendance_events.employee_id": 140,
        "management_change_events.subject": 3,
        "attendance_evidence.attendance_event_id": 2,
      })
    ).toEqual([
      { count: 142, label: "catatan presensi" },
      { count: 3, label: "riwayat perubahan" },
    ])
  })
})

describe("blockerSentence", () => {
  it("names the employee, the counts and the alternatives", () => {
    expect(
      blockerSentence("QA Budi", {
        "attendance_events.employee_id": 142,
        "management_change_events.subject": 3,
      })
    ).toBe(
      "QA Budi masih punya 142 catatan presensi dan 3 riwayat perubahan, jadi tidak bisa dihapus permanen. Gunakan Nonaktifkan akses atau Cabut akses; riwayatnya tetap aman."
    )
  })

  it("lists three blockers with commas and dan", () => {
    const sentence = blockerSentence("QA Budi", {
      "attendance_events.employee_id": 1,
      "management_change_events.subject": 2,
      "tenant_access_invitations.recipient": 3,
    })
    expect(sentence).toContain(
      "1 catatan presensi, 2 riwayat perubahan dan 3 undangan"
    )
  })

  it("stays readable without blockers", () => {
    expect(blockerSentence("QA Budi", {})).toBe(
      "QA Budi tidak bisa dihapus permanen. Gunakan Nonaktifkan akses atau Cabut akses; riwayatnya tetap aman."
    )
  })
})
