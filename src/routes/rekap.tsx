import { createFileRoute } from "@tanstack/react-router"

import { RekapPage } from "./rekap/-page"

export const Route = createFileRoute("/rekap")({
  head: () => ({ meta: [{ title: "Rekap | HadirinAja" }] }),
  component: RekapRoute,
})

/**
 * Rekap reads `from`/`to`/`status` (forwarded by the legacy report redirect) and
 * `employee_id` (Karyawan's "Lihat rekap" link) from the URL. The search is read
 * loosely: unexpected values are ignored by the page, not rejected here.
 */
function RekapRoute() {
  const search = Route.useSearch() as {
    from?: string
    to?: string
    status?: string
    employee_id?: string
  }
  return <RekapPage search={search} />
}
