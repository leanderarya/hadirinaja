import { createFileRoute } from "@tanstack/react-router"

import { PerluDitindakPage } from "./perlu-ditindak/-page"

export const Route = createFileRoute("/perlu-ditindak")({
  head: () => ({ meta: [{ title: "Perlu ditindak | HadirinAja" }] }),
  component: PerluDitindakPage,
})
