import { createFileRoute } from "@tanstack/react-router"
import { AttendancePage } from "./-employee-attendance/-page"

export const Route = createFileRoute("/_employee/attendance")({
  component: AttendancePage,
})
