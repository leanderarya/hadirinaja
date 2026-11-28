import { createFileRoute, redirect } from "@tanstack/react-router"

/** The /reports hub is retired; Ringkasan became Hari ini. */
export const Route = createFileRoute("/reports")({
  beforeLoad: () => {
    throw redirect({ to: "/hari-ini", replace: true })
  },
})
