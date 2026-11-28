import { createFileRoute } from "@tanstack/react-router"

import { RekapPage } from "./rekap/-page"

export const Route = createFileRoute("/rekap")({
  head: () => ({ meta: [{ title: "Rekap | HadirinAja" }] }),
  component: RekapPage,
})
