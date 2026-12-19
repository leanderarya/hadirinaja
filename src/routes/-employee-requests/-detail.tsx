import { Cancel01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { CorrectionEvidencePanel } from "@/components/correction-evidence-panel"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import type { UnifiedRequestItem } from "./-data"
import {
  decisionLabel,
  formatInstant,
  formatShiftRange,
  formatShortDate,
  type RequestRecord,
  type ShiftChangeRecord,
} from "./-labels"

export function RequestDetailOverlay({
  item,
  employeeId,
  wide,
  busy,
  error,
  evidenceOpen,
  onClose,
  onToggleEvidence,
  onRequestCancel,
  onRequestAcceptSwap,
  onRejectSwap,
}: {
  item: UnifiedRequestItem
  employeeId: number | null
  wide: boolean
  busy: boolean
  error: string
  evidenceOpen: boolean
  onClose: () => void
  onToggleEvidence: () => void
  onRequestCancel: (item: UnifiedRequestItem) => void
  onRequestAcceptSwap: (change: ShiftChangeRecord) => void
  onRejectSwap: (change: ShiftChangeRecord) => void
}) {
  const content =
    item.kind === "attendance" ? (
      <AttendanceRequestDetails
        busy={busy}
        error={error}
        evidenceOpen={evidenceOpen}
        item={item}
        onCancel={() => onRequestCancel(item)}
        onToggleEvidence={onToggleEvidence}
        request={item.request}
      />
    ) : (
      <ShiftChangeDetails
        busy={busy}
        change={item.change}
        employeeId={employeeId}
        error={error}
        item={item}
        onAccept={() => onRequestAcceptSwap(item.change)}
        onCancel={() => onRequestCancel(item)}
        onReject={() => onRejectSwap(item.change)}
      />
    )

  if (wide) {
    return (
      <Sheet modal={false} open onOpenChange={(open) => !open && onClose()}>
        <SheetContent
          className="w-full overflow-hidden pb-[env(safe-area-inset-bottom)] sm:max-w-md"
          side="right"
        >
          <SheetHeader className="gap-1 border-b border-border px-5 pb-3 pt-5 pr-14">
            <SheetTitle>{item.title}</SheetTitle>
            <SheetDescription>{item.statusLabel}</SheetDescription>
          </SheetHeader>
          {content}
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <Drawer open onOpenChange={(open) => !open && onClose()}>
      <DrawerContent className="max-h-[88dvh] overflow-hidden rounded-t-lg pb-0 before:rounded-lg">
        <DrawerHeader className="flex-row items-start justify-between gap-2 border-b border-border px-5 pb-3 pt-2 text-left">
          <div className="flex min-w-0 flex-col gap-0.5">
            <DrawerTitle>{item.title}</DrawerTitle>
            <DrawerDescription>{item.statusLabel}</DrawerDescription>
          </div>
          <DrawerClose asChild>
            <Button
              aria-label="Tutup"
              className="size-11 shrink-0"
              size="icon"
              type="button"
              variant="ghost"
            >
              <HugeiconsIcon aria-hidden="true" icon={Cancel01Icon} />
            </Button>
          </DrawerClose>
        </DrawerHeader>
        {content}
      </DrawerContent>
    </Drawer>
  )
}

function SummaryField({
  label,
  value,
  tabular = false,
}: {
  label: string
  value: string
  tabular?: boolean
}) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd
        className={`mt-0.5 break-words text-body${tabular ? " tabular-nums" : ""}`}
      >
        {value}
      </dd>
    </div>
  )
}

function overtimeRangeText(request: RequestRecord): string | null {
  const startsAt = request.details.starts_at
  const endsAt = request.details.ends_at
  if (typeof startsAt !== "string" || typeof endsAt !== "string") return null
  const startMatch = /T(\d{2}:\d{2})/.exec(startsAt)
  const endMatch = /T(\d{2}:\d{2})/.exec(endsAt)
  if (!startMatch || !endMatch) return null
  return `${startMatch[1].replace(":", ".")}\u2013${endMatch[1].replace(":", ".")}`
}

function AttendanceRequestDetails({
  item,
  request,
  busy,
  error,
  evidenceOpen,
  onCancel,
  onToggleEvidence,
}: {
  item: UnifiedRequestItem
  request: RequestRecord
  busy: boolean
  error: string
  evidenceOpen: boolean
  onCancel: () => void
  onToggleEvidence: () => void
}) {
  const overtimeRange =
    request.type === "overtime" ? overtimeRangeText(request) : null

  return (
    <div
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      data-request-detail-scroll="true"
    >
      {error ? (
        <Alert className="mt-3" role="alert" variant="destructive">
          <AlertTitle>Tindakan belum berhasil</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-b border-border py-3">
        <SummaryField label="Tanggal" tabular value={item.dateLabel} />
        {overtimeRange ? (
          <SummaryField label="Jam lembur" tabular value={overtimeRange} />
        ) : null}
        {request.outlet ? (
          <SummaryField label="Outlet" value={request.outlet.name} />
        ) : null}
      </dl>

      <section className="border-b border-border py-3">
        <h3 className="text-label">Alasan</h3>
        <p className="mt-1 whitespace-pre-wrap text-body">
          {request.reason ?? "Tidak ada alasan."}
        </p>
      </section>

      {request.type === "attendance_correction" ? (
        <section className="flex flex-col gap-3 border-b border-border py-3">
          <CorrectionComparison request={request} />
          <Button
            aria-expanded={evidenceOpen}
            className="min-h-11 self-start"
            onClick={onToggleEvidence}
            type="button"
            variant="outline"
          >
            {evidenceOpen ? "Sembunyikan bukti koreksi" : "Lihat bukti koreksi"}
          </Button>
          {evidenceOpen ? (
            <CorrectionEvidencePanel key={request.id} requestId={request.id} />
          ) : null}
        </section>
      ) : null}

      {request.decision_history.length > 0 ? (
        <section className="border-b border-border py-3">
          <h3 className="text-label">Riwayat keputusan</h3>
          <ol className="mt-2 flex flex-col divide-y divide-border">
            {request.decision_history.map((decision, index) => (
              <li
                className="py-2 text-caption"
                key={`${decision.acted_at}-${index}`}
              >
                <span className="font-medium text-foreground">
                  {decisionLabel(decision.action)}
                </span>{" "}
                ·{" "}
                <span className="tabular-nums">
                  {formatInstant(decision.acted_at)}
                </span>
                {decision.reason ? (
                  <p className="mt-1 text-muted-foreground">
                    {decision.reason}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {request.status === "pending" && request.type !== "attendance_review" ? (
        <Button
          className="my-3 min-h-11"
          disabled={busy}
          onClick={onCancel}
          type="button"
          variant="outline"
        >
          Batalkan permintaan
        </Button>
      ) : null}
    </div>
  )
}

function CorrectionComparison({ request }: { request: RequestRecord }) {
  const originalValue =
    (request.details.original as Record<string, unknown> | undefined) ??
    request.correction?.original_values
  const original =
    (originalValue?.recorded as Record<string, unknown> | undefined) ??
    originalValue
  const proposed =
    (request.details.proposed as Record<string, unknown> | undefined) ??
    request.correction?.proposed_values
  if (!original && !proposed) return null

  return (
    <table className="w-full table-fixed border-y border-border text-left">
      <caption className="py-2 text-left text-label">
        Nilai asli dan usulan
      </caption>
      <thead>
        <tr className="border-b border-border text-caption text-muted-foreground">
          <th className="w-20 py-2 pr-2 font-normal" scope="col">
            Waktu
          </th>
          <th className="px-1 py-2 font-normal" scope="col">
            Asli
          </th>
          <th className="py-2 pl-1 font-normal" scope="col">
            Diajukan
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {(["check_in_at", "check_out_at"] as const).map((key) => (
          <tr key={key}>
            <th className="py-2 pr-2 text-caption font-normal" scope="row">
              {key === "check_in_at" ? "Masuk" : "Keluar"}
            </th>
            <td className="break-words px-1 py-2 text-caption tabular-nums">
              {formatTimeCell(original?.[key])}
            </td>
            <td className="break-words py-2 pl-1 text-caption tabular-nums">
              {formatTimeCell(proposed?.[key])}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function formatTimeCell(value: unknown): string {
  if (typeof value !== "string" || !value) return "Tidak tercatat"
  return formatInstant(value)
}

function ShiftChangeDetails({
  item,
  change,
  employeeId,
  busy,
  error,
  onAccept,
  onReject,
  onCancel,
}: {
  item: UnifiedRequestItem
  change: ShiftChangeRecord
  employeeId: number | null
  busy: boolean
  error: string
  onAccept: () => void
  onReject: () => void
  onCancel: () => void
}) {
  const sourceShiftText = `${formatShortDate(change.source_date)}${
    change.source_shift
      ? `, ${formatShiftRange(change.source_shift, change.source_date)}`
      : ""
  }`
  const targetShiftText =
    change.kind === "swap" && change.target_date
      ? `${formatShortDate(change.target_date)}${
          change.target_shift
            ? `, ${formatShiftRange(change.target_shift, change.target_date)}`
            : ""
        }`
      : null

  return (
    <div
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      data-request-detail-scroll="true"
    >
      {error ? (
        <Alert className="mt-3" role="alert" variant="destructive">
          <AlertTitle>Tindakan belum berhasil</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-b border-border py-3">
        {change.outlet_name ? (
          <SummaryField label="Outlet" value={change.outlet_name} />
        ) : null}
        <SummaryField
          label={change.kind === "swap" ? "Shift yang ditukar" : "Shift"}
          tabular
          value={sourceShiftText}
        />
        {targetShiftText ? (
          <SummaryField label="Shift penukar" tabular value={targetShiftText} />
        ) : null}
        <SummaryField
          label="Pemohon"
          value={change.requester_name ?? "Karyawan"}
        />
        <SummaryField
          label="Penerima"
          value={change.recipient_name ?? "Rekan"}
        />
      </dl>

      <section className="border-b border-border py-3">
        <h3 className="text-label">Alasan</h3>
        <p className="mt-1 whitespace-pre-wrap text-body">
          {change.reason || "Tidak ada alasan."}
        </p>
      </section>

      {item.kind === "shift_change" &&
      item.effectiveStatus === "pending" &&
      employeeId !== null ? (
        <div className="my-3 flex flex-wrap gap-2">
          {change.recipient_id === employeeId ? (
            <>
              <Button
                className="min-h-11"
                disabled={busy}
                onClick={onAccept}
                type="button"
              >
                Terima
              </Button>
              <Button
                className="min-h-11"
                disabled={busy}
                onClick={onReject}
                type="button"
                variant="outline"
              >
                Tolak
              </Button>
            </>
          ) : change.requester_id === employeeId ? (
            <Button
              className="min-h-11"
              disabled={busy}
              onClick={onCancel}
              type="button"
              variant="outline"
            >
              Batalkan permintaan
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
