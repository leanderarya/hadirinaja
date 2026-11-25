import { Building2, MapPin, Plus, RefreshCw } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  effectiveRules,
  overridesOn,
  ruleSummary,
  scheduledChange,
  whenLabel,
} from "./-fixture"
import type { Outlet, PolicyChange, Scope, Simulation } from "./-types"

const ROW =
  "flex w-full flex-col gap-1 border-b border-l-[3px] border-b-border py-3 pr-4 pl-[13px] text-left transition-[background-color,border-color] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary motion-reduce:transition-none"

export function OutletList({
  canAdd,
  changes,
  outlets,
  selectedId,
  simulation,
  onAdd,
  onRetry,
  onSelect,
}: {
  canAdd: boolean
  changes: PolicyChange[]
  outlets: Outlet[]
  selectedId: Scope
  simulation: Simulation
  onAdd: () => void
  onRetry: () => void
  onSelect: (id: Scope) => void
}) {
  const rowClass = (id: Scope) =>
    `${ROW} ${selectedId === id ? "border-l-primary bg-muted/60" : "border-l-transparent hover:bg-muted/40"}`

  return (
    <section
      aria-label="Daftar outlet"
      className="col-span-4 min-h-0 min-w-0"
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
              <button
                aria-current={selectedId === "org" ? "true" : undefined}
                className={rowClass("org")}
                id="outlet-row-org"
                onClick={() => onSelect("org")}
                type="button"
              >
                <span className="flex items-center gap-2">
                  <Building2
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <span className="truncate text-label">Aturan organisasi</span>
                  <OrgScheduled changes={changes} />
                </span>
                <span className="truncate text-caption">
                  {ruleSummary(effectiveRules(changes, "org"))} · semua outlet
                </span>
              </button>
            </li>
            {outlets.map((outlet) => {
              const custom =
                Object.keys(overridesOn(changes, outlet.id)).length > 0
              const scheduled = scheduledChange(changes, outlet.id)
              return (
                <li key={outlet.id}>
                  <button
                    aria-current={selectedId === outlet.id ? "true" : undefined}
                    className={rowClass(outlet.id)}
                    id={`outlet-row-${outlet.id}`}
                    onClick={() => onSelect(outlet.id)}
                    type="button"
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
                      {outlet.address}
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="neutral">
                        {ruleSummary(effectiveRules(changes, outlet.id))}
                      </Badge>
                      {custom && <Badge variant="info">Aturan khusus</Badge>}
                      {scheduled && (
                        <Badge variant="warning">
                          Berubah {whenLabel(scheduled.effectiveFrom)}
                        </Badge>
                      )}
                    </span>
                  </button>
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

function OrgScheduled({ changes }: { changes: PolicyChange[] }) {
  const scheduled = scheduledChange(changes, "org")
  if (!scheduled) return null
  return (
    <Badge className="ml-auto" variant="warning">
      Berubah {whenLabel(scheduled.effectiveFrom)}
    </Badge>
  )
}
