import type { ReactNode } from "react"
import { Card } from "@/components/ui/card"

/** Panel card: 20px header with title + caption + one action, scrolling body. */
export function PanelFrame({
  title,
  caption,
  action,
  toolbar,
  children,
}: {
  title: string
  caption: ReactNode
  action?: ReactNode
  toolbar?: ReactNode
  children: ReactNode
}) {
  return (
    <Card className="flex h-full min-h-0 flex-col gap-0 overflow-hidden py-0 nexus:gap-0 motion-reduce:transition-none nexus:motion-reduce:transition-none">
      <div className="flex shrink-0 flex-col items-stretch justify-between gap-3 border-b border-border px-5 py-4 md:flex-row md:items-center md:gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-subtitle" id="lainnya-panel-title">
            {title}
          </h2>
          <p className="truncate text-caption">{caption}</p>
        </div>
        {toolbar || action ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {toolbar}
            {action}
          </div>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </Card>
  )
}

export function PanelMessage({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="grid h-full place-items-center p-6 text-center">
      <div className="flex max-w-[360px] flex-col items-center gap-2">
        {icon && (
          <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
            {icon}
          </span>
        )}
        <p className="text-label">{title}</p>
        {description && <p className="text-caption">{description}</p>}
        {action && <div className="mt-2">{action}</div>}
      </div>
    </div>
  )
}
