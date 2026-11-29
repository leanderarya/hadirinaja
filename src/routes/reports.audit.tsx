import { createFileRoute, redirect } from "@tanstack/react-router"

import { AuditTrailPage } from "./-reports-audit-page"
import { validateAuditSearch } from "./-reports-audit-search"

export const Route = createFileRoute("/reports/audit")({
  validateSearch: validateAuditSearch,
  // Retired: the audit trail merged into Lainnya → Riwayat aktivitas.
  beforeLoad: () => {
    throw redirect({ to: "/lainnya", replace: true })
  },
  component: AuditTrailPage,
})
