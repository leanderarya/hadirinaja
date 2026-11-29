import { createFileRoute } from "@tanstack/react-router"
import { EmployeeProfilePage } from "./-profile-page"

export const Route = createFileRoute("/_employee/profile")({
  head: () => ({ meta: [{ title: "Profil Karyawan | HadirinAja" }] }),
  component: EmployeeProfilePage,
})
