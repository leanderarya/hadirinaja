import { createFileRoute, notFound } from "@tanstack/react-router"

import { HariIniPreview } from "./dev-backoffice-hari-ini/-preview"

export const Route = createFileRoute("/dev-backoffice-hari-ini")({
  // URL-driven fixture state is read on the client; skip SSR to avoid hydration mismatches.
  ssr: false,
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({
    meta: [{ title: "Pratinjau Absensi Hari ini | HadirinAja" }],
  }),
  component: HariIniPreview,
})
