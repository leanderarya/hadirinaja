import { ChevronDown } from "lucide-react"
import { type ReactNode, useState } from "react"

import { cn } from "@/lib/utils"

/**
 * One titled block in a backoffice detail pane: a named region with a
 * `text-overline` heading, 8 px heading→content. Stack sections with a 20 px
 * gap. `collapsible` turns the heading into a disclosure button (Riwayat).
 */
export function DetailSection({
  action,
  children,
  className,
  collapsible = false,
  contentId,
  defaultOpen = false,
  id,
  idPrefix = "detail",
  title,
}: {
  /** Right-aligned link or button in the heading row. */
  action?: ReactNode
  children: ReactNode
  className?: string
  collapsible?: boolean
  /** id of the collapsible content (defaults to `<idPrefix>-<id>-content`). */
  contentId?: string
  defaultOpen?: boolean
  id: string
  /** Heading ids are `<idPrefix>-<id>`; use another prefix when ids repeat. */
  idPrefix?: string
  title: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  const headingId = `${idPrefix}-${id}`
  const panelId = contentId ?? `${headingId}-content`

  const heading = (
    <h3 className="text-overline" id={headingId}>
      {collapsible ? (
        <button
          aria-controls={panelId}
          aria-expanded={open}
          className="inline-flex items-center gap-1 rounded-sm uppercase focus-visible:outline-2 focus-visible:outline-primary"
          onClick={() => setOpen((value) => !value)}
          type="button"
        >
          {title}
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-3.5 transition-transform duration-150 ease-out motion-reduce:transition-none",
              open && "rotate-180"
            )}
          />
        </button>
      ) : (
        title
      )}
    </h3>
  )

  return (
    <section
      aria-labelledby={headingId}
      className={cn("flex flex-col gap-2", className)}
      data-detail-section={id}
    >
      {action ? (
        <div className="flex items-center justify-between gap-3">
          {heading}
          {action}
        </div>
      ) : (
        heading
      )}
      {collapsible ? open && <div id={panelId}>{children}</div> : children}
    </section>
  )
}
