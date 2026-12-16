import { ChevronDown } from "lucide-react"
import { useState } from "react"
import {
  StatusBadge,
  type StatusTone,
} from "@/components/backoffice/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { cn } from "@/lib/utils"
import {
  changeStatus,
  formatDate,
  fullChangeSummary,
  fullEffectiveRules,
} from "./-rules"
import type { ChangeStatus, FullPolicyChange, Scope } from "./-types"

const STATUS_LABEL: Record<ChangeStatus, string> = {
  scheduled: "Terjadwal",
  active: "Berlaku",
  previous: "Sebelumnya",
  cancelled: "Dibatalkan",
}

const STATUS_TONE: Record<ChangeStatus, StatusTone> = {
  scheduled: "warning",
  active: "success",
  previous: "neutral",
  cancelled: "muted",
}

export function SectionHistory({
  changes,
  onCancelScheduled,
  readOnly,
  scope,
  today,
}: {
  changes: FullPolicyChange[]
  onCancelScheduled?: (change: FullPolicyChange) => void
  readOnly: boolean
  scope: Scope
  today: string
}) {
  const [open, setOpen] = useState(false)
  const items = changes
    .filter((change) => change.scope === scope)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
  const scheduledCount = items.filter(
    (change) => changeStatus(change, changes, today) === "scheduled"
  ).length

  return (
    <Collapsible className="shrink-0" onOpenChange={setOpen} open={open}>
      <Card
        aria-labelledby="section-heading-history"
        className="shrink-0 gap-0 py-0 nexus:gap-0"
        data-settings-section="history"
        role="region"
      >
        <CardHeader className="py-4">
          <CardTitle>
            <h3 id="section-heading-history">
              <CollapsibleTrigger
                className="flex w-full flex-wrap items-center gap-2 rounded-sm text-left text-lead text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                type="button"
              >
                <span>Riwayat · {items.length}</span>
                {scheduledCount > 0 && (
                  <Badge variant="warning">{scheduledCount} terjadwal</Badge>
                )}
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    "ml-auto size-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-out motion-reduce:transition-none",
                    open && "rotate-180"
                  )}
                />
              </CollapsibleTrigger>
            </h3>
          </CardTitle>
        </CardHeader>

        <CollapsibleContent>
          <CardContent className="border-t border-border p-0">
            <ol className="flex flex-col divide-y divide-border">
              {items.length === 0 && (
                <li className="px-5 py-3 text-caption">
                  {scope === "org"
                    ? "Belum ada perubahan aturan semua outlet."
                    : "Belum ada perubahan. Outlet ini ikut semua outlet."}
                </li>
              )}
              {items.map((change) => {
                const status = changeStatus(change, changes, today)
                const previous = fullEffectiveRules(
                  changes.filter((item) => item.id !== change.id),
                  scope,
                  change.effectiveFrom
                )
                const metaParts = [change.actor, change.reason].filter(Boolean)
                return (
                  <li
                    className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-start sm:justify-between"
                    data-change-status={status}
                    key={change.id}
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge tone={STATUS_TONE[status]}>
                          {STATUS_LABEL[status]}
                        </StatusBadge>
                        <span className="text-label">
                          berlaku {formatDate(change.effectiveFrom)}
                        </span>
                      </span>
                      <span className="text-body text-foreground">
                        {fullChangeSummary(change.values, previous, scope)}
                      </span>
                      {metaParts.length > 0 && (
                        <span className="text-caption">
                          {metaParts.join(" · ")}
                        </span>
                      )}
                    </div>
                    {status === "scheduled" &&
                      !readOnly &&
                      (onCancelScheduled ? (
                        <Button
                          className="min-h-11 w-full shrink-0 sm:min-h-8 sm:w-auto"
                          onClick={() => onCancelScheduled(change)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Batalkan
                        </Button>
                      ) : (
                        <span className="shrink-0 text-caption">
                          Tidak dapat dibatalkan
                        </span>
                      ))}
                  </li>
                )
              })}
            </ol>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  )
}
