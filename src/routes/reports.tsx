import { createFileRoute } from "@tanstack/react-router"

/**
 * Retired /reports layout. Each child route redirects on its own:
 * /reports → /hari-ini, /reports/attendance → /rekap, /reports/audit → /lainnya.
 * A redirect here would run first and send every child to /hari-ini.
 */
export const Route = createFileRoute("/reports")({})
