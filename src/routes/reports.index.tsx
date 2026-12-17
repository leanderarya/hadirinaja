import { createFileRoute, redirect } from "@tanstack/react-router"


export const Route = createFileRoute("/reports/")({
  // Retired: the Ringkasan dashboard is gone and Hari ini is the landing page.
  // The component stays in the tree for the offline DEV preview only.
  beforeLoad: () => {
    throw redirect({ to: "/hari-ini", replace: true })
  },
})
