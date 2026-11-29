import { createFileRoute, redirect } from "@tanstack/react-router"

import { WorkspaceEntry } from "./-workspace-page"
import { organizationSearch } from "@/lib/organization-explorer"

export const Route = createFileRoute("/workspace")({
  validateSearch: organizationSearch,
  // Retired: the workspace split into Karyawan and Outlet. The component stays
  // in the tree until T4/T5 replace it.
  beforeLoad: () => {
    throw redirect({ to: "/karyawan", replace: true })
  },
  component: WorkspaceEntry,
})
