import { ChevronDown, Lock, Pencil, Plus, X } from "lucide-react"
import { Fragment, useEffect, useMemo, useRef, useState } from "react"
import { StatusBadge } from "@/components/backoffice/status-badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardHeader } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import {
  CorrectionForm,
  type CorrectionInput,
  type CorrectionKind,
} from "./-correction-form"
import {
  addDays,
  type CorrectionActor,
  dayStatus,
  type Employee,
  employeeTotals,
  evidenceDistance,
  formatDay,
  formatDuration,
  formatRange,
  needsCheck,
  outletForEmployee,
  PERLU_DITINDAK_SEARCH,
  pendingLabel,
  type Session,
  sessionMinutes,
  TODAY,
  weekdayOf,
} from "./-data"
import {
  type EvidenceType,
  evidenceOf,
  hasMissingPhoto,
  PhotoThumb,
  PREVIEW_NOW,
} from "./-photo"
import { averageMinutes, HATCH } from "./-table"

export type Editing = { date: string; kind: CorrectionKind } | null

const indent = "pl-[104px]"
/** Row actions appear on hover, on keyboard focus anywhere in the row, and stay on the highlighted day. */
export const REVEAL =
  "opacity-0 group-hover/day:opacity-100 group-focus-within/day:opacity-100 focus-visible:opacity-100"

/**
 * The correction badge. A server-resolved actor name wins ("Dikoreksi oleh
 * Sari"); the preview's own role badges stay as they were, and a row the API
 * cannot attribute stays neutral ("Dikoreksi manajemen").
 */
export function correctionLabel(
  correction: NonNullable<Session["administrativeCorrection"]>
) {
  if (correction.actorName) return `Dikoreksi oleh ${correction.actorName}`
  if (correction.actor === "owner") return "Diperbarui oleh Owner"
  if (correction.actor === "supervisor") return "Diperbarui oleh Supervisor"
  return "Dikoreksi manajemen"
}

/** The role of the resolved actor, as a tooltip for the correction badge. */
export function correctionRoleLabel(
  correction: NonNullable<Session["administrativeCorrection"]>
) {
  if (correction.actorRole === "owner") return "Owner"
  if (correction.actorRole === "supervisor") return "Supervisor"
  return undefined
}

export function RekapDetail({
  employee,
  days,
  readOnly,
  editing,
  scrollToDate,
  correctionActor,
  today = TODAY,
  now = PREVIEW_NOW,
  onEdit,
  onCancelEdit,
  onSave,
  reviewExpected = false,
  onUndoPending,
  onOpenEvidence,
  onOpenQueue,
  queueHref = `/perlu-ditindak?stage=${PERLU_DITINDAK_SEARCH.stage}`,
  jadwalHrefFor,
  onClose,
}: {
  employee: Employee
  days: string[]
  readOnly: boolean
  editing: Editing
  /** Bring this day into view and mark it: "YYYY-MM-DD", optionally "#nonce" to repeat. */
  scrollToDate: string
  correctionActor: CorrectionActor
  /** The current WIB day; future days hold nothing to review or record. */
  today?: string
  /** Fixture clock for photo availability. */
  now?: number
  onEdit: (date: string, kind: CorrectionKind) => void
  onCancelEdit: () => void
  onSave: (
    date: string,
    kind: CorrectionKind,
    input: CorrectionInput
  ) => void | Promise<void>
  /** Production Supervisor: the server decides routine vs sensitive on receipt. */
  reviewExpected?: boolean
  /** "Batalkan usulan" is a preview-only action (no manager endpoint). */
  onUndoPending?: (date: string) => void
  onOpenEvidence: (date: string, type: EvidenceType) => void
  /** Go to Perlu ditindak, where pending corrections are decided. */
  onOpenQueue: () => void
  /** The production page points this at `/perlu-ditindak`. */
  queueHref?: string
  /** Deep link into Jadwal for an unscheduled session's date when its outlet is active. */
  jadwalHrefFor?: (date: string) => string | null
  onClose: () => void
}) {
  const from = days[0]
  const to = days[days.length - 1]
  const totals = employeeTotals(employee, from, to, today)
  const outlet = outletForEmployee(employee)
  // The day list stops at today: future days hold nothing to review or record.
  const [showEmptyDays, setShowEmptyDays] = useState(false)
  const [expandedDate, setExpandedDate] = useState<string | null>(null)
  const emptyDays = useMemo(
    () =>
      days.filter(
        (date) =>
          date <= today &&
          !employee.sessions.some((session) => session.date === date)
      ),
    [days, employee.sessions, today]
  )
  const listed = days.filter(
    (date) =>
      date <= today &&
      (showEmptyDays ||
        employee.sessions.some((session) => session.date === date) ||
        employee.pendingRecords?.some((record) => record.date === date))
  )
  const weekGroups = useMemo(() => {
    const groups = new Map<string, string[]>()
    for (const date of listed) {
      const monday = addDays(date, -((weekdayOf(date) + 6) % 7))
      groups.set(monday, [...(groups.get(monday) ?? []), date])
    }
    return [...groups.entries()]
  }, [listed])
  const listRef = useRef<HTMLOListElement>(null)
  const targetDate = scrollToDate.split("#")[0]
  const outletPhotoRequired = outlet.photoRequired === true

  function toggleDay(date: string) {
    setExpandedDate((current) => (current === date ? null : date))
  }

  function weekSummary(dates: string[]) {
    const sessions = employee.sessions.filter((session) =>
      dates.includes(session.date)
    )
    const first = dates[0]
    const monday = addDays(first, -((weekdayOf(first) + 6) % 7))
    const last = addDays(monday, 6)
    const firstLabel =
      monday.slice(5, 7) === last.slice(5, 7)
        ? String(Number(monday.slice(8, 10)))
        : `${Number(monday.slice(8, 10))} ${formatDay(monday).split(" ")[2]}`
    const weekLabel = `Minggu ${firstLabel}–${Number(last.slice(8, 10))} ${formatDay(last).split(" ")[2]}`
    return `${weekLabel} · ${sessions.length} hari · ${formatDuration(sessions.reduce((sum, session) => sum + sessionMinutes(session, outlet.timezone), 0))}`
  }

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
      <CardHeader className="sticky top-0 z-10 shrink-0 gap-1 border-b border-border bg-card px-5 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-overline">Rincian harian</p>
            <h2 className="mt-1 truncate text-subtitle" id="rekap-detail-title">
              {employee.name}
            </h2>
            <p className="mt-1 text-caption">
              {employee.identityDeleted
                ? "Riwayat tanpa identitas"
                : outlet.name}{" "}
              · {formatRange(from, to)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              className="md:hidden"
              onClick={onClose}
              size="sm"
              type="button"
              variant="ghost"
            >
              Kembali
            </Button>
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
            {employee.identityDeleted
              ? "Identitas karyawan telah dihapus. Rincian ini hanya dapat dilihat."
              : "Mode Supervisor: hanya melihat. Koreksi absen dilakukan Owner."}
          </p>
        )}
      </CardHeader>
      <div className="flex shrink-0 items-center justify-end gap-2 border-b border-border px-5 py-2">
        <label className="text-caption" htmlFor="show-empty-days">
          Tampilkan hari tanpa absen ({emptyDays.length})
        </label>
        <Switch
          checked={showEmptyDays}
          id="show-empty-days"
          onCheckedChange={setShowEmptyDays}
          size="sm"
        />
      </div>
      <ol
        aria-label={`Hari dalam periode, ${employee.name}`}
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
        ref={listRef}
      >
        {weekGroups.map(([weekStart, weekDates]) => (
          <Fragment key={weekStart}>
            <li className="sticky top-0 z-[1] border-b border-border bg-muted/95 px-5 py-1 text-caption backdrop-blur-sm">
              {weekSummary(weekDates)}
            </li>
            {weekDates.map((date) => {
              const session = employee.sessions.find(
                (item) => item.date === date
              )
              const status = dayStatus(session, date, today)
              const active = editing?.date === date
              const flaggedOrMissing = session
                ? needsCheck(session, today)
                : false
              const pendingRecord = employee.pendingRecords?.find(
                (item) => item.date === date
              )
              const pending = session?.pendingCorrection ?? pendingRecord
              const proposal = session
                ? pendingLabel(session)
                : pendingRecord
                  ? `Usulan ${pendingRecord.checkIn}–${pendingRecord.checkOut}${pendingRecord.checkOutNextDay ? " keesokan hari" : ""}`
                  : ""
              // The day brought into view (Perlu dicek, a deep link, a save) stays marked.
              const highlighted = date === targetDate && !active
              const noPhoto = hasMissingPhoto(session, now)
              const isUnscheduled = Boolean(
                session?.reviewIndicators?.some(
                  (indicator) =>
                    indicator === "duration_unscheduled" ||
                    indicator === "unscheduled_work"
                )
              )
              const unscheduledHref = isUnscheduled
                ? (jadwalHrefFor?.(date) ?? null)
                : null
              const canEdit = !readOnly && !active && !pending
              const day = formatDay(date)
              return (
                <li
                  className={`group/day border-b border-border px-5 py-0 transition-colors duration-150 ease-out motion-reduce:transition-none ${flaggedOrMissing && !active ? "bg-warning-soft/40" : ""} ${highlighted ? (flaggedOrMissing ? "bg-warning-soft/70 shadow-[inset_3px_0_0_var(--color-warning)]" : "bg-primary/5 shadow-[inset_3px_0_0_var(--color-primary)]") : ""}`}
                  data-backoffice-motion=""
                  data-date={date}
                  data-highlighted={highlighted || undefined}
                  key={date}
                >
                  {session ? (
                    <div className="flex min-h-11 items-center gap-2">
                      <button
                        aria-controls={`evidence-${date}`}
                        aria-expanded={expandedDate === date}
                        aria-label={`${expandedDate === date ? "Tutup" : "Buka"} bukti ${day}`}
                        className="grid min-h-11 min-w-0 flex-1 grid-cols-[88px_minmax(0,1fr)_48px_64px_28px] items-center gap-2 text-left md:grid-cols-[88px_minmax(0,1fr)_64px_104px_28px]"
                        onClick={() => toggleDay(date)}
                        type="button"
                      >
                        <span className="flex min-w-0 items-center gap-1.5 truncate text-label tabular-nums">
                          {flaggedOrMissing && (
                            <span
                              aria-hidden="true"
                              className={`size-2.5 shrink-0 rounded-[2px] ${HATCH}`}
                            />
                          )}
                          {day}
                        </span>
                        <span className="truncate text-[12px] tabular-nums">
                          {session.checkIn}–{session.checkOut ?? "—"}
                        </span>
                        <span className="text-caption tabular-nums">
                          {status === "complete"
                            ? formatDuration(
                                sessionMinutes(session, outlet.timezone)
                              )
                            : "—"}
                        </span>
                        <span className="flex min-w-0 items-center gap-1 overflow-hidden">
                          {status === "missing-checkout" && (
                            <StatusBadge tone="warning">
                              Belum absen keluar
                            </StatusBadge>
                          )}
                          {status === "working" && (
                            <StatusBadge tone="info">
                              Sedang bekerja
                            </StatusBadge>
                          )}
                          {session.flagged && (
                            <StatusBadge tone="warning">
                              Ditandai perlu dicek
                            </StatusBadge>
                          )}
                          {session.checkOutNextDay && (
                            <StatusBadge tone="info">Besok</StatusBadge>
                          )}
                          {noPhoto && outletPhotoRequired && (
                            <StatusBadge tone="warning">Tanpa foto</StatusBadge>
                          )}
                          {session.pendingRequest && (
                            <StatusBadge tone="warning">
                              Menunggu persetujuan Owner
                            </StatusBadge>
                          )}
                          {session.administrativeCorrection && (
                            <StatusBadge
                              title={correctionRoleLabel(
                                session.administrativeCorrection
                              )}
                              tone="info"
                            >
                              {correctionLabel(
                                session.administrativeCorrection
                              )}
                            </StatusBadge>
                          )}
                        </span>
                        <ChevronDown
                          aria-hidden="true"
                          className={`size-4 transition-transform ${expandedDate === date ? "rotate-180" : ""}`}
                        />
                      </button>
                      {isUnscheduled &&
                        (unscheduledHref ? (
                          <a
                            className="inline-flex min-h-11 shrink-0 items-center text-caption text-warning-strong underline underline-offset-2 hover:text-foreground"
                            href={unscheduledHref}
                          >
                            Tanpa jadwal
                          </a>
                        ) : (
                          <span className="shrink-0 text-caption text-warning-strong">
                            Tanpa jadwal
                          </span>
                        ))}
                    </div>
                  ) : (
                    <div className="grid min-h-11 grid-cols-[88px_minmax(0,1fr)_48px_64px_28px] items-center gap-2 md:grid-cols-[88px_minmax(0,1fr)_64px_104px_28px]">
                      <span className="text-label tabular-nums">{day}</span>
                      <span className="text-caption">Tidak ada sesi</span>
                      <span />
                      <span />
                      {canEdit && status === "empty" && (
                        <Button
                          aria-label="Catat absen"
                          onClick={() => onEdit(date, "record")}
                          size="icon-xs"
                          type="button"
                          variant="ghost"
                        >
                          <Plus aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  )}
                  {session && expandedDate === date && (
                    <div
                      className="flex flex-wrap items-center gap-2 border-t border-border py-2"
                      id={`evidence-${date}`}
                    >
                      {outlet.photoRequired === false && (
                        <span className="text-caption">
                          Foto tidak diwajibkan di outlet ini.
                        </span>
                      )}
                      {(["check_in", "check_out"] as const).map((type) => {
                        const evidence = evidenceOf(session, type)
                        const distance = evidence
                          ? evidenceDistance(evidence, outlet)
                          : null
                        const location =
                          distance === null
                            ? "Lokasi tidak tersedia"
                            : `Jarak ke outlet ${distance} m`
                        const accuracy = evidence?.accuracy_meters
                        return (
                          <div className="flex items-center gap-2" key={type}>
                            <PhotoThumb
                              date={date}
                              dayLabel={day}
                              employee={employee}
                              evidence={evidence}
                              now={now}
                              onOpen={() => onOpenEvidence(date, type)}
                              type={type}
                            />
                            <span className="text-caption">
                              {location}
                              {accuracy !== null && accuracy !== undefined
                                ? ` · Akurasi GPS ±${accuracy} m`
                                : ""}
                            </span>
                          </div>
                        )
                      })}
                      {canEdit && status === "complete" && (
                        <Button
                          aria-label={`Ubah jam, ${day}`}
                          onClick={() => onEdit(date, "adjust")}
                          size="xs"
                          type="button"
                          variant="ghost"
                        >
                          <Pencil aria-hidden="true" data-icon="inline-start" />
                          Ubah jam
                        </Button>
                      )}
                    </div>
                  )}
                  {pending && (
                    <div
                      className={`${indent} mt-1 flex flex-col items-start gap-1`}
                      data-testid="pending-correction"
                    >
                      <p className="text-caption text-brand-700 tabular-nums">
                        {proposal || "Koreksi absen menunggu ditetapkan"}
                        {" · menunggu ditetapkan"}
                      </p>
                      <span className="-ml-2 flex flex-wrap items-center gap-1">
                        {/* A link (it navigates) styled like its sibling xs ghost button. */}
                        <a
                          className={buttonVariants({
                            size: "xs",
                            variant: "ghost",
                          })}
                          href={queueHref}
                          onClick={(event) => {
                            // Client-side navigation; the href keeps open-in-new-tab working.
                            event.preventDefault()
                            onOpenQueue()
                          }}
                        >
                          Tetapkan di Perlu ditindak
                        </a>
                        {onUndoPending && !readOnly && (
                          <Button
                            onClick={() => onUndoPending(date)}
                            size="xs"
                            type="button"
                            variant="ghost"
                          >
                            Batalkan usulan
                          </Button>
                        )}
                      </span>
                    </div>
                  )}
                  {canEdit && status === "missing-checkout" && (
                    <div className={`${indent} pt-1`}>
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
                  {session?.administrativeCorrection && (
                    <p className={`${indent} mt-1 text-caption`}>
                      Alasan: {session.administrativeCorrection.reason}
                    </p>
                  )}
                  {active && editing && (
                    <CorrectionForm
                      actor={correctionActor}
                      date={date}
                      employee={employee}
                      kind={editing.kind}
                      onCancel={onCancelEdit}
                      onSave={(input) => onSave(date, editing.kind, input)}
                      reviewExpected={reviewExpected}
                      session={session}
                      today={today}
                    />
                  )}
                </li>
              )
            })}
          </Fragment>
        ))}
      </ol>
    </Card>
  )
}
