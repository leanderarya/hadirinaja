import { createFileRoute, redirect } from "@tanstack/react-router"


export const Route = createFileRoute("/settings")({
  // Retired: the settings hub split into Outlet and Lainnya.
  beforeLoad: () => {
    throw redirect({ to: "/outlet", replace: true })
  },
})
