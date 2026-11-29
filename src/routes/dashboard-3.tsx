import { createFileRoute } from "@tanstack/react-router"

import { DashboardPage } from "./-dashboard-3-page"

export const Route = createFileRoute("/dashboard-3")({
  component: DashboardPage,
})
