import type { ComponentProps } from "react"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

/** Colour semantics for a status, independent of the domain. */
export type StatusTone = "success" | "info" | "warning" | "neutral" | "muted"

export const STATUS_TONE_VARIANT = {
  success: "success",
  info: "info",
  warning: "warning",
  neutral: "neutral",
  muted: "outline",
} as const satisfies Record<StatusTone, string>

/**
 * Status as text + colour (never colour only). Each module keeps its own
 * `Record<Status, StatusTone>` so the mapping is reviewable in one place.
 */
export function StatusBadge({
  className,
  tone,
  ...props
}: Omit<ComponentProps<typeof Badge>, "variant"> & { tone: StatusTone }) {
  return (
    <Badge
      className={cn(tone === "muted" && "text-muted-foreground", className)}
      data-tone={tone}
      variant={STATUS_TONE_VARIANT[tone]}
      {...props}
    />
  )
}
