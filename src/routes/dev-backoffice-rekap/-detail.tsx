import { Lock, Plus, X } from "lucide-react"
import { useEffect, useRef } from "react"
import { StatusBadge } from "@/components/backoffice/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardHeader } from "@/components/ui/card"
import {
  CorrectionForm,
  type CorrectionInput,
  type CorrectionKind,
} from "./-correction-form"
import {
  dayStatus,
  type Employee,
  employeeTotals,
  formatDay,
  formatDuration,
  formatRange,
  outletOf,
  sessionMinutes,
  TODAY,
} from "./-data"
import { averageMinutes, HATCH } from "./-table"

export type Editing = { date: string; kind: CorrectionKind } | null

export function RekapDetail({
  employee,
  days,
  readOnly,
  editing,
  scrollToDate,
  onEdit,
  onCancelEdit,
  onSave,
  onClose,
}: {
  employee: Employee
  days: string[]
  readOnly: boolean
  editing: Editing
  /** Bring this day into view: "YYYY-MM-DD", optionally "#nonce" to repeat. */
  scrollToDate: string
  onEdit: (date: string, kind: CorrectionKind) => void
  onCancelEdit: () => void
  onSave: (date: string, kind: CorrectionKind, input: CorrectionInput) => void
  onClose: () => void
}) {
  const from = days[0]
  const to = days[days.length - 1]
  const totals = employeeTotals(employee, from, to)
  const outlet = outletOf(employee.outletId)
  // The day list stops at today: future days hold nothing to review or record.
  const listed = days.filter((date) => date <= TODAY)
  const listRef = useRef<HTMLOListElement>(null)
  const targetDate = scrollToDate.split("#")[0]

  useEffect(() => {
    if (!scrollToDate) return
    const row = listRef.current?.querySelector<HTMLElement>(
      `[data-date="${scrollToDate.split("#")[0]}"]`
    )
    row?.scrollIntoView?.({ block: "center" })
  }, [scrollToDate])

  return (
    <Card
      aria-labelledby="rekap-detail-title"
      className="flex h-full min-h-0 flex-col gap-0 overflow-hidden py-0 nexus:gap-0 transition-opacity duration-120 ease-out starting:opacity-0 motion-reduce:transition-none nexus:transition-opacity nexus:duration-120 nexus:motion-reduce:transition-none"
      data-backoffice-motion=""
      key={employee.id}
      role="region"
    >
      <CardHeader className="shrink-0 gap-1 border-b border-border px-5 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-overline">Rincian harian</p>
            <h2 className="mt-1 truncate text-subtitle" id="rekap-detail-title">
              {employee.name}
            </h2>
            <p className="mt-1 text-caption">
              {outlet.name} · {formatRange(from, to)}
            </p>
          </div>
          <Button
            aria-label="Tutup rincian"
            onClick={onClose}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <X aria-hidden="true" />
          </Button>
        </div>
        <dl className="mt-2 grid grid-cols-3 gap-2">
          {[
            ["Hari masuk", String(totals.days)],
            ["Total jam", formatDuration(totals.minutes)],
            [
              "Rata-rata/hari",
              totals.days ? formatDuration(averageMinutes(totals)) : "—",
            ],
          ].map(([label, value]) => (
            <div className="flex flex-col gap-1" key={label}>
              <dt className="text-caption">{label}</dt>
              <dd className="text-label tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {readOnly && (
          <p className="mt-2 flex items-center gap-2 rounded-[8px] bg-muted/60 px-3 py-2 text-caption">
            <Lock aria-hidden="true" className="size-3.5 shrink-0" />
            Mode Supervisor: hanya melihat. Koreksi presensi dilakukan Owner.
          </p>
        )}
      </CardHeader>
      <ol
        aria-label={`Hari dalam periode, ${employee.name}`}
        className="min-h-0 flex-1 overflow-y-auto"
        ref={listRef}
      >
        {listed.map((date) => {
          const session = employee.sessions.find((item) => item.date === date)
          const status = dayStatus(session, date)
          const active = editing?.date === date
          // The day brought into view (e.g. from "Perlu dicek") stays marked while it is incomplete.
          const highlighted =
            date === targetDate && status === "missing-checkout" && !active
          const time = session
            ? `${session.checkIn}–${session.checkOut ?? ""}`
            : ""
          return (
            <li
              className={`group/day border-b border-border px-5 py-1.5 transition-colors duration-150 ease-out motion-reduce:transition-none ${status === "missing-checkout" && !active ? "bg-warning-soft/40" : ""} ${highlighted ? "shadow-[inset_3px_0_0_var(--color-warning)] bg-warning-soft/70" : ""}`}
              data-date={date}
              data-highlighted={highlighted || undefined}
              data-backoffice-motion=""
              key={date}
            >
              <div className="grid min-h-8 grid-cols-[96px_minmax(0,1fr)_auto] items-center gap-2">
                <span className="flex items-center gap-1.5 text-label tabular-nums">
                  {status === "missing-checkout" && (
                    // Same amber hatch as the strip cell for this day.
                    <span
                      aria-hidden="true"
                      className={`size-2.5 shrink-0 rounded-[2px] ${HATCH}`}
                    />
                  )}
                  {formatDay(date)}
                </span>
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  {session ? (
                    <>
                      <span className="text-[12px] tabular-nums">{time}</span>
                      {status === "complete" && (
                        <span className="text-caption tabular-nums">
                          {formatDuration(sessionMinutes(session))}
                        </span>
                      )}
                      {status === "missing-checkout" && (
                        <StatusBadge tone="warning">
                          Belum absen keluar
                        </StatusBadge>
                      )}
                      {status === "working" && (
                        <StatusBadge tone="info">Sedang bekerja</StatusBadge>
                      )}
                      {session.ownerCorrection && (
                        <StatusBadge tone="info">
                          Diperbarui oleh Owner
                        </StatusBadge>
                      )}
                    </>
                  ) : (
                    <span className="text-caption">Tidak ada sesi</span>
                  )}
                </span>
                {!readOnly && !active && status === "empty" && (
                  <Button
                    className="opacity-0 transition-opacity duration-150 group-hover/day:opacity-100 focus-visible:opacity-100 motion-reduce:transition-none"
                    data-backoffice-motion=""
                    onClick={() => onEdit(date, "record")}
                    size="sm"
                    type="button"
                    variant="ghost"
                  >
                    <Plus aria-hidden="true" data-icon="inline-start" />
                    Catat presensi
                  </Button>
                )}
              </div>
              {!readOnly && !active && status === "missing-checkout" && (
                <div className="pb-1 pl-[104px]">
                  <Button
                    onClick={() => onEdit(date, "close")}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    Tutup absen keluar
                  </Button>
                </div>
              )}
              {session?.ownerCorrection && (
                <p className="mt-1 pl-[104px] text-caption">
                  Alasan: {session.ownerCorrection.reason}
                </p>
              )}
              {active && editing && (
                <CorrectionForm
                  date={date}
                  employee={employee}
                  kind={editing.kind}
                  onCancel={onCancelEdit}
                  onSave={(input) => onSave(date, editing.kind, input)}
                  session={session}
                />
              )}
            </li>
          )
        })}
      </ol>
    </Card>
  )
}
