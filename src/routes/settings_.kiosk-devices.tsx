import { createFileRoute, redirect } from "@tanstack/react-router"

import { configurationSearch } from "@/lib/configuration-navigation"

/** Retired: kiosk devices moved under `/lainnya` and stay flag-gated. */
export const Route = createFileRoute("/settings_/kiosk-devices")({
  validateSearch: configurationSearch,
  beforeLoad: () => {
    throw redirect({ to: "/lainnya", replace: true })
  },
})
