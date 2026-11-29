import type { ReactNode } from "react"

import {
  type BackofficeRoute,
  BackofficeShell,
  type BackofficeShellSession,
  backofficeNavSections,
} from "./backoffice-shell"

export type {
  BackofficeNavItem,
  BackofficeNavSection,
  BackofficeRoute,
  BackofficeShellSession,
} from "./backoffice-shell"

/** The DEV preview URL for each module (`/dev-backoffice-<module>`). */
export function previewHref(route: BackofficeRoute) {
  return `/dev-backoffice-${route}`
}

/**
 * The final menu (ia-proposal.md §1): Presensi · Organisasi · Lainnya, with
 * every module pointing at its DEV preview route.
 */
export const BACKOFFICE_NAV_SECTIONS = backofficeNavSections(previewHref)

/**
 * DEV-only wrapper around the production `BackofficeShell`: same markup, plus
 * the fixture-state popover slot and `/dev-backoffice-*` links.
 */
export function BackofficePreviewShell({
  activeRoute,
  children,
  counts,
  devControls,
  organization = "Organisasi Contoh",
  session,
}: {
  activeRoute: BackofficeRoute
  children: ReactNode
  /** Badge counts per nav item, e.g. `{ "perlu-ditindak": 4 }`. */
  counts?: Partial<Record<BackofficeRoute, number>>
  /** Header DEV controls, normally a `<DevStatePopover>`. */
  devControls?: ReactNode
  organization?: string
  session?: BackofficeShellSession | null
}) {
  return (
    <BackofficeShell
      activeRoute={activeRoute}
      counts={counts}
      headerControls={devControls}
      homeHref={previewHref("hari-ini")}
      hrefFor={previewHref}
      organization={organization}
      session={session}
    >
      {children}
    </BackofficeShell>
  )
}
