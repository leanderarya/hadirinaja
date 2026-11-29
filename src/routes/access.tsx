import { createFileRoute, redirect } from "@tanstack/react-router"

import { AccessManagementPage } from "./-access-page"
import { settingsOrigin } from "@/lib/settings-navigation"

export const Route = createFileRoute("/access")({
  validateSearch: (search: Record<string, unknown>) => {
    const employeeId = Number(search.employeeId)
    return {
      ...settingsOrigin(search),
      employeeId:
        Number.isSafeInteger(employeeId) && employeeId > 0
          ? employeeId
          : undefined,
    }
  },
  // Retired: access administration lives in Karyawan → Akun & akses. The
  // component stays in the tree until T4 replaces it.
  beforeLoad: () => {
    throw redirect({ to: "/karyawan", replace: true })
  },
  component: AccessManagementPage,
})
