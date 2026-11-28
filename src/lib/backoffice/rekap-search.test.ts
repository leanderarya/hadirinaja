import { describe, expect, it } from "vitest"
import {
  isValidCalendarDate,
  parseRekapSearch,
  rangeForDate,
  validEmployeeId,
} from "@/lib/backoffice/rekap-search"

describe("rekap search params", () => {
  it("accepts the Hari ini deep link `employee` + `date`", () => {
    expect(parseRekapSearch({ employee: "11", date: "2026-11-24" })).toEqual({
      employee: "11",
      date: "2026-11-24",
    })
  })

  it("accepts numeric ids the router parsed from ?employee=11", () => {
    expect(parseRekapSearch({ employee: 11, date: "2026-11-24" })).toEqual({
      employee: "11",
      date: "2026-11-24",
    })
    expect(parseRekapSearch({ employee_id: 12 })).toEqual({ employee: "12" })
    expect(parseRekapSearch({ employee: 1.5 })).toEqual({})
    expect(parseRekapSearch({ employee: -3 })).toEqual({})
  })

  it("treats `employee_id` as an alias of `employee`", () => {
    expect(parseRekapSearch({ employee_id: "12" })).toEqual({ employee: "12" })
    // `employee` wins when both are present.
    expect(parseRekapSearch({ employee: "11", employee_id: "12" })).toEqual({
      employee: "11",
    })
  })

  it("keeps a valid from/to pair and status", () => {
    expect(
      parseRekapSearch({
        from: "2026-11-01",
        to: "2026-11-24",
        status: "present",
      })
    ).toEqual({ from: "2026-11-01", to: "2026-11-24", status: "present" })
  })

  it("drops a range wider than the API's 31-day cap as a pair", () => {
    expect(parseRekapSearch({ from: "2026-10-01", to: "2026-11-24" })).toEqual(
      {}
    )
    // Exactly 31 days is allowed.
    expect(parseRekapSearch({ from: "2026-10-25", to: "2026-11-24" })).toEqual({
      from: "2026-10-25",
      to: "2026-11-24",
    })
  })

  it("drops an unordered or invalid range silently", () => {
    expect(parseRekapSearch({ from: "2026-11-24", to: "2026-11-01" })).toEqual(
      {}
    )
    expect(parseRekapSearch({ from: "2026-02-30", to: "2026-11-24" })).toEqual(
      {}
    )
    expect(parseRekapSearch({ from: "2026-11-01" })).toEqual({})
  })

  it("drops an unknown status", () => {
    expect(parseRekapSearch({ status: "mangkir" })).toEqual({})
  })

  it("drops invalid employee ids and dates", () => {
    expect(parseRekapSearch({ employee: "0" })).toEqual({})
    expect(parseRekapSearch({ employee: "-3" })).toEqual({})
    expect(parseRekapSearch({ employee: "abc" })).toEqual({})
    expect(parseRekapSearch({ date: "2026-11-31" })).toEqual({})
    expect(parseRekapSearch({ date: "kemarin" })).toEqual({})
  })

  it("ignores non-id values and takes the first of a repeated param", () => {
    expect(parseRekapSearch({ employee: true, date: ["2026-11-24"] })).toEqual({
      date: "2026-11-24",
    })
    expect(parseRekapSearch({ employee: {} })).toEqual({})
  })

  it("validates calendar dates and ids", () => {
    expect(isValidCalendarDate("2024-02-29")).toBe(true)
    expect(isValidCalendarDate("2026-02-29")).toBe(false)
    expect(isValidCalendarDate("2026-11-31")).toBe(false)
    expect(validEmployeeId("1")).toBe(true)
    expect(validEmployeeId("007")).toBe(false)
    expect(validEmployeeId("0")).toBe(false)
  })

  it("builds a 31-day window that ends on the deep-linked date", () => {
    const range = rangeForDate("2026-11-24")
    expect(range.to).toBe("2026-11-24")
    expect(range.from).toBe("2026-10-25")
    // The window always contains the date, so the day's row is always fetched.
    expect(range.from <= "2026-11-24").toBe(true)
    expect(rangeForDate("2026-03-01").from).toBe("2026-01-30")
  })
})
