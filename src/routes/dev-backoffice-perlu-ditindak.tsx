import { createFileRoute, notFound } from "@tanstack/react-router"

import { PerluDitindakPreview } from "./dev-backoffice-perlu-ditindak/-preview"

export const Route = createFileRoute("/dev-backoffice-perlu-ditindak")({
  // URL-driven fixture state is read on the client; skip SSR to avoid hydration mismatches.
  ssr: false,
  validateSearch: (search: Record<string, unknown>) => ({
    stage: typeof search.stage === "string" ? search.stage : "decision",
    type: typeof search.type === "string" ? search.type : "all",
    outlet: typeof search.outlet === "string" ? search.outlet : "all",
    q: typeof search.q === "string" ? search.q : "",
    case: typeof search.case === "string" ? search.case : "",
  }),
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({ meta: [{ title: "Pratinjau Perlu ditindak | HadirinAja" }] }),
  component: PerluDitindakPreview,
})
