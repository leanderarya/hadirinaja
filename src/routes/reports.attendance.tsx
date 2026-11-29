import { createFileRoute, redirect } from "@tanstack/react-router"

import { AttendanceReportPage } from "./-reports-attendance-page"
import { validateAttendanceSearch } from "./-reports-attendance-search"
import { rekapSearchFromLegacy } from "@/lib/legacy-redirects"

export const Route = createFileRoute("/reports/attendance")({
  validateSearch: validateAttendanceSearch,
  // Retired: the attendance report moved to Rekap. `from`/`to`/`status` carry
  // over. The component stays in the tree until the page tasks land.
  beforeLoad: ({ search }) => {
    throw redirect({
      to: "/rekap",
      search: rekapSearchFromLegacy(search),
      replace: true,
    })
  },
  component: AttendanceReportPage,
})
