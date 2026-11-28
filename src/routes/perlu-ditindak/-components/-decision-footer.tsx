import { Check, History } from "lucide-react"
import { useEffect, useRef } from "react"
import { CorrectionEvidencePanel } from "@/components/correction-evidence-panel"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import type {
  FinalizationOutcome,
  QueueItem,
  Stage,
} from "../-components/-types"

const OUTCOME_OPTIONS: { value: FinalizationOutcome; label: string }[] = [
  { value: "present", label: "Hadir" },
  { value: "leave", label: "Cuti" },
  { value: "sick", label: "Sakit" },
  { value: "permission", label: "Izin" },
  { value: "absence", label: "Tidak hadir" },
  { value: "exceptional_attendance", label: "Kehadiran khusus" },
]

export function DecisionFooter({
  item,
  stage,
  busy,
  canDecideRole,
  isOwner,
  outcome,
  decisionReason,
  decisionReasonError,
  decisionReasonFocus,
  finalReason,
  reversalReason,
  reversalOpen,
  onDecide,
  onDecisionReason,
  onOutcome,
  onFinalReason,
  onFinalize,
  onReverse,
  onReversalOpen,
  onReversalReason,
}: {
  item: QueueItem | undefined
  stage: Stage
  busy: boolean
  /** The role may use the queue at all; `item.permission` says per case. */
  canDecideRole: boolean
  isOwner: boolean
  outcome: FinalizationOutcome
  decisionReason: string
  /** Server validation for the decision reason, shown inline under the field. */
  decisionReasonError?: string
  /** Bumps each time a validation error should move focus to the textarea. */
  decisionReasonFocus?: number
  finalReason: string
  reversalReason: string
  reversalOpen: boolean
  onDecide: (decision: "approved" | "rejected") => void
  onDecisionReason: (value: string) => void
  onOutcome: (value: FinalizationOutcome) => void
  onFinalReason: (value: string) => void
  onFinalize: () => void
  onReverse: () => void
  onReversalOpen: (open: boolean) => void
  onReversalReason: (value: string) => void
}) {
  const decisionReasonRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (decisionReasonFocus) decisionReasonRef.current?.focus()
  }, [decisionReasonFocus])

  if (!item) return null

  if (stage === "decision") {
    // The server owns eligibility: `can_decide` is per case, not per role.
    const canDecide = item.permission && canDecideRole
    return (
      <div className="flex flex-col gap-3">
        {!canDecide && (
          <p className="text-caption text-warning-strong">
            {item.eligibilityReason ?? "Keputusan memerlukan pengelola lain."}
          </p>
        )}
        <Field data-invalid={Boolean(decisionReasonError)}>
          <FieldLabel htmlFor="decision-reason">
            Alasan keputusan
            {item.type === "leave" ? " (opsional)" : " (wajib untuk koreksi)"}
          </FieldLabel>
          <Textarea
            aria-describedby={
              decisionReasonError ? "decision-reason-error" : undefined
            }
            aria-invalid={Boolean(decisionReasonError)}
            disabled={!canDecide || busy}
            id="decision-reason"
            maxLength={1000}
            onChange={(event) => onDecisionReason(event.target.value)}
            placeholder="Tuliskan pertimbangan keputusan"
            ref={decisionReasonRef}
            value={decisionReason}
          />
          {decisionReasonError ? (
            <FieldError id="decision-reason-error">
              {decisionReasonError}
            </FieldError>
          ) : null}
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            disabled={!canDecide || busy}
            onClick={() => onDecide("rejected")}
            type="button"
            variant="destructive-outline"
          >
            Tolak
          </Button>
          <Button
            disabled={!canDecide || busy}
            onClick={() => onDecide("approved")}
            type="button"
          >
            <Check aria-hidden="true" data-icon="inline-start" />
            Setujui
          </Button>
        </div>
      </div>
    )
  }

  if (stage === "finalization")
    return (
      <div className="flex flex-col gap-3">
        <p className="text-label">
          Disetujui — catatan presensi belum diperbarui
        </p>
        {item.decisionNote && (
          <p className="text-caption text-muted-foreground">
            Alasan keputusan: {item.decisionNote}
          </p>
        )}
        {item.finalizationBlockedReason ? (
          <p className="text-caption text-warning-strong">
            {item.finalizationBlockedReason}
          </p>
        ) : (
          <FieldGroup className="gap-3">
            <Field>
              <FieldLabel htmlFor="final-outcome">Hasil</FieldLabel>
              <NativeSelect
                disabled={busy}
                id="final-outcome"
                onChange={(event) =>
                  onOutcome(event.target.value as FinalizationOutcome)
                }
                value={outcome}
              >
                {OUTCOME_OPTIONS.map((option) => (
                  <NativeSelectOption key={option.value} value={option.value}>
                    {option.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor="final-reason">
                Alasan penetapan hasil
              </FieldLabel>
              <Textarea
                disabled={busy}
                id="final-reason"
                maxLength={1000}
                onChange={(event) => onFinalReason(event.target.value)}
                placeholder="Jelaskan hasil yang ditetapkan"
                value={finalReason}
              />
            </Field>
          </FieldGroup>
        )}
        <div className="flex justify-end">
          <Button
            disabled={
              busy ||
              Boolean(item.finalizationBlockedReason) ||
              !finalReason.trim()
            }
            onClick={onFinalize}
            type="button"
          >
            Tetapkan hasil
          </Button>
        </div>
      </div>
    )

  return (
    <div className="flex flex-col gap-3">
      <p className="text-label">
        {item.reversed
          ? "Keputusan dibatalkan"
          : item.status === "rejected"
            ? "Ditolak"
            : item.status === "cancelled"
              ? "Dibatalkan"
              : item.finalized
                ? "Catatan presensi sudah diperbarui"
                : "Disetujui"}
      </p>
      {item.decisionNote && (
        <p className="text-caption text-muted-foreground">
          Alasan keputusan: {item.decisionNote}
        </p>
      )}
      {item.finalizationNote && (
        <p className="text-caption text-muted-foreground">
          Alasan penetapan: {item.finalizationNote}
        </p>
      )}
      {isOwner && item.reversalDecisionId ? (
        <ReversalForm
          busy={busy}
          decisionId={item.reversalDecisionId}
          open={reversalOpen}
          reason={reversalReason}
          onOpen={onReversalOpen}
          onReason={onReversalReason}
          onSubmit={onReverse}
        />
      ) : null}
    </div>
  )
}

function ReversalForm({
  decisionId,
  open,
  reason,
  busy,
  onOpen,
  onReason,
  onSubmit,
}: {
  decisionId: number
  open: boolean
  reason: string
  busy: boolean
  onOpen: (open: boolean) => void
  onReason: (value: string) => void
  onSubmit: () => void
}) {
  return (
    <div className="rounded-[8px] border border-border">
      <button
        aria-expanded={open}
        className="flex min-h-10 w-full items-center gap-2 px-3 text-left text-caption text-muted-foreground hover:text-foreground"
        onClick={() => onOpen(!open)}
        type="button"
      >
        <History aria-hidden="true" className="size-3.5" />
        Batalkan keputusan
      </button>
      {open && (
        <div className="flex flex-col gap-2 border-t border-border p-3">
          <p className="text-caption text-muted-foreground">
            Keputusan #{decisionId}. Koreksi ini akan dibalik dan hasil
            kehadiran perlu ditetapkan ulang.
          </p>
          <Field>
            <FieldLabel htmlFor="reversal-reason">Alasan pembatalan</FieldLabel>
            <Textarea
              disabled={busy}
              id="reversal-reason"
              maxLength={1000}
              onChange={(event) => onReason(event.target.value)}
              required
              value={reason}
            />
          </Field>
          <div className="flex justify-end">
            <Button
              disabled={busy || !reason.trim()}
              onClick={onSubmit}
              type="button"
              variant="destructive-outline"
            >
              Konfirmasi pembatalan
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

/** The 30-day correction history, derived from the queue already loaded. */
export function HistoryBlock({ history }: { history: QueueItem[] }) {
  return (
    <div className="flex flex-col gap-1">
      {history.length ? (
        <ul className="flex flex-col gap-1">
          {history.slice(0, 5).map((entry) => (
            <li
              className="flex flex-wrap items-baseline justify-between gap-2 text-caption"
              key={entry.id}
            >
              <span className="min-w-0 truncate">
                {entry.date} · {entry.title}
              </span>
              <span className="shrink-0 text-muted-foreground">
                {entry.reversed
                  ? "Dibalik"
                  : entry.status === "rejected"
                    ? "Ditolak"
                    : entry.finalized
                      ? "Ditetapkan"
                      : entry.status === "pending"
                        ? "Menunggu keputusan"
                        : "Disetujui"}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-caption text-muted-foreground">
          Tidak ada koreksi lain dalam 30 hari terakhir.
        </p>
      )}
    </div>
  )
}

/** The supplemental correction-evidence panel, shown for corrections only. */
export function EvidenceSection({
  item,
  onSupplementChange,
}: {
  item: QueueItem | undefined
  onSupplementChange: (blocked: boolean) => void
}) {
  if (!item?.correctionRequestId) return null
  return (
    <CorrectionEvidencePanel
      canRequireSupplement={
        item.status === "pending" &&
        Boolean(item.permission) &&
        item.classification === "sensitive"
      }
      decisions={item.decisions ?? []}
      key={`evidence-${item.correctionRequestId}`}
      onSupplementChange={onSupplementChange}
      requestId={item.correctionRequestId}
    />
  )
}
