import { TriangleAlert } from "lucide-react"

import {
  AttendancePhoto,
  type PhotoType,
} from "@/components/backoffice/hari-ini/attendance-photo"
import { SelectableRow } from "@/components/backoffice/selectable-row"
import {
  StatusBadge,
  type StatusTone,
} from "@/components/backoffice/status-badge"
import {
  crossOutletReasonLabel,
  formatDuration,
  formatTime,
  type HariIniEmployee,
  type HariIniEvidence,
  initials,
  type OutletGroup,
  PRESENCE_LABEL,
  type Presence,
  reviewIndicatorLabel,
} from "@/lib/backoffice/hari-ini"
import { cn } from "@/lib/utils"

export const PRESENCE_TONE: Record<Presence, StatusTone> = {
  bekerja: "success",
  pulang: "muted",
  belum: "neutral",
}

export function formatHariIniIndicator(value: string): string {
  if (value === "location_low_accuracy") return "Akurasi rendah"
  if (value === "location_outside_range") return "Lokasi di luar radius"
  return reviewIndicatorLabel(value)
}

export const COLUMNS =
  "grid-cols-[32px_minmax(0,1fr)] gap-3 md:grid-cols-[32px_minmax(0,1fr)_48px_64px_32px_152px]"

/** Photo source and generated-art settings shared by the board and detail. */
export type PhotoContext = {
  /** Auth-aware URL for an event's evidence binary; absent in the preview. */
  photoUrl?: (eventId: string) => string
  /** Preview-only: generated art settings for one employee. */
  artFor?: (employee: HariIniEmployee) => PhotoArt | undefined
}

export type PhotoArt = { date: string; employeeId: string; outletId: string }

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

/**
 * "Dalam/Di luar radius · N m" for one evidence record. No chip when the
 * server could not compute a distance, or when the outlet has no radius yet:
 * without both we cannot say whether the record was inside.
 */
export function LocationChip({
  evidence,
  radius,
}: {
  evidence: HariIniEvidence | null
  radius: number | null
}) {
  if (!evidence || evidence.distance_meters === null || radius === null)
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
  photo,
  radius,
  row,
  selected,
}: {
  now: Date
  onSelect: (id: string) => void
  photo: PhotoContext
  radius: number | null
  row: OutletGroup["rows"][number]
  selected: boolean
}) {
  const { employee, session, presence, indicators } = row
  const crossOutletChip = session?.home_outlet
    ? session.home_outlet.name
      ? `Beda outlet · dari ${session.home_outlet.name}`
      : "Beda outlet"
    : indicators.includes("cross_outlet_checkin")
      ? "Beda outlet"
      : null
  const crossOutletReason = crossOutletReasonLabel(session?.cross_outlet_reason)
  const visibleIndicators = crossOutletChip
    ? indicators.filter((item) => item !== "cross_outlet_checkin")
    : indicators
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
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="max-w-full truncate text-label">
              {employee.name}
            </span>
            <StatusBadge tone={PRESENCE_TONE[presence]}>
              {PRESENCE_LABEL[presence]}
            </StatusBadge>
            {crossOutletChip && (
              <StatusBadge className="max-w-full" tone="warning">
                <span className="truncate">{crossOutletChip}</span>
              </StatusBadge>
            )}
          </span>
          {crossOutletReason && (
            <span className="max-w-full truncate text-caption text-muted-foreground">
              {crossOutletReason}
              {session?.cross_outlet_note
                ? ` · ${session.cross_outlet_note}`
                : ""}
            </span>
          )}
          {visibleIndicators.length > 0 && (
            <span className="flex max-w-full items-center gap-1 text-caption text-warning-strong">
              <TriangleAlert aria-hidden="true" className="size-3 shrink-0" />
              <span className="truncate">
                {visibleIndicators.map(formatHariIniIndicator).join(" · ")}
              </span>
            </span>
          )}
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-muted-foreground md:hidden">
            <span className="tabular-nums">
              Masuk {session ? formatTime(session.check_in_at) : "—"}
              {" · "}
              {!session
                ? "Keluar —"
                : session.check_out_at
                  ? `Keluar ${formatTime(session.check_out_at)}`
                  : formatDuration(session.check_in_at, now)}
            </span>
            <LocationChip
              evidence={session?.check_in ?? null}
              radius={radius}
            />
          </span>
        </span>
        <span className="hidden text-[12px] tabular-nums md:block">
          {session ? formatTime(session.check_in_at) : "—"}
        </span>
        <span
          className={cn(
            "hidden text-[12px] tabular-nums md:block",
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
        <span className="hidden md:block">
          <AttendancePhoto
            art={photo.artFor?.(employee)}
            ariaTime={
              session?.check_in ? formatTime(session.check_in.at) : undefined
            }
            evidence={session?.check_in ?? null}
            photoUrl={photo.photoUrl}
            type={"check_in" satisfies PhotoType}
          />
        </span>
        <span className="hidden md:block">
          <LocationChip evidence={session?.check_in ?? null} radius={radius} />
        </span>
      </SelectableRow>
    </li>
  )
}

export function AttendanceBoard({
  emptyLabel,
  groups,
  now,
  onSelect,
  photo,
  selectedId,
}: {
  emptyLabel: string
  groups: OutletGroup[]
  now: Date
  onSelect: (id: string) => void
  photo: PhotoContext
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
        <span className="hidden md:block">Masuk</span>
        <span className="hidden md:block">Keluar</span>
        <span className="hidden md:block">Foto</span>
        <span className="hidden md:block">Lokasi masuk</span>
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
                  photo={photo}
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
