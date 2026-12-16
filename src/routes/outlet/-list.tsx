import { Building2, MapPin, Plus, RefreshCw } from "lucide-react"
import { SelectableRow } from "@/components/backoffice/selectable-row"
import { StatusBadge } from "@/components/backoffice/status-badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  effectiveRules,
  fullEffectiveRules,
  fullOverridesOn,
  hasCustomRuleOverrides,
  overridesOn,
  ruleSummary,
  scheduledChange,
  settingsRowSummary,
  whenLabel,
} from "./-rules"
import type {
  FullPolicyChange,
  Outlet,
  PolicyChange,
  Scope,
  Simulation,
} from "./-types"

const ROW = "flex flex-col gap-1 border-b border-b-border py-3 pr-4 pl-[13px]"

export function OutletList({
  canAdd,
  changes,
  fullChanges,
  outlets,
  selectedId,
  simulation,
  today,
  tomorrow,
  variant = "legacy",
  onAdd,
  onRetry,
  onSelect,
}: {
  canAdd: boolean
  changes: PolicyChange[]
  fullChanges?: FullPolicyChange[]
  outlets: Outlet[]
  selectedId: Scope
  simulation: Simulation
  today: string
  tomorrow: string
  variant?: "legacy" | "settings"
  onAdd: () => void
  onRetry: () => void
  onSelect: (id: Scope) => void
}) {
  const isSettings = variant === "settings"
  const orgTitle = isSettings ? "Semua outlet" : "Aturan organisasi"
  const activeFullChanges = fullChanges ?? []

  return (
    <section
      aria-label="Daftar outlet"
      className="col-span-12 min-h-0 min-w-0 md:col-span-4"
      id="outlet-list"
    >
      <Card className="flex h-full min-h-0 flex-col gap-0 overflow-hidden py-0 nexus:gap-0 motion-reduce:transition-none nexus:motion-reduce:transition-none">
        {simulation === "memuat" ? (
          <div
            aria-label="Memuat outlet…"
            className="flex flex-col gap-3 p-4"
            role="status"
          >
            {[0, 1, 2, 3].map((key) => (
              <Skeleton className="h-16 motion-reduce:animate-none" key={key} />
            ))}
          </div>
        ) : simulation === "gagal" ? (
          <div className="grid flex-1 place-items-center p-6 text-center">
            <div className="flex flex-col items-center gap-3">
              <p className="text-label">
                Data outlet belum dapat dimuat. Coba lagi.
              </p>
              <Button onClick={onRetry} type="button" variant="outline">
                <RefreshCw aria-hidden="true" data-icon="inline-start" />
                Coba lagi
              </Button>
            </div>
          </div>
        ) : (
          <ul aria-label="Outlet" className="min-h-0 flex-1 overflow-y-auto">
            <li>
              <SelectableRow
                className={ROW}
                id="outlet-row-org"
                onSelect={() => onSelect("org")}
                selected={selectedId === "org"}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Building2
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <span className="truncate text-label">{orgTitle}</span>
                  <OrgScheduled
                    changes={isSettings ? activeFullChanges : changes}
                    today={today}
                    tomorrow={tomorrow}
                  />
                </span>
                <span className="truncate text-caption">
                  {isSettings
                    ? settingsRowSummary(
                        fullEffectiveRules(activeFullChanges, "org", today)
                      )
                    : `${ruleSummary(effectiveRules(changes, "org", today))} · semua outlet`}
                </span>
              </SelectableRow>
            </li>
            {outlets.map((outlet) => {
              const custom = isSettings
                ? hasCustomRuleOverrides(
                    fullOverridesOn(activeFullChanges, outlet.id, today)
                  )
                : Object.keys(overridesOn(changes, outlet.id, today)).length > 0
              const scheduled = isSettings
                ? scheduledChange(activeFullChanges, outlet.id, today)
                : scheduledChange(changes, outlet.id, today)
              const summaryText = isSettings
                ? settingsRowSummary(
                    fullEffectiveRules(activeFullChanges, outlet.id, today)
                  )
                : ruleSummary(effectiveRules(changes, outlet.id, today))
              return (
                <li key={outlet.id}>
                  <SelectableRow
                    className={ROW}
                    id={`outlet-row-${outlet.id}`}
                    onSelect={() => onSelect(outlet.id)}
                    selected={selectedId === outlet.id}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <MapPin
                        aria-hidden="true"
                        className="size-4 shrink-0 text-muted-foreground"
                      />
                      <span className="truncate text-label">{outlet.name}</span>
                      <span className="ml-auto shrink-0 text-caption tabular-nums">
                        {outlet.employeeCount} karyawan
                      </span>
                    </span>
                    <span className="truncate text-caption">
                      {outlet.address || "Alamat belum diisi"}
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge tone="neutral">{summaryText}</StatusBadge>
                      {custom && (
                        <StatusBadge tone="info">Aturan khusus</StatusBadge>
                      )}
                      {scheduled && (
                        <StatusBadge tone="warning">
                          Berubah {whenLabel(scheduled.effectiveFrom, tomorrow)}
                        </StatusBadge>
                      )}
                    </span>
                  </SelectableRow>
                </li>
              )
            })}
            {outlets.length === 0 && (
              <li className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                <p className="text-subtitle">Belum ada outlet</p>
                <p className="text-caption">
                  Tambahkan outlet agar karyawan bisa absen di lokasinya.
                </p>
                {canAdd && (
                  <Button className="mt-1" onClick={onAdd} type="button">
                    <Plus aria-hidden="true" data-icon="inline-start" />
                    Tambah outlet
                  </Button>
                )}
              </li>
            )}
          </ul>
        )}
      </Card>
    </section>
  )
}

function OrgScheduled<
  T extends { scope: Scope; cancelled?: boolean; effectiveFrom: string },
>({
  changes,
  today,
  tomorrow,
}: {
  changes: T[]
  today: string
  tomorrow: string
}) {
  const scheduled = scheduledChange(changes, "org", today)
  if (!scheduled) return null
  return (
    <StatusBadge className="ml-auto shrink-0" tone="warning">
      Berubah {whenLabel(scheduled.effectiveFrom, tomorrow)}
    </StatusBadge>
  )
}
