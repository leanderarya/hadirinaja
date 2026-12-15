import { describe, expect, it } from "vitest"

import {
  type AttendanceBoardResponse,
  adaptAttendanceBoard,
} from "@/lib/backoffice/hari-ini-api"

const RESPONSE: AttendanceBoardResponse = {
  date: "2026-11-28",
  outlets: [
    {
      id: 3,
      name: "Outlet Utama",
      address: "Jl. Contoh 1",
      latitude: -6.2,
      longitude: 106.816666,
      radius_meters: 100,
    },
    {
      id: 4,
      name: "Outlet Kedua",
      address: null,
      latitude: null,
      longitude: null,
      radius_meters: null,
    },
  ],
  employees: [
    {
      employee_id: 11,
      name: "Karyawan Satu",
      outlet_id: 3,
      photo_url: null,
      state: "pulang",
      session: {
        id: 250,
        check_in_at: "2026-11-28T01:00:00+00:00",
        check_out_at: "2026-11-28T10:00:00+00:00",
        status: "closed",
        review_indicators: ["missing_checkout"],
        check_in: {
          event_id: 901,
          recorded_at: "2026-11-28T01:00:00+00:00",
          photo_available: true,
          expires_at: "2027-02-26T01:00:00+00:00",
          accuracy_meters: 10,
          distance_meters: 55.6,
        },
        check_out: {
          event_id: 902,
          recorded_at: "2026-11-28T10:00:00+00:00",
          photo_available: false,
          expires_at: null,
          accuracy_meters: null,
          distance_meters: null,
        },
      },
    },
    {
      employee_id: 12,
      name: "Karyawan Dua",
      outlet_id: 3,
      photo_url: null,
      state: "belum",
      session: null,
    },
    {
      employee_id: 13,
      name: "Karyawan Tiga",
      outlet_id: 4,
      photo_url: null,
      state: "bekerja",
      session: {
        id: 251,
        check_in_at: "2026-11-28T02:00:00+00:00",
        check_out_at: null,
        status: "open",
        review_indicators: [],
        check_in: {
          event_id: 903,
          recorded_at: "2026-11-28T02:00:00+00:00",
          photo_available: false,
          expires_at: null,
          accuracy_meters: 12,
          distance_meters: null,
        },
        check_out: null,
      },
    },
  ],
}

describe("adaptAttendanceBoard", () => {
  it("keeps the API date and maps outlets to view models", () => {
    const board = adaptAttendanceBoard(RESPONSE)
    expect(board.date).toBe("2026-11-28")
    expect(board.outlets).toEqual([
      {
        id: "3",
        name: "Outlet Utama",
        radius_meters: 100,
        latitude: -6.2,
        longitude: 106.816666,
      },
      {
        id: "4",
        name: "Outlet Kedua",
        radius_meters: null,
        latitude: null,
        longitude: null,
      },
    ])
  })

  it("derives presence from the session, not from a client guess", () => {
    const board = adaptAttendanceBoard(RESPONSE)
    expect(
      Object.fromEntries(
        board.rows.map((row) => [row.employee.id, row.presence])
      )
    ).toEqual({ "11": "pulang", "12": "belum", "13": "bekerja" })
  })

  it("carries review indicators and both evidence records", () => {
    const board = adaptAttendanceBoard(RESPONSE)
    const row = board.rows.find((item) => item.employee.id === "11")
    expect(row?.indicators).toEqual(["missing_checkout"])
    expect(row?.session?.indicators).toEqual(["missing_checkout"])
    expect(row?.session?.check_in).toEqual({
      at: "2026-11-28T01:00:00+00:00",
      distance_meters: 55.6,
      accuracy_meters: 10,
      photo_available: true,
      event_id: "901",
    })
    expect(row?.session?.check_out).toEqual({
      at: "2026-11-28T10:00:00+00:00",
      distance_meters: null,
      accuracy_meters: null,
      photo_available: false,
      event_id: "902",
    })
  })

  it("leaves a missing session null and no indicators", () => {
    const board = adaptAttendanceBoard(RESPONSE)
    const row = board.rows.find((item) => item.employee.id === "12")
    expect(row?.session).toBeNull()
    expect(row?.indicators).toEqual([])
    expect(row?.presence).toBe("belum")
  })

  it("never invents an employee position, only the outlet point", () => {
    const board = adaptAttendanceBoard(RESPONSE)
    const row = board.rows[0]
    expect(Object.keys(row.employee).sort()).toEqual([
      "id",
      "name",
      "outlet_id",
    ])
    expect(row.outlet.latitude).toBe(-6.2)
  })

  it("drops an employee whose outlet is outside the response", () => {
    const board = adaptAttendanceBoard({
      ...RESPONSE,
      outlets: RESPONSE.outlets.slice(0, 1),
    })
    expect(board.rows.map((row) => row.employee.id)).toEqual(["11", "12"])
  })

  it("maps cross-outlet origin, reason, and note fields onto the board session", () => {
    const board = adaptAttendanceBoard({
      ...RESPONSE,
      employees: [
        {
          employee_id: 15,
          name: "Rani",
          outlet_id: 4,
          photo_url: null,
          state: "bekerja",
          session: {
            id: 260,
            check_in_at: "2026-11-28T02:00:00+00:00",
            check_out_at: null,
            status: "active",
            home_outlet: { id: 3, name: "Outlet Utama" },
            cross_outlet_reason: "dipindah_sementara",
            cross_outlet_note: null,
            review_indicators: ["cross_outlet_checkin"],
            check_in: null,
            check_out: null,
          },
        },
      ],
    })
    expect(board.rows[0].session).toMatchObject({
      home_outlet: { id: "3", name: "Outlet Utama" },
      cross_outlet_reason: "dipindah_sementara",
      cross_outlet_note: null,
      indicators: ["cross_outlet_checkin"],
    })
  })
})
