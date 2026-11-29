import type { CaseSource, QueueItem } from "./-types"

export type QueueGroup = {
  id: CaseSource
  title: string
}

/**
 * Coordinator's final group order: the Owner's own corrections first, then the
 * Supervisor's, employee submissions, and what the system found.
 */
export const QUEUE_GROUPS: readonly QueueGroup[] = [
  { id: "owner_correction", title: "Koreksi oleh Owner" },
  { id: "supervisor_correction", title: "Koreksi Supervisor" },
  { id: "employee_request", title: "Permintaan karyawan" },
  { id: "system", title: "Temuan sistem" },
]

/**
 * The API's `source` is authoritative. Fixture rows (the DEV preview and
 * preview-store corrections) carry no `source`, so fall back to their
 * `supervisorCorrection` / `employeeRequest` flags.
 */
export function queueSource(item: QueueItem): CaseSource {
  if (item.source) return item.source
  if (item.supervisorCorrection) return "supervisor_correction"
  if (item.employeeRequest) return "employee_request"
  return "system"
}

export function queueGroupIndex(item: QueueItem): number {
  const source = queueSource(item)
  const index = QUEUE_GROUPS.findIndex((group) => group.id === source)
  return index === -1 ? QUEUE_GROUPS.length : index
}

/** Group order, stable inside each group so the server's ordering survives. */
export function sortByQueueGroup<T extends QueueItem>(items: T[]): T[] {
  return [...items].sort((left, right) => {
    const difference = queueGroupIndex(left) - queueGroupIndex(right)
    return difference
  })
}
