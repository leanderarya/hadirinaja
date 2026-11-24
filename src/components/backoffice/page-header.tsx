import type * as React from "react"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

/**
 * Nexus page header (pen "Page Header"): title with an optional count chip and
 * one-line description on the left, the page toolbar on the right. On narrow
 * screens the toolbar wraps below the title.
 */
export function PageHeader({
  title,
  count,
  description,
  actions,
  className,
}: {
  title: string
  /** Total of the page's main entity, shown as a chip beside the title. */
  count?: React.ReactNode
  description?: React.ReactNode
  /** Toolbar: secondary actions first, the one primary action last. */
  actions?: React.ReactNode
  className?: string
}) {
  return (
    <header
      className={cn(
        "flex min-w-0 flex-col gap-3 md:flex-row md:items-end md:justify-between",
        className
      )}
      data-slot="page-header"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <h1 className="text-title">{title}</h1>
          {count !== undefined && count !== null ? (
            <Badge className="text-label tabular-nums" variant="outline">
              {count}
            </Badge>
          ) : null}
        </div>
        {description ? (
          <p className="text-body text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div
          className="flex min-w-0 flex-wrap items-center gap-2 md:shrink-0 md:justify-end"
          data-slot="page-header-actions"
        >
          {actions}
        </div>
      ) : null}
    </header>
  )
}
