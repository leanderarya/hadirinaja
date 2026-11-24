import { Link } from "@tanstack/react-router"
import {
  CalendarRange,
  ClipboardCheck,
  MoreHorizontal,
  Timer,
} from "lucide-react"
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
}) {
  return (
    <section
      aria-label="Pilihan jadwal dan konfigurasi"
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-3 md:p-4"
    >
      <FieldGroup className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,0.6fr)_minmax(12rem,0.6fr)]">
        <div className="[&_[data-slot=button]]:!whitespace-normal [&_[data-slot=button]]:max-w-full">
          <WorkWeekControl
            weekStart={weekStart}
            onChange={onWeekChange}
            disabled={disabled}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor="scheduling-toolbar-outlet" className="text-label">
            Outlet
          </label>
          <NativeSelect
            id="scheduling-toolbar-outlet"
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
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor="scheduling-toolbar-unit" className="text-label">
              Unit bisnis
            </label>
            <NativeSelect
              id="scheduling-toolbar-unit"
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
      </FieldGroup>
      <nav
        aria-label="Pengaturan jadwal"
        className="flex min-w-0 flex-wrap gap-2"
      >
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
    </section>
  )
}

export function SchedulingActionsMenu({
  disabled = false,
  isOwner,
  onManageAssignments,
  onViewExceptions,
  onAddShift,
}: {
  disabled?: boolean
  isOwner: boolean
  onManageAssignments: () => void
  onViewExceptions: () => void
  onAddShift: () => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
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
          <DropdownMenuItem onClick={onAddShift}>Tambah shift</DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
