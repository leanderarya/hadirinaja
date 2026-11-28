import { createFileRoute } from "@tanstack/react-router"

import { LainnyaPage } from "./lainnya/-page"

export const Route = createFileRoute("/lainnya")({
  head: () => ({ meta: [{ title: "Lainnya | HadirinAja" }] }),
  component: LainnyaPage,
})
