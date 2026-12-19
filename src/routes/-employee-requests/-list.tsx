import { Link } from "@tanstack/react-router"
import { useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import type { UnifiedRequestItem } from "./-data"
import {
  formatShiftRange,
  formatShortDate,
  type ShiftChangeRecord,
} from "./-labels"

export function UncertainSubmissionNotice({
  busy,
  onRetry,
}: {
  busy: boolean
  onRetry: () => void
}) {
  return (
    <Alert role="alert">
      <AlertTitle>Pengajuan belum dipastikan</AlertTitle>
      <AlertDescription>
        Pengiriman tidak diulang otomatis. Tekan tombol di bawah untuk memeriksa
        hasil pengajuan yang sama tanpa membuat permintaan ganda.
      </AlertDescription>
      <Button
        className="mt-3 min-h-11"
        disabled={busy}
        onClick={onRetry}
        type="button"
        variant="outline"
      >
        {busy ? "Memeriksa…" : "Periksa status"}
      </Button>
    </Alert>
  )
}

export function RequestsList({
  loading,
  bothLoaded,
  hasAnyData,
  fullError,
  partialError,
  error,
  uncertainSubmission,
  busy,
  canShowCreate,
  isOwner,
  requestAccessCopy,
  needsAnswer,
  pending,
  completed,
  onOpenNew,
  onRetryLoad,
  onRetryUncertain,
  onOpenDetail,
  onRequestAcceptSwap,
  onRejectSwap,
}: {
  loading: boolean
  bothLoaded: boolean
  hasAnyData: boolean
  fullError: boolean
  partialError: string | null
  error: string
  uncertainSubmission: boolean
  busy: boolean
  canShowCreate: boolean
  isOwner: boolean
  requestAccessCopy: { title: string; description: string } | null
  needsAnswer: UnifiedRequestItem[]
  pending: UnifiedRequestItem[]
  completed: UnifiedRequestItem[]
  onOpenNew: (trigger: HTMLButtonElement) => void
  onRetryLoad: () => void
  onRetryUncertain: () => void
  onOpenDetail: (item: UnifiedRequestItem, trigger: HTMLButtonElement) => void
  onRequestAcceptSwap: (change: ShiftChangeRecord) => void
  onRejectSwap: (change: ShiftChangeRecord) => void
}) {
  const [showAllCompleted, setShowAllCompleted] = useState(false)
  const visibleCompleted = showAllCompleted ? completed : completed.slice(0, 10)
  const hasItems =
    needsAnswer.length > 0 || pending.length > 0 || completed.length > 0
  const isEmpty = bothLoaded && !fullError && !partialError && !hasItems

  return (
    <div
      className="mx-auto flex w-full max-w-3xl flex-col gap-6"
      data-employee-requests-home="true"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-title">Permintaan</h1>
        {canShowCreate ? (
          <Button
            className="min-h-11 shrink-0"
            disabled={uncertainSubmission}
            onClick={(event) => onOpenNew(event.currentTarget)}
            type="button"
          >
            Ajukan
          </Button>
        ) : null}
      </header>

      {error ? (
        <Alert role="alert" variant="destructive">
          <AlertTitle>Permintaan belum berhasil</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {uncertainSubmission ? (
        <UncertainSubmissionNotice busy={busy} onRetry={onRetryUncertain} />
      ) : null}

      {requestAccessCopy ? (
        <Alert>
          <AlertTitle>{requestAccessCopy.title}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{requestAccessCopy.description}</span>
            {isOwner ? (
              <Button
                className="min-h-11"
                render={<Link to="/karyawan" />}
                variant="outline"
              >
                Atur akses karyawan
              </Button>
            ) : (
              <span>
                Hubungi Owner organisasi agar akun Anda ditautkan ke profil
                karyawan.
              </span>
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      {partialError ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3"
          role="alert"
        >
          <p className="text-body text-danger-strong">{partialError}</p>
          <Button
            className="min-h-11 shrink-0"
            onClick={onRetryLoad}
            type="button"
            variant="outline"
          >
            Coba lagi
          </Button>
        </div>
      ) : null}

      {(loading && !hasAnyData) ||
      (!bothLoaded && !partialError && !fullError && !hasItems) ? (
        <div
          aria-busy="true"
          className="flex flex-col gap-2 py-2"
          role="status"
        >
          <span className="sr-only">Memuat permintaan…</span>
          <Skeleton className="h-12 w-full rounded-md" />
          <Skeleton className="h-12 w-full rounded-md" />
          <Skeleton className="h-12 w-full rounded-md" />
        </div>
      ) : null}

      {fullError && !hasAnyData ? (
        <div className="flex flex-col items-start gap-3 py-4" role="alert">
          <p className="text-body text-danger-strong">
            Permintaan belum dapat dimuat.
          </p>
          <Button
            className="min-h-11"
            onClick={onRetryLoad}
            type="button"
            variant="outline"
          >
            Coba lagi
          </Button>
        </div>
      ) : null}

      {isEmpty && !requestAccessCopy ? (
        <Empty className="border-t border-border px-2 py-8">
          <EmptyHeader>
            <EmptyTitle>Belum ada permintaan.</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : null}

      {needsAnswer.length > 0 ? (
        <section
          aria-labelledby="group-needs-answer"
          className="flex flex-col gap-2"
        >
          <h2 className="text-subtitle" id="group-needs-answer">
            Perlu jawaban Anda
          </h2>
          <ol
            className="flex flex-col divide-y divide-border border-y border-border"
            data-request-group="needs-answer"
          >
            {needsAnswer.map((item) => {
              if (item.kind !== "shift_change") return null
              const change = item.change
              const shiftRange = formatShiftRange(
                change.source_shift,
                change.source_date
              )
              const dateTimeText = shiftRange
                ? `${formatShortDate(change.source_date)}, ${shiftRange}`
                : formatShortDate(change.source_date)
              return (
                <li className="flex flex-col gap-2 py-3" key={item.key}>
                  <button
                    aria-label={`${item.title}. ${dateTimeText}. Lihat detail`}
                    className="flex min-h-11 w-full cursor-pointer flex-col items-start gap-0.5 rounded-md py-1 text-left outline-none hover:bg-muted/30 active:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
                    data-swap-row-id={change.id}
                    onClick={(event) => onOpenDetail(item, event.currentTarget)}
                    type="button"
                  >
                    <span className="text-label text-foreground">
                      {item.title}
                    </span>
                    <span className="text-body text-muted-foreground tabular-nums">
                      {dateTimeText}
                    </span>
                  </button>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      className="min-h-11"
                      disabled={busy}
                      onClick={() => onRequestAcceptSwap(change)}
                      type="button"
                    >
                      Terima
                    </Button>
                    <Button
                      className="min-h-11"
                      disabled={busy}
                      onClick={() => onRejectSwap(change)}
                      type="button"
                      variant="outline"
                    >
                      Tolak
                    </Button>
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      ) : null}

      {pending.length > 0 ? (
        <section
          aria-labelledby="group-pending"
          className="flex flex-col gap-2"
        >
          <h2 className="text-subtitle" id="group-pending">
            Menunggu
          </h2>
          <ol
            className="flex flex-col divide-y divide-border border-y border-border"
            data-request-group="pending"
          >
            {pending.map((item) => (
              <li key={item.key}>
                <RequestListRow item={item} onOpenDetail={onOpenDetail} />
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {completed.length > 0 ? (
        <section
          aria-labelledby="group-completed"
          className="flex flex-col gap-2"
        >
          <h2 className="text-subtitle" id="group-completed">
            Selesai
          </h2>
          <ol
            className="flex flex-col divide-y divide-border border-y border-border"
            data-request-group="completed"
          >
            {visibleCompleted.map((item) => (
              <li key={item.key}>
                <RequestListRow
                  item={item}
                  onOpenDetail={onOpenDetail}
                  showStatus
                />
              </li>
            ))}
          </ol>
          {completed.length > 10 && !showAllCompleted ? (
            <Button
              className="mt-1 min-h-11 self-start"
              onClick={() => setShowAllCompleted(true)}
              type="button"
              variant="outline"
            >
              Tampilkan semua
            </Button>
          ) : null}
        </section>
      ) : null}
    </div>
  )
}

function RequestListRow({
  item,
  onOpenDetail,
  showStatus = false,
}: {
  item: UnifiedRequestItem
  onOpenDetail: (item: UnifiedRequestItem, trigger: HTMLButtonElement) => void
  showStatus?: boolean
}) {
  const showOutgoingSwapStatus =
    !showStatus && item.kind === "shift_change" && item.isPending
  const showReviewStatus =
    !showStatus &&
    item.kind === "attendance" &&
    item.request.type === "attendance_review"
  const subStatus = showOutgoingSwapStatus || showReviewStatus

  return (
    <button
      aria-label={`${item.title}. ${item.dateLabel}. ${item.statusLabel}. Lihat detail`}
      className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-md py-3 text-left outline-none hover:bg-muted/30 active:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      data-request-row-id={item.kind === "attendance" ? item.id : undefined}
      data-swap-row-id={item.kind === "shift_change" ? item.id : undefined}
      id={item.kind === "attendance" ? `request-${item.id}` : undefined}
      onClick={(event) => onOpenDetail(item, event.currentTarget)}
      type="button"
    >
      <span className="min-w-0 flex-1">
        <span className="block whitespace-normal break-words text-label text-foreground">
          {item.title}
        </span>
        {subStatus ? (
          <span className="mt-0.5 block text-caption text-muted-foreground">
            {item.statusLabel}
          </span>
        ) : null}
      </span>
      <span className="flex shrink-0 items-center gap-3 text-right">
        <span className="text-body text-muted-foreground tabular-nums">
          {item.dateLabel}
        </span>
        {showStatus ? (
          <span
            className={cn(
              "text-body",
              item.isRejected ? "text-danger-strong" : "text-muted-foreground"
            )}
          >
            {item.statusLabel}
          </span>
        ) : null}
      </span>
    </button>
  )
}
