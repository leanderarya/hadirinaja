import { createFileRoute } from "@tanstack/react-router"

import { KaryawanPage } from "./karyawan/-page"

export const Route = createFileRoute("/karyawan")({
  head: () => ({ meta: [{ title: "Karyawan | HadirinAja" }] }),
  component: KaryawanPage,
})
