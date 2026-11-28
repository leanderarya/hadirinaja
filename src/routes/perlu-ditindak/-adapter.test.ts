import { describe, expect, it } from "vitest"
import type { ApprovalApiRow } from "./-adapter"
import {
  adaptApprovalRow,
  adaptApprovals,
  adaptDayContext,
  ageLabel,
  caseTitle,
  caseTypeOf,
  clock,
  employeeHistoryWithin,
  matchesFilters,
  matchesType,
  needsFinalization,
  stageItems,
  stageOf,
  suggestedOutcome,
  summarizeStages,
  wibDate,
  wibToday,
} from "./-adapter"

const TODAY = "2026-11-28"

function row(overrides: Partial<ApprovalApiRow> = {}): ApprovalApiRow {
  return {
    id: 204,
    type: "attendance_correction",
    status: "pending",
    reversed: false,
    employee: { id: 7, name: "Karyawan Contoh 07" },
    outlet: { id: 3, name: "Outlet Utara" },
    requester_user_id: 11,
    work_date: "2026-11-24",
    starts_on: null,
    ends_on: null,
    reason: "Lupa absen keluar.",
    details: {},
    case_type: null,
    source: "supervisor_correction",
    finalized: false,
    finalization: null,
    classification: "routine",
    correction: {
      original_values: {
        check_in_at: "2026-11-24T01:12:00Z",
        check_out_at: null,
      },
      proposed_values: {
        check_in_at: "2026-11-24T01:12:00Z",
        check_out_at: "2026-11-24T10:06:00Z",
      },
    },
    can_decide: true,
    eligibility_reason: null,
    decision_history: [],
    ...overrides,
  }
}

describe("clock", () => {
  it("formats UTC instants as WIB HH.MM", () => {
    expect(clock("2026-11-24T01:12:00Z")).toBe("08.12")
    expect(clock("2026-11-24T10:06:00Z")).toBe("17.06")
    expect(clock("2026-11-24T17:30:00Z")).toBe("00.30")
  })

  it("returns an em dash for missing or unparsable values", () => {
    expect(clock(null)).toBe("—")
    expect(clock(undefined)).toBe("—")
    expect(clock("not-a-date")).toBe("—")
  })
})

describe("wibDate", () => {
  it("uses the WIB calendar, not UTC", () => {
    // 18.30 UTC is already the next WIB day.
    expect(wibDate("2026-11-24T18:30:00Z")).toBe("2026-11-25")
    expect(wibDate(null)).toBeNull()
  })

  it("derives today from the injected instant", () => {
    expect(wibToday(new Date("2026-11-28T03:00:00Z"))).toBe("2026-11-28")
  })
})

describe("ageLabel", () => {
  it("counts whole days backwards from the work date", () => {
    expect(ageLabel("2026-11-28", TODAY)).toBe("Hari ini")
    expect(ageLabel("2026-11-27", TODAY)).toBe("1 hari lalu")
    expect(ageLabel("2026-11-24", TODAY)).toBe("4 hari lalu")
  })

  it("handles a future work date and a missing one", () => {
    expect(ageLabel("2026-11-30", TODAY)).toBe("2 hari lagi")
    expect(ageLabel(null, TODAY)).toBe("—")
  })
})

describe("caseTypeOf / caseTitle", () => {
  it("maps backend types to the queue chips", () => {
    expect(caseTypeOf(row())).toBe("correction")
    expect(caseTypeOf(row({ type: "leave" }))).toBe("leave")
    expect(caseTypeOf(row({ type: "overtime" }))).toBe("overtime")
    expect(
      caseTypeOf(
        row({ type: "attendance_review", case_type: "missing_checkout" })
      )
    ).toBe("missing")
    expect(
      caseTypeOf(
        row({ type: "attendance_review", case_type: "potential_absence" })
      )
    ).toBe("conflict")
  })

  it("names the case from type and case_type", () => {
    expect(caseTitle(row())).toBe("Koreksi presensi keluar")
    expect(
      caseTitle(
        row({
          type: "attendance_correction",
          correction: {
            original_values: { check_in_at: "2026-11-24T01:12:00Z" },
            proposed_values: { check_in_at: "2026-11-24T01:02:00Z" },
          },
        })
      )
    ).toBe("Koreksi presensi masuk")
    expect(
      caseTitle(row({ type: "leave", details: { category: "sick" } }))
    ).toBe("Permintaan sakit")
    expect(
      caseTitle(
        row({ type: "attendance_review", case_type: "missing_checkout" })
      )
    ).toBe("Lupa presensi keluar")
  })
})

describe("stageOf", () => {
  it("puts pending rows in Perlu keputusan", () => {
    expect(stageOf(row())).toBe("decision")
  })

  it("waits for finalization on an approved, unfinalized attendance case", () => {
    expect(stageOf(row({ status: "approved" }))).toBe("finalization")
    expect(
      stageOf(row({ status: "approved", type: "attendance_review" }))
    ).toBe("finalization")
  })

  it("treats a finalized, rejected, reversed or decided-leave row as history", () => {
    expect(stageOf(row({ status: "approved", finalized: true }))).toBe(
      "history"
    )
    expect(stageOf(row({ status: "approved", reversed: true }))).toBe("history")
    expect(stageOf(row({ status: "rejected" }))).toBe("history")
    expect(stageOf(row({ status: "cancelled" }))).toBe("history")
    // Leave and overtime approvals have no per-day finalization of their own.
    expect(stageOf(row({ status: "approved", type: "leave" }))).toBe("history")
    expect(stageOf(row({ status: "approved", type: "overtime" }))).toBe(
      "history"
    )
  })
})

describe("adaptApprovalRow", () => {
  it("maps a correction row to the queue view model", () => {
    const item = adaptApprovalRow(row(), TODAY)
    expect(item).toMatchObject({
      id: "204",
      type: "correction",
      employee: "Karyawan Contoh 07",
      employeeId: "7",
      outlet: "Outlet Utara",
      outletId: "3",
      workDate: "2026-11-24",
      recordedIn: "08.12",
      recordedOut: "—",
      proposedIn: "08.12",
      proposedOut: "17.06",
      proposedOutNextDay: false,
      age: "4 hari lalu",
      status: "pending",
      source: "supervisor_correction",
      supervisorCorrection: true,
      ownerCorrection: false,
      employeeRequest: false,
      permission: true,
      correctionRequestId: 204,
      caseType: null,
    })
  })

  it("prints the month-abbreviated work date the preview uses", () => {
    expect(adaptApprovalRow(row(), TODAY).date).toBe("Sel 24 Nov")
  })

  it("flags a check-out that lands on the next calendar day", () => {
    const item = adaptApprovalRow(
      row({
        work_date: "2026-11-24",
        correction: {
          original_values: { check_in_at: "2026-11-24T14:00:00Z" },
          proposed_values: { check_out_at: "2026-11-24T23:00:00Z" },
        },
      }),
      TODAY
    )
    // 23.00 UTC is 06.00 WIB the next day.
    expect(item.proposedOut).toBe("06.00")
    expect(item.proposedOutNextDay).toBe(true)
  })

  it("keeps leave rows free of attendance times and sets the range", () => {
    const item = adaptApprovalRow(
      row({
        type: "leave",
        details: { category: "permission" },
        work_date: null,
        starts_on: "2026-11-24",
        ends_on: "2026-11-25",
      }),
      TODAY
    )
    expect(item.type).toBe("leave")
    expect(item.recordedIn).toBe("—")
    expect(item.proposedOut).toBe("—")
    expect(item.requestedRange).toBe("Sel 24 Nov – Rab 25 Nov")
    expect(item.leaveType).toBe("permission")
  })

  it("reads the correction values from details when the relation is absent", () => {
    const item = adaptApprovalRow(
      row({
        correction: null,
        details: {
          original: { check_in_at: "2026-11-24T01:00:00Z" },
          proposed: { check_in_at: "2026-11-24T00:30:00Z" },
        },
      }),
      TODAY
    )
    expect(item.recordedIn).toBe("08.00")
    expect(item.proposedIn).toBe("07.30")
  })

  it("excludes unscheduled-work-only reviews from the actionable queue", () => {
    const item = adaptApprovalRow(
      row({
        type: "attendance_review",
        case_type: "attendance_exception",
        details: { indicators: ["unscheduled_work"] },
      }),
      TODAY
    )
    expect(item.onlyUnscheduled).toBe(true)
    expect(item.mixedUnscheduled).toBe(false)
  })

  it("keeps a review that mixes unscheduled work with another indicator", () => {
    const item = adaptApprovalRow(
      row({
        type: "attendance_review",
        case_type: "missing_checkout",
        details: { indicators: ["unscheduled_work", "missing_checkout"] },
      }),
      TODAY
    )
    expect(item.onlyUnscheduled).toBe(false)
    expect(item.mixedUnscheduled).toBe(true)
  })

  it("carries the eligibility reason when the actor cannot decide", () => {
    const item = adaptApprovalRow(
      row({
        can_decide: false,
        eligibility_reason: "Pengaju koreksi harus peninjau lain.",
      }),
      TODAY
    )
    expect(item.permission).toBe(false)
    expect(item.eligibilityReason).toBe("Pengaju koreksi harus peninjau lain.")
  })

  it("exposes the approving decision for reversal only while it can still be undone", () => {
    const history = [
      {
        id: 91,
        action: "approved",
        reason: "Sesuai bukti.",
        actor_user_id: 1,
        acted_at: "2026-11-25T02:00:00Z",
      },
    ]
    const reversible = adaptApprovalRow(
      row({ status: "approved", decision_history: history }),
      TODAY
    )
    expect(reversible.reversalDecisionId).toBe(91)
    expect(reversible.decisionNote).toBe("Sesuai bukti.")

    const reversed = adaptApprovalRow(
      row({
        status: "approved",
        reversed: true,
        decision_history: [
          ...history,
          {
            id: 92,
            action: "reversed",
            reason: "Salah karyawan.",
            actor_user_id: 1,
            acted_at: "2026-11-26T02:00:00Z",
          },
        ],
      }),
      TODAY
    )
    expect(reversed.reversalDecisionId).toBeUndefined()
  })

  it("maps the finalization note and pre-selects the likely outcome", () => {
    const item = adaptApprovalRow(
      row({
        status: "approved",
        finalized: true,
        finalization: {
          revision: 2,
          outcome: "present",
          reason: "Bukti lengkap.",
          finalized_at: "2026-11-26T02:00:00Z",
          finalized_by_name: "Sari Pemilik",
        },
      }),
      TODAY
    )
    expect(item.finalized).toBe(true)
    expect(item.finalizationNote).toBe("Bukti lengkap.")
    expect(item.suggestedOutcome).toBe("present")
  })
})

describe("suggestedOutcome", () => {
  it("follows the leave category", () => {
    expect(
      suggestedOutcome(row({ type: "leave", details: { category: "sick" } }))
    ).toBe("sick")
    expect(
      suggestedOutcome(row({ type: "leave", details: { category: "annual" } }))
    ).toBe("leave")
    expect(
      suggestedOutcome(
        row({ type: "leave", details: { category: "permission" } })
      )
    ).toBe("permission")
  })

  it("suggests absence for a missing check-in case", () => {
    expect(
      suggestedOutcome(
        row({ type: "attendance_review", case_type: "potential_absence" })
      )
    ).toBe("absence")
  })

  it("defaults to present for a recorded session", () => {
    expect(suggestedOutcome(row())).toBe("present")
  })
})

describe("needsFinalization", () => {
  it("is true only for attendance cases with a work date", () => {
    expect(needsFinalization(row())).toBe(true)
    expect(needsFinalization(row({ type: "leave" }))).toBe(false)
    expect(needsFinalization(row({ work_date: null }))).toBe(false)
  })
})

describe("adaptApprovals", () => {
  it("maps every row and keeps the payload order", () => {
    const items = adaptApprovals(
      {
        pending_count: 1,
        requests: [row({ id: 1 }), row({ id: 2, source: "system" })],
      },
      TODAY
    )
    expect(items.map((item) => item.id)).toEqual(["1", "2"])
    expect(items[1].employeeRequest).toBe(false)
  })
})

describe("stage helpers", () => {
  const items = adaptApprovals(
    {
      pending_count: 3,
      requests: [
        row({ id: 1 }),
        row({ id: 2, status: "approved" }),
        row({ id: 3, status: "rejected" }),
        row({
          id: 4,
          type: "attendance_review",
          details: { indicators: ["unscheduled_work"] },
        }),
      ],
    },
    TODAY
  )

  it("counts each stage and skips informational rows", () => {
    expect(summarizeStages(items)).toEqual({
      decision: 1,
      finalization: 1,
      history: 1,
    })
    expect(stageItems(items, "decision").map((item) => item.id)).toEqual(["1"])
    expect(stageItems(items, "finalization").map((item) => item.id)).toEqual([
      "2",
    ])
    expect(stageItems(items, "history").map((item) => item.id)).toEqual(["3"])
  })

  it("filters by outlet id and by the visible text", () => {
    expect(matchesFilters(items[0], "all", "")).toBe(true)
    expect(matchesFilters(items[0], "3", "")).toBe(true)
    expect(matchesFilters(items[0], "4", "")).toBe(false)
    expect(matchesFilters(items[0], "all", "contoh 07")).toBe(true)
    expect(matchesFilters(items[0], "all", "tidak ada")).toBe(false)
  })

  it("filters by type", () => {
    expect(matchesType(items[0], "all")).toBe(true)
    expect(matchesType(items[0], "correction")).toBe(true)
    expect(matchesType(items[0], "leave")).toBe(false)
  })
})

describe("employeeHistoryWithin", () => {
  const items = adaptApprovals(
    {
      pending_count: 0,
      requests: [
        row({ id: 1, work_date: "2026-11-24" }),
        row({ id: 2, work_date: "2026-11-10" }),
        row({ id: 3, work_date: "2026-09-01" }),
        row({
          id: 4,
          work_date: "2026-11-20",
          employee: { id: 9, name: "Lain" },
        }),
      ],
    },
    TODAY
  )

  it("keeps the same employee within 30 days and drops the anchor itself", () => {
    expect(
      employeeHistoryWithin(items, items[0]).map((item) => item.id)
    ).toEqual(["2"])
  })

  it("returns nothing without an employee or work date", () => {
    expect(
      employeeHistoryWithin(items, { ...items[0], workDate: null })
    ).toEqual([])
  })
})

describe("adaptDayContext", () => {
  const day = {
    work_date: "2026-11-24",
    outcome: "present",
    approved_leave: null,
    is_finalized: false,
    finalization_review_basis: "a".repeat(64),
    finalization: null,
    review: { status: "clear", indicators: [] },
    unresolved_conflicts: [],
    sessions: [
      {
        id: 12,
        recording_status: "closed",
        original: {
          check_in_at: "2026-11-24T01:12:00Z",
          check_out_at: "2026-11-24T10:06:00Z",
        },
        effective: {
          check_in_at: "2026-11-24T01:12:00Z",
          check_out_at: "2026-11-24T10:06:00Z",
          duration_seconds: 32_040,
          outlet_id: 3,
        },
        evidence: [
          {
            event_id: 501,
            type: "check_in" as const,
            available: true,
            expires_at: "2026-12-24T00:00:00Z",
          },
          {
            event_id: 502,
            type: "check_out" as const,
            available: true,
            expires_at: "2026-12-24T00:00:00Z",
          },
        ],
      },
    ],
  }

  it("reads the review basis, outcome, photos and presence", () => {
    const context = adaptDayContext([day], "2026-11-24")
    expect(context.reviewedBasis).toBe("a".repeat(64))
    expect(context.outcome).toBe("present")
    expect(context.blockedReason).toBeNull()
    expect(context.photos.map((photo) => photo.eventId)).toEqual([501, 502])
    expect(context.photos[0].time).toBe("08.12")
    expect(context.presence).toEqual({ checkIn: "08.12", checkOut: "17.06" })
  })

  it("blocks finalization while a review or conflict is open", () => {
    const pending = adaptDayContext(
      [
        {
          ...day,
          review: { status: "pending", indicators: ["missing_checkout"] },
        },
      ],
      "2026-11-24"
    )
    expect(pending.blockedReason).toContain("Selesaikan tinjauan")
    const conflict = adaptDayContext(
      [{ ...day, unresolved_conflicts: ["missing_checkout"] }],
      "2026-11-24"
    )
    expect(conflict.blockedReason).toContain("konflik")
  })

  it("allows a re-finalization when a correction changed the basis", () => {
    const reopened = adaptDayContext(
      [
        {
          ...day,
          is_finalized: false,
          requires_refinalization: true,
          finalization: { revision: 1, outcome: "present", reason: "Awal." },
        },
      ],
      "2026-11-24"
    )
    expect(reopened.blockedReason).toBeNull()
  })

  it("maps the pending-absence outcome to absence", () => {
    expect(
      adaptDayContext(
        [{ ...day, outcome: "confirmed_absence_pending_finalization" }],
        "2026-11-24"
      ).outcome
    ).toBe("absence")
  })

  it("follows the projection outcome, and the leave category when it is the outcome", () => {
    expect(
      adaptDayContext([{ ...day, outcome: "leave" }], "2026-11-24").outcome
    ).toBe("leave")
    // An approved-permission day projects as "permission" itself.
    expect(
      adaptDayContext(
        [
          {
            ...day,
            outcome: "permission",
            approved_leave: { category: "permission" },
          },
        ],
        "2026-11-24"
      ).outcome
    ).toBe("permission")
    // An outcome the dialog cannot express falls back to the row's suggestion.
    expect(
      adaptDayContext(
        [{ ...day, outcome: "no_recorded_outcome" }],
        "2026-11-24",
        "absence"
      ).outcome
    ).toBe("absence")
  })

  it("reports a missing day instead of inventing state", () => {
    const context = adaptDayContext([], "2026-11-24")
    expect(context.reviewedBasis).toBeNull()
    expect(context.photos).toEqual([])
    expect(context.blockedReason).toContain("belum tersedia")
  })
})
