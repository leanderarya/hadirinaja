import { MapPin } from "lucide-react"

import { DetailSection } from "@/components/backoffice/detail-section"
import { StatusBadge } from "@/components/backoffice/status-badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import { EmployeeAvatar, LocationChip, PRESENCE_TONE } from "./-board"
import {
  type Employee,
  type Evidence,
  OUTLETS,
  REVIEW_LABEL,
  TODAY,
} from "./-fixture"
import {
  type BoardRow,
  formatDuration,
  formatTime,
  PRESENCE_LABEL,
} from "./-model"
import { AttendancePhoto } from "./-photo"

export function rekapHref(employeeId: string, range?: "7d") {
  const params = new URLSearchParams({ employee: employeeId, date: TODAY })
  if (range) params.set("range", range)
  return `/dev-backoffice-rekap?${params}`
}

function EvidenceCard({
  employee,
  evidence,
  label,
  radius,
}: {
  evidence: Evidence | null
  employee: Employee
  label: "Masuk" | "Keluar"
  radius: number
}) {
  return (
    <figure className="flex min-w-0 flex-col gap-2">
      {evidence ? (
        <AttendancePhoto
          date={TODAY}
          employee={employee}
          evidence={evidence}
          size="lg"
          type={label === "Masuk" ? "check_in" : "check_out"}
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
            <span className="text-caption text-muted-foreground tabular-nums">
              Akurasi GPS ±{evidence.accuracy_meters} m
            </span>
          </>
        )}
      </figcaption>
    </figure>
  )
}

export function AttendanceDetailSheet({
  now,
  onClose,
  readOnly,
  row,
}: {
  now: Date
  onClose: () => void
  readOnly: boolean
  row: BoardRow | null
}) {
  const outlet =
    row && OUTLETS.find((item) => item.id === row.employee.outlet_id)
  return (
    <Sheet
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      open={row !== null}
    >
      <SheetContent className="sheet-above-review-fab w-[440px] gap-0 overflow-y-auto data-[side=right]:sm:max-w-[440px]">
        {row && outlet && (
          <>
            <SheetHeader className="flex-row items-center gap-3 p-5 pr-14">
              <EmployeeAvatar name={row.employee.name} size="md" />
              <div className="flex min-w-0 flex-col gap-1">
                <SheetTitle className="truncate text-subtitle">
                  {row.employee.name}
                </SheetTitle>
                <SheetDescription className="text-caption">
                  {row.employee.role} · {outlet.name}
                </SheetDescription>
              </div>
            </SheetHeader>
            <div className="flex flex-col gap-5 px-5 pb-5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={PRESENCE_TONE[row.presence]}>
                  {PRESENCE_LABEL[row.presence]}
                </StatusBadge>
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
              {row.indicators.length > 0 && (
                <ul className="flex flex-col gap-1 rounded-[8px] bg-warning-soft px-3 py-2 text-caption text-warning-strong">
                  {row.indicators.map((item) => (
                    <li key={item}>{REVIEW_LABEL[item]}</li>
                  ))}
                </ul>
              )}

              <DetailSection
                id="sesi-hari-ini"
                idPrefix="hari-ini"
                title="Sesi hari ini"
              >
                {row.session ? (
                  <div className="grid grid-cols-2 gap-4">
                    <EvidenceCard
                      employee={row.employee}
                      evidence={row.session.check_in}
                      label="Masuk"
                      radius={outlet.radius_meters}
                    />
                    <EvidenceCard
                      employee={row.employee}
                      evidence={row.session.check_out}
                      label="Keluar"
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
                <div
                  aria-label={`Peta ${outlet.name}, radius ${outlet.radius_meters} m`}
                  className="relative grid h-32 place-items-center overflow-hidden rounded-[8px] border border-border bg-muted"
                  role="img"
                >
                  <span className="absolute size-24 rounded-full border-2 border-dashed border-chart-1/50" />
                  <MapPin aria-hidden="true" className="size-5 text-chart-1" />
                  <span className="absolute bottom-2 left-3 text-caption text-muted-foreground">
                    {outlet.name} · radius {outlet.radius_meters} m
                  </span>
                </div>
              </DetailSection>

              <div className="flex flex-wrap gap-2">
                {!readOnly && (
                  <a
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" })
                    )}
                    href={rekapHref(row.employee.id)}
                  >
                    Ubah jam
                  </a>
                )}
                <a
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "sm" })
                  )}
                  href={rekapHref(row.employee.id, "7d")}
                >
                  Lihat 7 hari terakhir
                </a>
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
