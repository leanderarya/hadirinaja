import { describe, expect, it } from "vitest"
import {
  correctionBody,
  nextDate,
  outletInstant,
  reconstructionBody,
  reversalTarget,
} from "@/lib/backoffice/rekap-api"
import {
  checkoutCrossesDay,
  groupEmployees,
  mapEvidence,
  mapSession,
  type ReportRow,
  wibClock,
  wibDate,
} from "@/lib/backoffice/rekap-report"

function row(overrides: Partial<ReportRow> = {}): ReportRow {
  return {
    work_date: "2026-11-24",
    employee: { id: 11, name: "Karyawan Satu" },
    outlets: [{ id: 3, name: "Outlet Utama" }],
    sessions: [
      {
        id: 250,
        timezone: "Asia/Jakarta",
        recording_status: "closed",
        effective: {
          check_in_at: "2026-11-24T01:00:00+00:00",
          check_out_at: "2026-11-24T10:00:00+00:00",
          duration_seconds: 32_400,
        },
        events: [
          {
            id: 901,
            type: "check_in",
            origin: "personal",
            recorded_at: "2026-11-24T01:00:00+00:00",
            available: true,
            expires_at: "2027-02-26T01:00:00+00:00",
            accuracy_meters: 10,
            distance_meters: 55.6,
          },
          {
            id: 902,
            type: "check_out",
            origin: "personal",
            recorded_at: "2026-11-24T10:00:00+00:00",
            available: false,
            expires_at: null,
            accuracy_meters: null,
            distance_meters: null,
          },
        ],
        correction: null,
      },
    ],
    effective_duration_seconds: 32_400,
    review: { status: "none", indicators: [], unreviewed_indicators: [] },
    ...overrides,
  }
}

describe("rekap report adapter", () => {
  it("formats instants on the WIB calendar and clock", () => {
    expect(wibClock("2026-11-24T01:00:00+00:00")).toBe("08.00")
    expect(wibClock("2026-11-24T23:30:00+00:00")).toBe("06.30")
    expect(wibClock(null)).toBe("—")
    expect(wibClock("not-a-date")).toBe("—")
    expect(wibDate("2026-11-24T01:00:00+00:00")).toBe("2026-11-24")
    // 17:00 UTC is already the next WIB day.
    expect(wibDate("2026-11-24T17:00:00+00:00")).toBe("2026-11-25")
    expect(wibDate(null)).toBe("")
  })

  it("flags a checkout that lands on the next WIB date", () => {
    expect(checkoutCrossesDay("2026-11-24", "2026-11-24T10:00:00+00:00")).toBe(
      false
    )
    expect(checkoutCrossesDay("2026-11-24", "2026-11-24T17:30:00+00:00")).toBe(
      true
    )
    expect(checkoutCrossesDay("2026-11-24", null)).toBe(false)
  })

  it("maps events to evidence slots and drops other event types", () => {
    expect(
      mapEvidence({
        id: 901,
        type: "check_in",
        origin: "personal",
        recorded_at: "2026-11-24T01:00:00+00:00",
        available: true,
        expires_at: "2027-02-26T01:00:00+00:00",
        accuracy_meters: 10,
        distance_meters: 55.6,
      })
    ).toEqual([
      {
        event_id: 901,
        type: "check_in",
        available: true,
        expires_at: "2027-02-26T01:00:00+00:00",
        accuracy_meters: 10,
        distance_meters: 55.6,
        photo_url: null,
      },
    ])
    expect(
      mapEvidence({
        id: 903,
        type: "legal_hold",
        origin: "system",
        recorded_at: "2026-11-24T01:00:00+00:00",
        available: false,
        expires_at: null,
        accuracy_meters: null,
        distance_meters: null,
      })
    ).toEqual([])
  })

  it("maps one workday row to the single session the day list renders", () => {
    const session = mapSession(row())
    expect(session).toMatchObject({
      apiId: 250,
      date: "2026-11-24",
      checkIn: "08.00",
      checkOut: "17.00",
      checkOutNextDay: false,
      // 32 400 s = 540 min.
      durationMinutes: 540,
      reviewPending: false,
      pendingRequest: false,
    })
    expect(session?.evidence).toHaveLength(2)
  })

  it("uses the row duration so reconstructed days match the KPI", () => {
    const session = mapSession(
      row({
        sessions: [],
        effective_duration_seconds: 21_600,
        reconstructions: [
          {
            source_id: 7,
            decision_id: 70,
            effective: {
              check_in_at: "2026-11-24T02:00:00+00:00",
              check_out_at: "2026-11-24T08:00:00+00:00",
              timezone: "Asia/Jakarta",
              outlet_id: 3,
            },
          },
        ],
      })
    )
    expect(session).toMatchObject({
      apiId: 0,
      checkIn: "09.00",
      checkOut: "15.00",
      durationMinutes: 360,
      evidence: [],
    })
  })

  it("returns no day for a row with neither a session nor a reconstruction", () => {
    expect(
      mapSession(row({ sessions: [], effective_duration_seconds: null }))
    ).toBeNull()
  })

  it("marks a day as needing review when the server review is pending", () => {
    const session = mapSession(
      row({
        review: {
          status: "pending",
          indicators: ["missing_checkout"],
          unreviewed_indicators: ["missing_checkout"],
        },
      })
    )
    expect(session?.reviewPending).toBe(true)
    expect(session?.reviewIndicators).toEqual(["missing_checkout"])
  })

  it("hides the edit controls while a correction request is pending", () => {
    expect(
      mapSession(row({ pending_correction_request_ids: [44] }))?.pendingRequest
    ).toBe(true)
  })

  it("never guesses the manager's role from the correction classification", () => {
    // An Owner can make routine corrections too, so neither classification
    // proves who acted. Without a server-resolved actor, stay neutral.
    const correction = {
      request_id: 9,
      decision_id: 90,
      actor_user_id: 5,
      actor: null,
      decided_at: "2026-11-24T11:00:00+00:00",
      classification: "routine",
      reason: "Absen keluar terlambat dicatat",
    }
    for (const classification of ["routine", "sensitive"]) {
      const [employee] = groupEmployees([
        row({
          sessions: [
            {
              ...row().sessions[0],
              correction: { ...correction, classification },
            },
          ],
        }),
      ])
      expect(employee.sessions[0].administrativeCorrection).toEqual({
        actor: "lain",
        kind: "adjust",
        reason: "Absen keluar terlambat dicatat",
      })
    }
  })

  it("uses the actor name and role the API resolved", () => {
    const correction = {
      request_id: 9,
      decision_id: 90,
      actor_user_id: 5,
      actor: { name: "Sari Pemilik", role: "owner" as const },
      decided_at: "2026-11-24T11:00:00+00:00",
      classification: "sensitive",
      reason: "Lupa absen keluar",
    }
    const [named] = groupEmployees([
      row({ sessions: [{ ...row().sessions[0], correction }] }),
    ])
    expect(named.sessions[0].administrativeCorrection).toEqual({
      actor: "lain",
      actorName: "Sari Pemilik",
      actorRole: "owner",
      kind: "adjust",
      reason: "Lupa absen keluar",
    })

    // An unresolved actor keeps the neutral label.
    const [unknown] = groupEmployees([
      row({
        sessions: [
          { ...row().sessions[0], correction: { ...correction, actor: null } },
        ],
      }),
    ])
    expect(
      unknown.sessions[0].administrativeCorrection?.actorName
    ).toBeUndefined()
    expect(
      unknown.sessions[0].administrativeCorrection?.actorRole
    ).toBeUndefined()
  })

  it("marks anonymized employees for a read-only Rekap detail", () => {
    const [employee] = groupEmployees([
      row({
        employee: { id: 11, name: "Karyawan terhapus", identity_deleted: true },
      }),
    ])
    expect(employee.name).toBe("Karyawan terhapus")
    expect(employee.identityDeleted).toBe(true)
  })

  it("groups rows per employee with the days in ascending order", () => {
    const employees = groupEmployees([
      row({ work_date: "2026-11-25" }),
      row({ work_date: "2026-11-23" }),
      row({
        work_date: "2026-11-24",
        employee: { id: 12, name: "Karyawan Dua" },
        outlets: [{ id: 4, name: "Outlet Selatan" }],
      }),
    ])
    expect(employees).toHaveLength(2)
    const [first] = employees
    expect(first.id).toBe("11")
    expect(first.outlet?.name).toBe("Outlet Utama")
    expect(first.outletId).toBe("3")
    expect(first.sessions.map(({ date }) => date)).toEqual([
      "2026-11-23",
      "2026-11-25",
    ])
  })
})

describe("rekap api contract", () => {
  it("sends only the changed correction fields with WIB offsets", () => {
    const request = {
      sessionApiId: 250,
      date: "2026-11-24",
      current: { checkIn: "08.00", checkOut: null, checkOutNextDay: false },
      kind: "close" as const,
      input: {
        checkIn: "08.00",
        checkOut: "17.00",
        checkOutNextDay: false,
        reason: " Ditutup ",
      },
    }
    expect(correctionBody(request)).toEqual({
      effective_check_out_at: "2026-11-24T17:00:00+07:00",
      reason: "Ditutup",
    })
    expect(
      correctionBody({
        ...request,
        current: {
          checkIn: "07.55",
          checkOut: "16.43",
          checkOutNextDay: false,
        },
        kind: "adjust",
        input: {
          checkIn: "07.50",
          checkOut: "16.00",
          checkOutNextDay: false,
          reason: "Absen keluar terlambat dicatat",
        },
      })
    ).toEqual({
      effective_check_in_at: "2026-11-24T07:50:00+07:00",
      effective_check_out_at: "2026-11-24T16:00:00+07:00",
      reason: "Absen keluar terlambat dicatat",
    })
  })

  it("moves an overnight checkout to the next day only when opted in", () => {
    const base = {
      sessionApiId: 250,
      date: "2026-11-24",
      current: { checkIn: "23.30", checkOut: null, checkOutNextDay: false },
      kind: "close" as const,
      input: {
        checkIn: "23.30",
        checkOut: "01.10",
        checkOutNextDay: true,
        reason: "Dikonfirmasi",
      },
    }
    expect(correctionBody(base).effective_check_out_at).toBe(
      "2026-11-25T01:10:00+07:00"
    )
    expect(nextDate("2026-11-30")).toBe("2026-12-01")
  })

  it("builds the managed reconstruction body the endpoint expects", () => {
    expect(
      reconstructionBody({
        employeeApiId: 11,
        outletApiId: 3,
        date: "2026-11-24",
        input: {
          checkIn: "13.00",
          checkOut: "21.00",
          checkOutNextDay: false,
          reason: "Dicatat",
        },
      })
    ).toEqual({
      employee_id: 11,
      work_date: "2026-11-24",
      effective_check_in_at: "2026-11-24T13:00:00+07:00",
      effective_check_out_at: "2026-11-24T21:00:00+07:00",
      effective_outlet_id: 3,
      reason: "Dicatat",
    })
  })

  it("keeps the outlet timezone offset when it is not WIB", () => {
    expect(outletInstant("2026-11-24", "08:00", "UTC")).toBe(
      "2026-11-24T08:00:00+00:00"
    )
  })

  it("offers no undo when the response carries no applied decision", () => {
    expect(
      reversalTarget({ applied: false, request: { id: 4, status: "pending" } })
    ).toBeUndefined()
    expect(
      reversalTarget({
        applied: true,
        request: {
          id: 4,
          status: "approved",
          decision_history: [{ id: 77, action: "approved" }],
        },
      })
    ).toBe(77)
  })
})

describe("rekap evidence photo urls", () => {
  it("attaches the evidence URL only while the photo is available", () => {
    const photoUrl = (id: number) => `/api/v1/evidence/${id}`
    const slots = mapEvidence(
      {
        id: 901,
        type: "check_in",
        origin: "personal",
        recorded_at: "2026-11-24T01:00:00+00:00",
        available: true,
        expires_at: "2027-02-26T01:00:00+00:00",
        accuracy_meters: 10,
        distance_meters: 55.6,
      },
      photoUrl
    )
    expect(slots[0].photo_url).toBe("/api/v1/evidence/901")
    const unavailable = mapEvidence(
      {
        id: 902,
        type: "check_out",
        origin: "personal",
        recorded_at: "2026-11-24T10:00:00+00:00",
        available: false,
        expires_at: null,
        accuracy_meters: null,
        distance_meters: null,
      },
      photoUrl
    )
    expect(unavailable[0].photo_url).toBeNull()
  })

  it("propagates the photo builder through grouping", () => {
    const [employee] = groupEmployees([row()], (id) => `/evidence/${id}`)
    expect(employee.sessions[0].evidence[0].photo_url).toBe("/evidence/901")
  })
})
