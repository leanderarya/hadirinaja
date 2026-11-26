import { ImageOff, TriangleAlert, UserRound } from "lucide-react"

import { SelectableRow } from "@/components/backoffice/selectable-row"
import {
  StatusBadge,
  type StatusTone,
} from "@/components/backoffice/status-badge"
import { cn } from "@/lib/utils"
import type { Evidence } from "./-fixture"
import { REVIEW_LABEL } from "./-fixture"
import {
  type BoardRow,
  formatDuration,
  formatTime,
  initials,
  type OutletGroup,
  PRESENCE_LABEL,
  type Presence,
} from "./-model"

export const PRESENCE_TONE: Record<Presence, StatusTone> = {
  bekerja: "success",
  pulang: "muted",
  belum: "neutral",
}

export const COLUMNS =
  "grid-cols-[32px_minmax(0,1fr)_48px_64px_32px_152px] gap-3"

export function EmployeeAvatar({
  name,
  size = "sm",
}: {
  name: string
  size?: "sm" | "md"
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-secondary font-semibold text-secondary-foreground tabular-nums",
        size === "sm" ? "size-8 text-[11px]" : "size-10 text-[13px]"
      )}
    >
      {initials(name)}
    </span>
  )
}

/** Stand-in for the check-in selfie (no real photos offline). */
export function PhotoThumb({
  evidence,
  label,
  size = "sm",
}: {
  evidence: Evidence | null
  label: string
  size?: "sm" | "lg"
}) {
  const box =
    size === "sm" ? "size-8 rounded-[6px]" : "aspect-[4/3] w-full rounded-[8px]"
  if (!evidence) return <span aria-hidden="true" className={box} />
  if (!evidence.photo_url)
    return (
      <span
        aria-label={`${label}: tidak ada foto`}
        className={cn(
          "grid place-items-center border border-dashed border-border-strong text-muted-foreground",
          box
        )}
        role="img"
      >
        <ImageOff aria-hidden="true" className="size-3.5" />
      </span>
    )
  return (
    <span
      aria-label={`${label} ${formatTime(evidence.at)}`}
      className={cn(
        "grid place-items-end justify-center overflow-hidden bg-gradient-to-b from-muted to-secondary text-muted-foreground",
        box
      )}
      data-photo=""
      role="img"
    >
      <UserRound
        aria-hidden="true"
        className={size === "sm" ? "-mb-1 size-6" : "-mb-3 size-28"}
        strokeWidth={1.25}
      />
    </span>
  )
}

export function LocationChip({
  evidence,
  radius,
}: {
  evidence: Evidence | null
  radius: number
}) {
  if (!evidence)
    return <span className="text-caption text-muted-foreground">—</span>
  const outside = evidence.distance_meters > radius
  return (
    <StatusBadge
      className="w-fit tabular-nums"
      tone={outside ? "warning" : "neutral"}
    >
      {outside ? "Di luar radius" : "Dalam radius"} · {evidence.distance_meters}{" "}
      m
    </StatusBadge>
  )
}

function Row({
  now,
  onSelect,
  radius,
  row,
  selected,
}: {
  now: Date
  onSelect: (id: string) => void
  radius: number
  row: BoardRow
  selected: boolean
}) {
  const { employee, session, presence, indicators } = row
  return (
    <li>
      <SelectableRow
        aria-label={`${employee.name}, ${PRESENCE_LABEL[presence]}`}
        className={cn(
          "grid min-h-16 items-center border-b border-b-border py-2.5 pr-5 pl-[17px]",
          COLUMNS
        )}
        data-employee={employee.id}
        onSelect={() => onSelect(employee.id)}
        selected={selected}
      >
        <EmployeeAvatar name={employee.name} />
        <span className="flex min-w-0 flex-col items-start gap-1">
          <span className="max-w-full truncate text-label">
            {employee.name}
          </span>
          <StatusBadge tone={PRESENCE_TONE[presence]}>
            {PRESENCE_LABEL[presence]}
          </StatusBadge>
          {indicators.length > 0 && (
            <span className="flex max-w-full items-center gap-1 text-caption text-warning-strong">
              <TriangleAlert aria-hidden="true" className="size-3 shrink-0" />
              <span className="truncate">
                {indicators.map((item) => REVIEW_LABEL[item]).join(" · ")}
              </span>
            </span>
          )}
        </span>
        <span className="text-[12px] tabular-nums">
          {session ? formatTime(session.check_in_at) : "—"}
        </span>
        <span
          className={cn(
            "text-[12px] tabular-nums",
            session && !session.check_out_at && "text-muted-foreground"
          )}
          data-duration={session && !session.check_out_at ? "" : undefined}
        >
          {!session
            ? "—"
            : session.check_out_at
              ? formatTime(session.check_out_at)
              : formatDuration(session.check_in_at, now)}
        </span>
        <PhotoThumb evidence={session?.check_in ?? null} label="Foto masuk" />
        <LocationChip evidence={session?.check_in ?? null} radius={radius} />
      </SelectableRow>
    </li>
  )
}

export function AttendanceBoard({
  emptyLabel,
  groups,
  now,
  onSelect,
  selectedId,
}: {
  emptyLabel: string
  groups: OutletGroup[]
  now: Date
  onSelect: (id: string) => void
  selectedId: string | null
}) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto" id="papan-kehadiran">
      <div
        aria-hidden="true"
        className={cn(
          "sticky top-0 z-20 grid h-8 items-center bg-muted pr-5 pl-5 text-overline",
          COLUMNS
        )}
      >
        <span />
        <span>Karyawan</span>
        <span>Masuk</span>
        <span>Keluar</span>
        <span>Foto</span>
        <span>Lokasi masuk</span>
      </div>
      {groups.map((group) => (
        <section
          aria-labelledby={`grup-${group.outlet.id}`}
          data-outlet-group={group.outlet.id}
          key={group.outlet.id}
        >
          <div className="sticky top-8 z-10 flex items-center gap-3 border-b border-b-border bg-card px-5 py-2">
            <h3 className="text-label" id={`grup-${group.outlet.id}`}>
              {group.outlet.name}
            </h3>
            <span className="ml-auto text-caption tabular-nums">
              {group.total
                ? `${group.present} dari ${group.total} hadir`
                : "Tidak ada karyawan aktif"}
            </span>
            <span
              aria-hidden="true"
              className="h-1.5 w-12 overflow-hidden rounded-full bg-muted"
            >
              <span
                className="block h-full rounded-full bg-chart-1"
                style={{
                  width: `${group.total ? (group.present / group.total) * 100 : 0}%`,
                }}
              />
            </span>
          </div>
          {group.rows.length ? (
            <ul aria-label={`Karyawan ${group.outlet.name}`}>
              {group.rows.map((row) => (
                <Row
                  key={row.employee.id}
                  now={now}
                  onSelect={onSelect}
                  radius={group.outlet.radius_meters}
                  row={row}
                  selected={selectedId === row.employee.id}
                />
              ))}
            </ul>
          ) : (
            <p className="border-b border-b-border px-5 py-3 text-caption text-muted-foreground">
              {group.total
                ? emptyLabel
                : "Belum ada karyawan aktif di outlet ini."}
            </p>
          )}
        </section>
      ))}
    </div>
  )
}
