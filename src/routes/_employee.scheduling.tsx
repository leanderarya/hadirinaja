import { createFileRoute } from "@tanstack/react-router"
import { schedulingSearch } from "@/lib/scheduling-search"
import { SchedulingPage } from "./-employee-schedule/-page"

export const Route = createFileRoute("/_employee/scheduling")({
  validateSearch: schedulingSearch,
  component: SchedulingPage,
})
