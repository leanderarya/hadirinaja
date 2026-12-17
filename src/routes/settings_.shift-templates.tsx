import { createFileRoute, redirect } from "@tanstack/react-router"

/** Retired: shift templates moved into `/jadwal`. */
export const Route = createFileRoute("/settings_/shift-templates")({
  beforeLoad: () => {
    throw redirect({ to: "/jadwal", replace: true })
  },
})
