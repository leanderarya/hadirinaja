import { createFileRoute, redirect } from "@tanstack/react-router"

/** Retired: outlet calendar moved into `/jadwal`. */
export const Route = createFileRoute("/settings_/outlet-calendar")({
  beforeLoad: () => {
    throw redirect({ to: "/jadwal", replace: true })
  },
})
