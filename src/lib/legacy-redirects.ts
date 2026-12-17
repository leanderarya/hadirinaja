/**
 * Old manager URLs → the new backoffice pages. Only the route entry points
 * redirect; the retired page components stay in the tree for now.
 */

export type BackofficeDestinationPath =
  | "/hari-ini"
  | "/jadwal"
  | "/perlu-ditindak"
  | "/rekap"
  | "/karyawan"
  | "/outlet"
  | "/lainnya"

export type LegacyRedirect = {
  to: BackofficeDestinationPath
  /** Carry `from`/`to`/`status` through to Rekap's date filter. */
  keepRekapSearch?: boolean
}

export const LEGACY_REDIRECTS: Record<string, LegacyRedirect> = {
  "/reports": { to: "/hari-ini" },
  "/approvals": { to: "/perlu-ditindak" },
  "/reports/attendance": { to: "/rekap", keepRekapSearch: true },
  "/reports/audit": { to: "/lainnya" },
  "/access": { to: "/karyawan" },
  "/workspace": { to: "/karyawan" },
  "/settings": { to: "/outlet" },
  "/settings/organization": { to: "/outlet" },
  "/settings/attendance-policy": { to: "/outlet" },
  "/settings/shift-templates": { to: "/jadwal" },
  "/settings/outlet-calendar": { to: "/jadwal" },
  "/settings/kiosk-devices": { to: "/lainnya" },
}

export function legacyRedirectFor(pathname: string): LegacyRedirect | null {
  const path = pathname.replace(/\/$/, "") || "/"
  return LEGACY_REDIRECTS[path] ?? null
}

function validDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  )
}

export type RekapSearch = {
  from?: string
  to?: string
  status?: string
}

/**
 * Keeps only valid `from`/`to`/`status` values when a legacy attendance report
 * link lands on Rekap. Anything else is dropped rather than forwarded.
 */
export function rekapSearchFromLegacy(
  search: Record<string, unknown>
): RekapSearch {
  return {
    from: validDate(search.from) ? search.from : undefined,
    to: validDate(search.to) ? search.to : undefined,
    status: typeof search.status === "string" ? search.status : undefined,
  }
}
