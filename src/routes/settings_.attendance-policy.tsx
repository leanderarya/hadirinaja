import { createFileRoute, redirect } from "@tanstack/react-router"

import { configurationSearch } from "@/lib/configuration-navigation"

/** Retired: the attendance policy merged into `/outlet`. */
export const Route = createFileRoute("/settings_/attendance-policy")({
  validateSearch: configurationSearch,
  beforeLoad: () => {
    throw redirect({ to: "/outlet", replace: true })
  },
})
