import { Link } from "@tanstack/react-router"
import {
  CalendarRange,
  ClipboardCheck,
  MoreHorizontal,
  Timer,
} from "lucide-react"
import type { ReactNode } from "react"
import { WorkWeekControl } from "@/components/r2c/operational-blocks"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FieldGroup } from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"

type OutletChoice = { id: number; name: string }
type UnitChoice = { id: number; name: string }

export function SchedulingToolbar({
  weekStart,
  outletId,
  outlets,
  units = [],
  businessUnitId = "",
  onBusinessUnitChange,
  disabled = false,
  showTemplate = true,
  onWeekChange,
  onOutletChange,
  actions,
}: {
  weekStart: string
  outletId: string
  outlets: OutletChoice[]
  units?: UnitChoice[]
  businessUnitId?: string
  onBusinessUnitChange?: (value: string) => void
  disabled?: boolean
  showTemplate?: boolean
  onWeekChange: (value: string) => void
  onOutletChange: (value: string) => void
  actions?: ReactNode
}) {
  return (
    <section
      aria-label="Pilihan jadwal dan konfigurasi"
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border bg-card p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:gap-4 md:p-4"
    >
      <div className="col-span-2 flex min-w-0 items-center border-b border-border pb-3 md:col-span-1 md:border-b-0 md:border-e md:pb-0 md:pe-4">
        <FieldGroup className="w-full min-w-0 flex-row flex-wrap items-center gap-2">
          <WorkWeekControl
            weekStart={weekStart}
            onChange={onWeekChange}
            disabled={disabled}
          />
        </FieldGroup>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-3 md:border-e md:pe-4">
        <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2">
          <label htmlFor="scheduling-toolbar-outlet" className="sr-only">
            Outlet
          </label>
          <NativeSelect
            id="scheduling-toolbar-outlet"
            className="!h-11 min-w-0 flex-1"
            disabled={disabled}
            value={outletId}
            onChange={(event) => onOutletChange(event.target.value)}
          >
            <NativeSelectOption value="">Pilih Outlet</NativeSelectOption>
            {outlets.map((outlet) => (
              <NativeSelectOption key={outlet.id} value={String(outlet.id)}>
                {outlet.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {units.length > 0 && onBusinessUnitChange ? (
          <div className="flex min-h-11 min-w-[9rem] flex-1 items-center gap-2">
            <label
              htmlFor="scheduling-toolbar-unit"
              className="text-label shrink-0"
            >
              Unit bisnis
            </label>
            <NativeSelect
              id="scheduling-toolbar-unit"
              className="min-h-11 min-w-0 flex-1"
              disabled={disabled}
              value={businessUnitId}
              onChange={(event) => onBusinessUnitChange(event.target.value)}
            >
              <NativeSelectOption value="">
                Semua unit bisnis
              </NativeSelectOption>
              {units.map((unit) => (
                <NativeSelectOption key={unit.id} value={String(unit.id)}>
                  {unit.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        ) : null}
        <nav aria-label="Pengaturan jadwal" className="flex min-w-0 gap-2">
          {showTemplate ? (
            <Button
              className="size-11"
              size="icon"
              variant="outline"
              aria-label="Template shift"
              title="Template shift"
              render={
                <Link
                  to="/settings/shift-templates"
                  search={{
                    templateId: undefined,
                    versionId: undefined,
                    q: undefined,
                    from: undefined,
                  }}
                />
              }
            >
              <Timer aria-hidden="true" />
            </Button>
          ) : null}
          <Button
            className="size-11"
            size="icon"
            variant="outline"
            aria-label="Kebijakan presensi"
            title="Kebijakan presensi"
            render={
              <Link
                to="/settings/attendance-policy"
                search={{
                  outletId: Number(outletId) || undefined,
                  deviceId: undefined,
                  scope: "outlet",
                  date: weekStart,
                  days: 7,
                  from: undefined,
                }}
              />
            }
          >
            <ClipboardCheck aria-hidden="true" />
          </Button>
          <Button
            className="size-11"
            size="icon"
            variant="outline"
            aria-label="Kalender Outlet"
            title="Kalender Outlet"
            render={
              <Link
                to="/settings/outlet-calendar"
                search={{
                  outletId: Number(outletId) || undefined,
                  deviceId: undefined,
                  scope: "outlet",
                  date: weekStart,
                  days: 7,
                  from: undefined,
                }}
              />
            }
          >
            <CalendarRange aria-hidden="true" />
          </Button>
        </nav>
      </div>
      <div className="flex min-w-0 items-center justify-end gap-2 md:ms-auto">
        {actions}
      </div>
    </section>
  )
}

export function SchedulingActionsMenu({
  disabled = false,
  isOwner,
  onManageAssignments,
  onViewExceptions,
  onAddShift,
  showAddShift = true,
}: {
  disabled?: boolean
  isOwner: boolean
  onManageAssignments: () => void
  onViewExceptions: () => void
  onAddShift: () => void
  showAddShift?: boolean
}) {
  return (
    <div className="flex items-center gap-2">
      {isOwner && showAddShift ? (
        <Button
          type="button"
          className="min-h-11"
          variant="outline"
          disabled={disabled}
          onClick={onAddShift}
        >
          Tambah shift
        </Button>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11"
              aria-label="Aksi jadwal"
              title="Aksi jadwal"
              disabled={disabled}
            />
          }
        >
          <MoreHorizontal aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem disabled={disabled} onClick={onManageAssignments}>
            Kelola penugasan
          </DropdownMenuItem>
          <DropdownMenuItem disabled={disabled} onClick={onViewExceptions}>
            Lihat pengecualian
          </DropdownMenuItem>
          {isOwner ? (
            <DropdownMenuItem onClick={onAddShift}>
              Tambah shift
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
