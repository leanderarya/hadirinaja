import { createFileRoute } from "@tanstack/react-router"
import { schedulingSearch } from "@/lib/scheduling-search"
import { SchedulingPage } from "./-scheduling-page"

export const Route = createFileRoute("/_employee/scheduling")({
  validateSearch: schedulingSearch,
  component: SchedulingPage,
})
