import { MapPin } from "lucide-react"

import { DetailSection } from "@/components/backoffice/detail-section"
import { AttendancePhoto } from "@/components/backoffice/hari-ini/attendance-photo"
import {
  EmployeeAvatar,
  formatHariIniIndicator,
  LocationChip,
  type PhotoArt,
  type PhotoContext,
  PRESENCE_TONE,
} from "@/components/backoffice/hari-ini/board"
import { StatusBadge } from "@/components/backoffice/status-badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  type BoardRow,
  crossOutletReasonLabel,
  formatDuration,
  formatTime,
  type HariIniEvidence,
  PRESENCE_LABEL,
} from "@/lib/backoffice/hari-ini"
import { cn } from "@/lib/utils"

function EvidenceCard({
  art,
  evidence,
  label,
  photo,
  radius,
}: {
  art: PhotoArt | undefined
  evidence: HariIniEvidence | null
  label: "Masuk" | "Keluar"
  photo: PhotoContext
  radius: number | null
}) {
  const type = label === "Masuk" ? "check_in" : "check_out"
  return (
    <figure className="flex min-w-0 flex-col gap-2">
      {evidence ? (
        <AttendancePhoto
          ariaTime={formatTime(evidence.at)}
          art={art}
          evidence={evidence}
          photoUrl={photo.photoUrl}
          size="lg"
          type={type}
        />
      ) : (
        <span className="grid aspect-[4/3] w-full place-items-center rounded-[8px] border border-dashed border-border text-caption text-muted-foreground">
          Belum absen keluar
        </span>
      )}
      <figcaption className="flex flex-col gap-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-label">{label}</span>
          <span className="text-label tabular-nums">
            {evidence ? formatTime(evidence.at) : "—"}
          </span>
        </span>
        {evidence && (
          <>
            <LocationChip evidence={evidence} radius={radius} />
            {evidence.accuracy_meters !== null && (
              <span className="text-caption text-muted-foreground tabular-nums">
                Akurasi GPS ±{evidence.accuracy_meters} m
              </span>
            )}
          </>
        )}
      </figcaption>
    </figure>
  )
}

export function AttendanceDetailSheet({
  canCorrect,
  date,
  links,
  now,
  onClose,
  photo,
  row,
}: {
  /** Owner-only: the "Ubah jam" entry point into Rekap. */
  canCorrect: boolean
  /** The board's work date (`YYYY-MM-DD`, WIB). */
  date: string | undefined
  /** Rekap deep-link builder (production vs preview). */
  links: {
    rekap: (params: { employee: string; date?: string }) => string
    jadwal?: (params: { outletId: string; date: string }) => string | null
  }
  now: Date
  onClose: () => void
  photo: PhotoContext
  row: BoardRow | null
}) {
  const outlet = row?.outlet ?? null
  const crossOutletChip = row?.session?.home_outlet
    ? row.session.home_outlet.name
      ? `Beda outlet · dari ${row.session.home_outlet.name}`
      : "Beda outlet"
    : row?.indicators.includes("cross_outlet_checkin")
      ? "Beda outlet"
      : null
  const crossOutletReason = crossOutletReasonLabel(
    row?.session?.cross_outlet_reason
  )
  const remainingIndicators = crossOutletChip
    ? (row?.indicators ?? []).filter((item) => item !== "cross_outlet_checkin")
    : (row?.indicators ?? [])
  return (
    <Sheet
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      open={row !== null}
    >
      <SheetContent className="sheet-above-review-fab gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:w-[440px] data-[side=right]:sm:max-w-[440px]">
        {row && outlet && (
          <>
            <SheetHeader className="flex-row items-center gap-3 p-5 pr-14">
              <EmployeeAvatar name={row.employee.name} size="md" />
              <div className="flex min-w-0 flex-col gap-1">
                <SheetTitle className="truncate text-subtitle">
                  {row.employee.name}
                </SheetTitle>
                <SheetDescription className="text-caption">
                  {outlet.name}
                </SheetDescription>
              </div>
            </SheetHeader>
            <div className="flex flex-col gap-5 px-5 pb-5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={PRESENCE_TONE[row.presence]}>
                  {PRESENCE_LABEL[row.presence]}
                </StatusBadge>
                {crossOutletChip && (
                  <StatusBadge className="max-w-full" tone="warning">
                    <span className="truncate">{crossOutletChip}</span>
                  </StatusBadge>
                )}
                {row.indicators.includes("location_low_accuracy") && (
                  <StatusBadge tone="warning">Akurasi rendah</StatusBadge>
                )}
                {row.session && (
                  <span className="text-caption text-muted-foreground tabular-nums">
                    {row.session.check_out_at ? "Durasi " : "Sudah "}
                    {formatDuration(
                      row.session.check_in_at,
                      row.session.check_out_at ?? now
                    )}
                  </span>
                )}
              </div>
              {(crossOutletChip && crossOutletReason) ||
              remainingIndicators.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {crossOutletChip && crossOutletReason && (
                    <div className="flex flex-col gap-1 rounded-[8px] bg-warning-soft px-3 py-2 text-caption text-warning-strong">
                      <span>
                        Alasan: {crossOutletReason}
                        {row.session?.cross_outlet_note
                          ? ` — ${row.session.cross_outlet_note}`
                          : ""}
                      </span>
                    </div>
                  )}
                  {remainingIndicators.length > 0 && (
                    <ul className="flex flex-col gap-1 rounded-[8px] bg-warning-soft px-3 py-2 text-caption text-warning-strong">
                      {remainingIndicators.map((item) => {
                        const unscheduledHref =
                          item === "duration_unscheduled" && date
                            ? links.jadwal?.({
                                outletId: row.outlet.id,
                                date,
                              })
                            : null
                        return (
                          <li key={item}>
                            {unscheduledHref ? (
                              <a
                                className="underline underline-offset-2 hover:text-foreground"
                                href={unscheduledHref}
                              >
                                {formatHariIniIndicator(item)}
                              </a>
                            ) : (
                              formatHariIniIndicator(item)
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              ) : null}

              <DetailSection
                id="sesi-hari-ini"
                idPrefix="hari-ini"
                title="Sesi hari ini"
              >
                {row.session ? (
                  <div className="grid grid-cols-2 gap-4">
                    <EvidenceCard
                      art={photo.artFor?.(row.employee)}
                      evidence={row.session.check_in}
                      label="Masuk"
                      photo={photo}
                      radius={outlet.radius_meters}
                    />
                    <EvidenceCard
                      art={photo.artFor?.(row.employee)}
                      evidence={row.session.check_out}
                      label="Keluar"
                      photo={photo}
                      radius={outlet.radius_meters}
                    />
                  </div>
                ) : (
                  <p className="text-caption text-muted-foreground">
                    Belum absen hari ini.
                  </p>
                )}
              </DetailSection>

              <DetailSection id="lokasi" idPrefix="hari-ini" title="Lokasi">
                {/* Outlet point and radius only: the employee's position is not exposed. */}
                <div className="flex flex-col gap-2">
                  <div
                    aria-label={`Peta ${outlet.name}, radius ${outlet.radius_meters ?? "tidak diketahui"} m`}
                    className="relative grid h-32 place-items-center overflow-hidden rounded-[8px] border border-border bg-muted"
                    role="img"
                  >
                    <span className="absolute size-24 rounded-full border-2 border-dashed border-chart-1/50" />
                    <MapPin
                      aria-hidden="true"
                      className="size-5 text-chart-1"
                    />
                  </div>
                  <p className="text-caption text-muted-foreground">
                    {outlet.name}
                    {outlet.radius_meters !== null
                      ? ` · radius ${outlet.radius_meters} m`
                      : ""}
                  </p>
                </div>
              </DetailSection>

              <div className="flex flex-wrap gap-2">
                {canCorrect && (
                  <a
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" })
                    )}
                    href={links.rekap({ employee: row.employee.id, date })}
                  >
                    Ubah jam
                  </a>
                )}
                <a
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "sm" })
                  )}
                  href={links.rekap({ employee: row.employee.id })}
                >
                  Lihat rekap
                </a>
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
