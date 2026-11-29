import type { LucideIcon } from "lucide-react"
import type * as React from "react"

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { cn } from "@/lib/utils"

/**
 * One empty/error/no-access surface for every backoffice list. The icon tile
 * follows the pen dialog header (40px, primary-soft, 10px radius).
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  tone = "default",
  className,
}: {
  icon: LucideIcon
  title: string
  description?: React.ReactNode
  /** Next step, e.g. "Hapus filter" or "Coba lagi". */
  action?: React.ReactNode
  /** "error" announces the state to assistive technology. */
  tone?: "default" | "error"
  className?: string
}) {
  return (
    <Empty
      className={cn("border-0", className)}
      role={tone === "error" ? "alert" : "status"}
    >
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle className="text-lead">{title}</EmptyTitle>
        {description ? (
          <EmptyDescription className="text-body">
            {description}
          </EmptyDescription>
        ) : null}
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  )
}
