import { ageInDays, effectiveStatus, tabOf } from "./-fixture"
import type { Employee, KpiSummary, KpiTab } from "./-types"
import type { UrlState } from "./-workspace-url"

export function scopeEmployees(
  employees: Employee[],
  viewerRole: "owner" | "supervisor",
  supervisorOutlets: readonly string[] | undefined
): Employee[] {
  if (viewerRole !== "supervisor" || !supervisorOutlets) return employees
  return employees.filter((employee) =>
    supervisorOutlets.includes(employee.outletId)
  )
}

export function summarizeRoster(
  scoped: Employee[],
  ready: boolean
): KpiSummary {
  const byTab = (tab: KpiTab) =>
    scoped.filter((employee) => tabOf(effectiveStatus(employee)) === tab)
  const pendingRows = byTab("pending")
  const oldest = pendingRows.reduce(
    (max, employee) =>
      Math.max(max, employee.invitedAt ? ageInDays(employee.invitedAt) : 0),
    0
  )
  const noEmail = byTab("none").filter((employee) => !employee.email).length
  const count = (tab: KpiTab) => (ready ? byTab(tab).length : null)
  return {
    active: { count: count("active"), hint: "" },
    pending: {
      count: count("pending"),
      hint: ready && oldest ? `tertua ${oldest} hari` : "",
    },
    none: {
      count: count("none"),
      hint: ready && noEmail ? `${noEmail} tanpa email` : "",
    },
    deactivated: { count: count("deactivated"), hint: "" },
  }
}

export function filterRosterRows(
  scoped: Employee[],
  ready: boolean,
  archivedMode: boolean,
  url: UrlState
): Employee[] {
  if (!ready) return []
  const query = url.q.trim().toLocaleLowerCase("id-ID")
  return scoped.filter((employee) => {
    if (
      archivedMode
        ? !employee.archivedAt
        : tabOf(effectiveStatus(employee)) !== url.tab
    )
      return false
    if (url.outlet !== "all" && employee.outletId !== url.outlet) return false
    if (url.role !== "all" && employee.role !== url.role) return false
    if (!query) return true
    return [
      employee.name,
      employee.email ?? "",
      employee.phone ?? "",
      (employee.phone ?? "").replace(/\D/g, ""),
    ]
      .join(" ")
      .toLocaleLowerCase("id-ID")
      .includes(query)
  })
}
