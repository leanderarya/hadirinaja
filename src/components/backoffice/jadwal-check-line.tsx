import { AlertTriangle } from "lucide-react"
import { Fragment } from "react"

import type { JadwalIssue } from "@/lib/backoffice/jadwal-health"
import { cn } from "@/lib/utils"

function weekFromHref(href: string): string | null {
  try {
    return new URL(href, "http://localhost").searchParams.get("week")
  } catch {
    return null
  }
}

/**
 * Compact inline scheduling health notice for the selected outlet on Jadwal.
 * Renders nothing when there are no issues.
 */
export function JadwalCheckLine({
  issues,
  currentHref,
  onSelectWeek,
  className,
}: {
  issues: JadwalIssue[]
  /** Href of the currently open Jadwal view; matching issues render as plain text. */
  currentHref?: string
  /** Client-side week switcher for issues pointing to another week. */
  onSelectWeek?: (week: string) => void
  className?: string
}) {
  if (issues.length === 0) return null

  return (
    <div
      className={cn(
        "flex items-start gap-2 text-body text-foreground",
        className
      )}
    >
      <AlertTriangle
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-warning-strong"
      />
      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
        {issues.map((issue, index) => {
          const isCurrentView = Boolean(
            currentHref && issue.href === currentHref
          )
          const targetWeek = weekFromHref(issue.href)
          return (
            <Fragment key={`${issue.outletId}:${issue.kind}`}>
              {index > 0 ? (
                <span aria-hidden="true" className="text-muted-foreground">
                  ·
                </span>
              ) : null}
              {isCurrentView ? (
                <span>{issue.message}</span>
              ) : (
                <a
                  className="-my-2.5 inline-flex min-h-11 items-center rounded-[4px] text-primary underline underline-offset-4 hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  href={issue.href}
                  onClick={(event) => {
                    // Preserve modified clicks / new-tab navigation.
                    if (
                      !onSelectWeek ||
                      !targetWeek ||
                      event.metaKey ||
                      event.altKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.button !== 0
                    ) {
                      return
                    }
                    event.preventDefault()
                    onSelectWeek(targetWeek)
                  }}
                >
                  {issue.message}
                </a>
              )}
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}
