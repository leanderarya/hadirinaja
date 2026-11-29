/**
 * Copy helpers for the "Hapus permanen" preview. Blocker keys arrive as
 * `table.column` references from the backend (see
 * MemberAdministrationService::blockers: every FK into tenant_memberships or
 * employees, plus the audit and invitation history). Each known table gets an
 * Indonesian noun; unknown tables fall back to "data terkait".
 */
export const BLOCKER_LABELS: ReadonlyArray<{ label: string; match: RegExp }> = [
  { match: /^attendance/, label: "catatan presensi" },
  { match: /^management_change_events/, label: "riwayat perubahan" },
  { match: /^employee_outlet_assignments/, label: "riwayat penempatan" },
  { match: /invitation/, label: "undangan" },
  // Before "pengajuan": shift_change_requests is a schedule/shift table first.
  { match: /schedule|shift|planner/, label: "jadwal atau pergantian shift" },
  { match: /request/, label: "pengajuan" },
]

/** Indonesian noun for one blocker reference. */
export function blockerNoun(reference: string): string {
  return (
    BLOCKER_LABELS.find(({ match }) => match.test(reference))?.label ??
    "data terkait"
  )
}

/** Aggregate blocker references into label → total count, first seen first. */
export function blockerCounts(
  blockers: Record<string, number>
): Array<{ count: number; label: string }> {
  const totals: Array<{ count: number; label: string }> = []
  for (const [reference, count] of Object.entries(blockers)) {
    const label = blockerNoun(reference)
    const total = totals.find((item) => item.label === label)
    if (total) total.count += count
    else totals.push({ label, count })
  }
  return totals
}

function listIn(totals: Array<{ count: number; label: string }>): string {
  if (totals.length <= 1)
    return totals[0] ? `${totals[0].count} ${totals[0].label}` : ""
  const last = totals[totals.length - 1]
  const head = totals
    .slice(0, -1)
    .map(({ count, label }) => `${count} ${label}`)
  return `${head.join(", ")} dan ${last.count} ${last.label}`
}

/** "QA Budi masih punya 142 catatan presensi dan 3 riwayat perubahan, jadi tidak bisa dihapus permanen. …" */
export function blockerSentence(
  name: string,
  blockers: Record<string, number>
): string {
  const totals = blockerCounts(blockers)
  const summary = totals.length
    ? `${name} masih punya ${listIn(totals)}, jadi tidak bisa dihapus permanen.`
    : `${name} tidak bisa dihapus permanen.`
  return `${summary} Gunakan Nonaktifkan akses atau Cabut akses; riwayatnya tetap aman.`
}
