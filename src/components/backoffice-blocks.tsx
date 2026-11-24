import { Info, type LucideIcon } from "lucide-react"
import type * as React from "react"

import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

/*
 * Nexus bento blocks (DESIGN.md §5). They compose the shadcn Card so the
 * backoffice theme supplies radius, padding, hairline and shadow.
 */

type StatCardProps = {
  label: string
  value: React.ReactNode
  icon?: LucideIcon
  /** Short definition of the metric, shown in an info tooltip. */
  info?: string
  /** Inline status chip beside the value, e.g. a Badge. */
  badge?: React.ReactNode
  /** One line of supporting context under the value. */
  hint?: React.ReactNode
  /** Optional visual on the trailing edge, such as a ratio ring. */
  visual?: React.ReactNode
  className?: string
}

export function StatCard({
  label,
  value,
  icon: Icon,
  info,
  badge,
  hint,
  visual,
  className,
}: StatCardProps) {
  return (
    <Card className={cn("min-w-0", className)}>
      <CardContent className="flex min-w-0 items-center gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <p className="flex min-w-0 items-center gap-2 text-label text-muted-foreground">
              {Icon ? (
                <Icon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-text-tertiary"
                />
              ) : null}
              <span className="truncate">{label}</span>
            </p>
            {info ? (
              <Tooltip>
                <TooltipTrigger
                  aria-label={`Tentang ${label}`}
                  className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-text-tertiary transition-colors duration-150 ease-out hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Info aria-hidden="true" className="size-3.5" />
                </TooltipTrigger>
                <TooltipContent>{info}</TooltipContent>
              </Tooltip>
            ) : null}
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <p className="text-display tabular-nums">{value}</p>
            {badge}
          </div>
          {hint ? <p className="text-caption">{hint}</p> : null}
        </div>
        {visual ? <div className="shrink-0">{visual}</div> : null}
      </CardContent>
    </Card>
  )
}

type PanelCardProps = {
  title: string
  icon?: LucideIcon
  description?: React.ReactNode
  /** Compact controls on the header's trailing edge (filter, sort, menu). */
  actions?: React.ReactNode
  children: React.ReactNode
  className?: string
  contentClassName?: string
}

export function PanelCard({
  title,
  icon: Icon,
  description,
  actions,
  children,
  className,
  contentClassName,
}: PanelCardProps) {
  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader>
        <CardTitle className="flex min-w-0 items-center gap-2">
          {Icon ? (
            <Icon
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
          ) : null}
          <span className="truncate">{title}</span>
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {actions ? (
          <CardAction className="flex items-center gap-1.5">
            {actions}
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className={cn("min-w-0", contentClassName)}>
        {children}
      </CardContent>
    </Card>
  )
}

type RateBarProps = {
  /** 0 to 100. Values outside the range are clamped. */
  value: number
  label: string
  /** Visible value text; defaults to a rounded percentage. */
  valueText?: string
  className?: string
}

export function RateBar({ value, label, valueText, className }: RateBarProps) {
  const clamped = Math.min(100, Math.max(0, value))
  const text = valueText ?? `${Math.round(clamped)}%`

  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div
        aria-label={label}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={clamped}
        aria-valuetext={text}
        className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-chart-track sm:w-20"
        role="progressbar"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-200 ease-out"
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="text-caption tabular-nums">{text}</span>
    </div>
  )
}
