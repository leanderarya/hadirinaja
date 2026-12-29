import { describe, expect, it } from "vitest"
import {
  filterRosterRows,
  scopeEmployees,
  summarizeRoster,
} from "./-roster-view"
import type { Employee } from "./-types"
import { DEFAULT_URL } from "./-workspace-url"

function employee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: "1",
    apiId: 1,
    name: "Siti Rahmawati",
    email: "siti@example.test",
    phone: "0812-3456-7890",
    outletId: "1",
    effectiveFrom: "2026-09-01",
    role: "employee",
    scopeOutletIds: [],
    account: "active",
    lastAttendanceAt: null,
    monthDays: 0,
    monthMinutes: 0,
    ...overrides,
  }
}

describe("scopeEmployees", () => {
  const rows = [
    employee({ id: "1", outletId: "1" }),
    employee({ id: "2", outletId: "2" }),
  ]

  it("returns all rows for owner or when supervisor outlets are undefined", () => {
    expect(scopeEmployees(rows, "owner", ["1"])).toBe(rows)
    expect(scopeEmployees(rows, "supervisor", undefined)).toBe(rows)
  })

  it("filters rows to supervisorOutletIds when provided for supervisor", () => {
    expect(scopeEmployees(rows, "supervisor", ["2"]).map((r) => r.id)).toEqual([
      "2",
    ])
  })
})

describe("summarizeRoster", () => {
  const rows = [
    employee({ id: "1", account: "active" }),
    employee({
      id: "2",
      account: "invited",
      invitedAt: "2026-01-01T00:00:00Z",
    }),
    employee({ id: "3", account: "none", email: null }),
    employee({ id: "4", account: "none", email: "d@example.test" }),
    employee({ id: "5", account: "deactivated" }),
  ]

  it("returns null counts and empty hints before ready", () => {
    expect(summarizeRoster(rows, false)).toEqual({
      active: { count: null, hint: "" },
      pending: { count: null, hint: "" },
      none: { count: null, hint: "" },
      deactivated: { count: null, hint: "" },
    })
  })

  it("counts each tab and includes pending/no-email hints when ready", () => {
    const result = summarizeRoster(rows, true)
    expect(result.active.count).toBe(1)
    expect(result.pending.count).toBe(1)
    expect(result.pending.hint).toMatch(/^tertua \d+ hari$/)
    expect(result.none).toEqual({ count: 2, hint: "1 tanpa email" })
    expect(result.deactivated).toEqual({ count: 1, hint: "" })
  })
})

describe("filterRosterRows", () => {
  const rows = [
    employee({
      id: "1",
      name: "Siti Rahmawati",
      outletId: "1",
      role: "employee",
    }),
    employee({
      id: "2",
      name: "Dimas Pratama",
      email: "dimas@example.test",
      phone: "0813-9999-0000",
      outletId: "2",
      role: "supervisor",
    }),
    employee({
      id: "3",
      name: "Tono Arsip",
      account: "none",
      archivedAt: "2026-12-10T00:00:00Z",
    }),
  ]

  it("returns empty array when not ready", () => {
    expect(filterRosterRows(rows, false, false, DEFAULT_URL)).toEqual([])
  })

  it("filters by tab, outlet, role, and search query including normalized phone", () => {
    expect(
      filterRosterRows(rows, true, false, DEFAULT_URL).map((r) => r.id)
    ).toEqual(["1", "2"])
    expect(
      filterRosterRows(rows, true, false, { ...DEFAULT_URL, outlet: "2" }).map(
        (r) => r.id
      )
    ).toEqual(["2"])
    expect(
      filterRosterRows(rows, true, false, {
        ...DEFAULT_URL,
        role: "supervisor",
      }).map((r) => r.id)
    ).toEqual(["2"])
    expect(
      filterRosterRows(rows, true, false, {
        ...DEFAULT_URL,
        q: "081399990000",
      }).map((r) => r.id)
    ).toEqual(["2"])
  })

  it("filters to archived rows when archivedMode is true", () => {
    expect(
      filterRosterRows(rows, true, true, DEFAULT_URL).map((r) => r.id)
    ).toEqual(["3"])
  })
})
