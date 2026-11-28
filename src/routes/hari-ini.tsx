import { createFileRoute } from "@tanstack/react-router"

import { HariIniPage } from "./hari-ini/-page"

export const Route = createFileRoute("/hari-ini")({
  head: () => ({ meta: [{ title: "Hari ini | HadirinAja" }] }),
  component: HariIniPage,
})
