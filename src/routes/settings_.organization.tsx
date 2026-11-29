import { createFileRoute, redirect } from "@tanstack/react-router"

import { organizationSearch } from "@/lib/organization-explorer"

/** Retired: outlet and structure management moved to `/outlet`. */
export const Route = createFileRoute("/settings_/organization")({
  validateSearch: organizationSearch,
  beforeLoad: () => {
    throw redirect({ to: "/outlet", replace: true })
  },
})
