import { createFileRoute } from "@tanstack/react-router"

import { RekapPage } from "./rekap/-page"

export const Route = createFileRoute("/rekap")({
  head: () => ({ meta: [{ title: "Rekap | HadirinAja" }] }),
  component: RekapRoute,
})

/**
 * Rekap reads its deep-link params loosely: `employee` (Hari ini; `employee_id`
 * is the Karyawan alias), `date`, and the legacy report redirect's
 * `from`/`to`/`status`. `parseRekapSearch` drops invalid values silently, so the
 * route forwards the raw search rather than rejecting it.
 */
function RekapRoute() {
  const search = Route.useSearch() as Record<string, unknown>
  return <RekapPage search={search} />
}
