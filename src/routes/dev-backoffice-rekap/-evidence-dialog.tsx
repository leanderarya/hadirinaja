import { Flag, ImageOff, Pencil } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { StatusBadge } from "@/components/backoffice/status-badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  addDays,
  dayStatus,
  daysBetween,
  type Employee,
  evidenceDistance,
  formatDay,
  outletForEmployee,
  TODAY,
} from "./-data"
import {
  EVIDENCE_LABEL,
  EvidenceImage,
  type EvidenceType,
  evidenceAvailable,
  evidenceOf,
  PREVIEW_NOW,
} from "./-photo"

/** Days shown in the filmstrip: the opened day and the 13 before it. */
export const FILMSTRIP_DAYS = 14

export type EvidenceTarget = { date: string; type: EvidenceType } | null

function expiryLabel(expiresAt: string | null) {
  if (!expiresAt) return "—"
  return formatDay(expiresAt.slice(0, 10))
}

export function EvidenceDialog({
  employee,
  target,
  readOnly,
  now = PREVIEW_NOW,
  today = TODAY,
  onClose,
  onAdjust,
  onToggleFlag,
  rangeFrom,
}: {
  employee: Employee
  target: EvidenceTarget
  readOnly: boolean
  /** Fixture clock in the preview; the real clock in production. */
  now?: number
  /** The current WIB day, for the day status. */
  today?: string
  /**
   * "Tandai perlu dicek" is a preview-only action (no backend endpoint), so the
   * production page simply omits it. "Ubah jam" appears only when the page
   * passes `onAdjust`.
   */
  onToggleFlag?: (date: string) => void
  onAdjust?: (date: string) => void
  /**
   * First day of the loaded range. Days before it are outside the fetched rows,
   * so the strip labels them as such instead of claiming "no session".
   */
  rangeFrom?: string
  onClose: () => void
}) {
  const [date, setDate] = useState(target?.date ?? "")
  const [type, setType] = useState<EvidenceType>(target?.type ?? "check_in")
  // The strip stays anchored on the day the dialog was opened from.
  const [anchor, setAnchor] = useState(target?.date ?? "")
  const selectedSlot = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!target) return
    setDate(target.date)
    setAnchor(target.date)
    setType(target.type)
  }, [target])

  // biome-ignore lint/correctness/useExhaustiveDependencies: keep the selected slot in view whenever the day changes.
  useEffect(() => {
    selectedSlot.current?.scrollIntoView?.({
      block: "nearest",
      inline: "nearest",
    })
  }, [date])

  const days = anchor
    ? daysBetween(addDays(anchor, 1 - FILMSTRIP_DAYS), anchor)
    : []
  const index = days.indexOf(date)
  const session = employee.sessions.find((item) => item.date === date)
  const evidence = evidenceOf(session, type)
  const photoAvailable = evidence ? evidenceAvailable(evidence, now) : false
  const outlet = outletForEmployee(employee)
  const status = dayStatus(session, date, today)
  const distance = evidence ? evidenceDistance(evidence, outlet) : null

  function move(step: number) {
    const next = days[index + step]
    if (next) setDate(next)
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      open={Boolean(target)}
    >
      <DialogContent
        className="overflow-hidden sm:max-w-[880px] nexus:gap-0 nexus:p-0"
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") {
            event.preventDefault()
            move(-1)
          }
          if (event.key === "ArrowRight") {
            event.preventDefault()
            move(1)
          }
        }}
      >
        <div className="flex min-w-0 flex-col gap-4 p-5">
          <DialogHeader>
            <DialogTitle>Bukti presensi</DialogTitle>
            <DialogDescription>
              {employee.name} · {formatDay(date)} · {outlet.name}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-[minmax(0,1fr)_240px] gap-5">
            <div className="relative aspect-[4/3] overflow-hidden rounded-[10px] border border-border bg-muted">
              {photoAvailable ? (
                <EvidenceImage
                  className="size-full"
                  date={date}
                  employee={employee}
                  evidence={evidence}
                  type={type}
                />
              ) : (
                <div className="flex size-full flex-col items-center justify-center gap-2 text-center">
                  <ImageOff
                    aria-hidden="true"
                    className="size-6 text-muted-foreground"
                  />
                  <p className="text-label">
                    {!session
                      ? "Tidak ada sesi"
                      : !evidence
                        ? `Belum ada absen ${EVIDENCE_LABEL[type].toLowerCase()}`
                        : "Foto tidak tersedia"}
                  </p>
                  {evidence && !photoAvailable && (
                    <p className="max-w-64 text-caption">
                      Foto tidak terkirim atau sudah melewati masa simpan.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex min-w-0 flex-col gap-4">
              <div
                aria-label="Jenis foto"
                className="grid grid-cols-2 gap-1 rounded-[8px] bg-muted p-1"
                role="group"
              >
                {(["check_in", "check_out"] as const).map((item) => (
                  <Button
                    aria-pressed={type === item}
                    key={item}
                    onClick={() => setType(item)}
                    size="sm"
                    type="button"
                    variant={type === item ? "outline" : "ghost"}
                  >
                    {EVIDENCE_LABEL[item]}
                  </Button>
                ))}
              </div>
              <dl className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-2 gap-y-2 text-[12px]">
                <dt className="text-caption">Waktu</dt>
                <dd className="tabular-nums">
                  {session
                    ? type === "check_in"
                      ? session.checkIn
                      : (session.checkOut ?? "—")
                    : "—"}
                </dd>
                <dt className="text-caption">Outlet</dt>
                <dd>{session ? outlet.name : "—"}</dd>
                <dt className="text-caption">Jarak ke outlet</dt>
                <dd className="tabular-nums">
                  {distance === null ? "—" : `${distance} m`}
                </dd>
                <dt className="text-caption">Akurasi GPS</dt>
                <dd className="tabular-nums">
                  {evidence?.accuracy_meters === null ||
                  evidence?.accuracy_meters === undefined
                    ? "—"
                    : `±${evidence.accuracy_meters} m`}
                </dd>
                <dt className="text-caption">Disimpan sampai</dt>
                <dd className="tabular-nums">
                  {evidence ? expiryLabel(evidence.expires_at) : "—"}
                </dd>
              </dl>
              <div className="flex flex-wrap gap-1">
                {status === "missing-checkout" && (
                  <StatusBadge tone="warning">Belum absen keluar</StatusBadge>
                )}
                {session?.flagged && (
                  <StatusBadge tone="warning">Ditandai perlu dicek</StatusBadge>
                )}
                {evidence && !photoAvailable && (
                  <StatusBadge tone="warning">Tanpa foto</StatusBadge>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-label">14 hari terakhir</h3>
              <span className="text-caption">← → untuk pindah hari</span>
            </div>
            <ol
              aria-label={`Foto ${employee.name}, 14 hari`}
              className="flex gap-1 overflow-x-auto pb-1"
            >
              {days.map((day) => {
                const daySession = employee.sessions.find(
                  (item) => item.date === day
                )
                const selected = day === date
                const outsideRange = rangeFrom ? day < rangeFrom : false
                return (
                  <li className="shrink-0" key={day}>
                    <button
                      aria-current={selected ? "date" : undefined}
                      aria-label={`${formatDay(day)}${
                        outsideRange
                          ? ", di luar rentang"
                          : daySession
                            ? ""
                            : ", tidak ada sesi"
                      }`}
                      className={`flex w-[54px] flex-col items-center gap-1 rounded-[8px] border p-1 transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-primary motion-reduce:transition-none ${selected ? "border-primary bg-primary/10" : daySession ? "border-border hover:border-border-hover" : "border-dashed border-border"} ${outsideRange ? "opacity-40" : ""}`}
                      data-backoffice-motion=""
                      data-date={day}
                      data-outside-range={outsideRange || undefined}
                      onClick={() => setDate(day)}
                      ref={selected ? selectedSlot : undefined}
                      type="button"
                    >
                      <span className="flex gap-0.5">
                        {(["check_in", "check_out"] as const).map((item) => {
                          const slot = evidenceOf(daySession, item)
                          return (
                            <span
                              className="relative size-6 overflow-hidden rounded-[4px] bg-muted"
                              key={item}
                            >
                              {slot && evidenceAvailable(slot, now) && (
                                <EvidenceImage
                                  className="size-full"
                                  date={day}
                                  employee={employee}
                                  evidence={slot}
                                  type={item}
                                />
                              )}
                            </span>
                          )
                        })}
                      </span>
                      <span className="text-[10px] leading-3 whitespace-nowrap tabular-nums text-muted-foreground">
                        {formatDay(day).replace(/ \w+$/, "")}
                      </span>
                      {daySession?.flagged && (
                        <span
                          aria-hidden="true"
                          className="size-1.5 rounded-full bg-warning"
                        />
                      )}
                    </button>
                  </li>
                )
              })}
            </ol>
          </div>
        </div>

        {!readOnly && (onToggleFlag || onAdjust) && (
          // Full-width band inside the clipped dialog: same edges and radius, no bleed.
          <DialogFooter className="nexus:mx-0 nexus:mb-0 nexus:px-5">
            {onToggleFlag && (
              <Button
                disabled={!session}
                onClick={() => onToggleFlag(date)}
                type="button"
                variant="outline"
              >
                <Flag aria-hidden="true" data-icon="inline-start" />
                {session?.flagged ? "Hapus tanda" : "Tandai perlu dicek"}
              </Button>
            )}
            {onAdjust && (
              <Button
                disabled={!session || status === "working"}
                onClick={() => onAdjust(date)}
                type="button"
              >
                <Pencil aria-hidden="true" data-icon="inline-start" />
                Ubah jam
              </Button>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
