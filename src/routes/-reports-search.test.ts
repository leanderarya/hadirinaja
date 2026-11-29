import { expect, it } from "vitest"
import { validateApprovalsSearch } from "./-approvals-search"
import {
  attendanceFilterDefaults,
  validateAttendanceSearch,
} from "./-reports-attendance-search"
import { validateAuditSearch } from "./-reports-audit-search"

it("drops invalid report filters and retains valid attendance outcomes", () => {
  expect(
    validateAttendanceSearch({
      from: "2026-02-30",
      to: "2026-11-24",
      status: "unknown",
      business_unit_id: 12,
      outlet_ids: ["4", 5],
    })
  ).toEqual({
    from: undefined,
    to: "2026-11-24",
    status: undefined,
    business_unit_id: undefined,
    outlet_ids: ["4"],
  })
  expect(validateAttendanceSearch({ status: "potential_absence" }).status).toBe(
    "potential_absence"
  )
  expect(validateAuditSearch({ from: "2026-11-24", to: "invalid" })).toEqual({
    from: "2026-11-24",
    to: undefined,
  })
  expect(
    validateApprovalsSearch({
      status: "unknown",
      type: "leave",
      from: "invalid",
    })
  ).toEqual({
    status: undefined,
    type: "leave",
    from: undefined,
    to: undefined,
  })
})

it("initializes attendance filter state from search and preserves defaults when absent", () => {
  expect(
    attendanceFilterDefaults(
      validateAttendanceSearch({
        from: "2026-11-01",
        to: "2026-11-24",
        status: "potential_absence",
      }),
      { from: "default-from", to: "default-to" }
    )
  ).toEqual({
    from: "2026-11-01",
    to: "2026-11-24",
    status: "potential_absence",
  })
  expect(
    attendanceFilterDefaults(validateAttendanceSearch({}), {
      from: "default-from",
      to: "default-to",
    })
  ).toEqual({ from: "default-from", to: "default-to", status: "" })
})
