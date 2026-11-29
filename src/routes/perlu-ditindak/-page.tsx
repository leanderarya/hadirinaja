import { FileSearch, RefreshCw } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  BackofficePage,
  useBackofficePageSession,
} from "@/components/backoffice/backoffice-page"
import { revalidatePendingDecisionCount } from "@/components/backoffice/backoffice-session-store"
import { KpiTabs } from "@/components/backoffice/kpi-tabs"
import {
  BackofficeToast,
  useBackofficeToast,
} from "@/components/backoffice/toast"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { ApiError } from "@/lib/api"
import { getCached, isError, revalidate } from "@/lib/backoffice/swr-cache"
import { swrKeys } from "@/lib/backoffice/swr-keys"
import {
  employeeHistoryWithin,
  matchesFilters,
  matchesType,
  stageItems,
  summarizeStages,
} from "./-adapter"
import {
  DecisionFooter,
  EvidenceSection,
  HistoryBlock,
} from "./-components/-decision-footer"
import { CaseDetailPane } from "./-components/-detail-pane"
import { QueuePanel } from "./-components/-queue-panel"
import type {
  CaseType,
  FinalizationOutcome,
  QueueItem,
  Stage,
} from "./-components/-types"
import {
  readUrlState,
  STAGES,
  type UrlState,
  writeUrlState,
} from "./-components/-url-state"
import {
  createApiQueueSource,
  isForbidden,
  mutationMessage,
  type QueueSnapshot,
  type QueueSource,
} from "./-data"

/** Row collapse duration; matches `duration-180` on the queue row wrapper. */
const ROW_COLLAPSE_MS = 180
const ROW_COLLAPSE_FALLBACK_MS = ROW_COLLAPSE_MS + 120

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
}

function wibClockNow() {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Jakarta",
  })
    .format(new Date())
    .replace(":", ".")
}

type LoadState =
  | { status: "loading"; snapshot: null; error: null; forbidden: false }
  | { status: "ready"; snapshot: QueueSnapshot; error: null; forbidden: false }
  | { status: "error"; snapshot: null; error: string; forbidden: boolean }

export function PerluDitindakPage() {
  return (
    <BackofficePage activeRoute="perlu-ditindak" title="Perlu ditindak">
      <PerluDitindakPageBody />
    </BackofficePage>
  )
}

export function PerluDitindakPageBody() {
  const session = useBackofficePageSession()
  const source = useMemo<QueueSource>(() => createApiQueueSource(), [])
  const isOwner = session.roles.includes("owner")
  const canDecideQueue = isOwner || session.roles.includes("supervisor")

  const initialUrl = useRef(readUrlState())
  const cachedQueue = useRef(getCached<QueueSnapshot>(swrKeys.queue()))
  const [state, setState] = useState<LoadState>(() =>
    cachedQueue.current
      ? {
          status: "ready",
          snapshot: cachedQueue.current,
          error: null,
          forbidden: false,
        }
      : { status: "loading", snapshot: null, error: null, forbidden: false }
  )
  const [urlState, setUrlState] = useState<UrlState>(initialUrl.current)
  const [outletFilter, setOutletFilter] = useState(initialUrl.current.outlet)
  const [query, setQuery] = useState(initialUrl.current.q)
  const [selectedId, setSelectedId] = useState(initialUrl.current.caseId)
  const [outcome, setOutcome] = useState<FinalizationOutcome>("present")
  const [decisionReason, setDecisionReason] = useState("")
  const [finalReason, setFinalReason] = useState("")
  const [reversalReason, setReversalReason] = useState("")
  const [reversalOpen, setReversalOpen] = useState(false)
  const [supplementBlocked, setSupplementBlocked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState("")
  const [decisionReasonError, setDecisionReasonError] = useState("")
  const [decisionReasonFocus, setDecisionReasonFocus] = useState(0)
  const [discovery, setDiscovery] = useState<
    "idle" | "loading" | "empty" | "error"
  >("idle")
  const [lastSearch, setLastSearch] = useState(wibClockNow)
  const [leavingId, setLeavingId] = useState("")
  const [leavingItem, setLeavingItem] = useState<QueueItem | null>(null)
  const [leavingIndex, setLeavingIndex] = useState(-1)
  const [shownDetailId, setShownDetailId] = useState("")
  const { toast, show, dismiss, hold } = useBackofficeToast()
  const pendingLeave = useRef<{
    nextId: string
    settled: Promise<boolean>
  } | null>(null)
  const ticket = useRef(0)

  const load = useCallback(
    async (options: { force?: boolean } = {}) => {
      const current = ++ticket.current
      try {
        const snapshot = await revalidate(
          swrKeys.queue(),
          () => source.load(),
          {
            force: options.force,
          }
        )
        if (ticket.current !== current) return
        setState({ status: "ready", snapshot, error: null, forbidden: false })
      } catch (caught) {
        if (ticket.current !== current) return
        // A superseded (aborted) read is not a failure to surface.
        if (!isError(caught)) return
        // 401/419 already reached the shell through `apiRequest`.
        setState({
          status: "error",
          snapshot: null,
          error:
            caught instanceof ApiError
              ? caught.message
              : "Antrean belum dapat dimuat. Periksa koneksi, lalu coba lagi.",
          forbidden: isForbidden(caught),
        })
      }
    },
    [source]
  )

  useEffect(() => {
    void load()
    return () => {
      ticket.current += 1
    }
  }, [load])

  // After a decision, the badge and queue both change: force a fresh read.
  const reloadAndRefreshBadge = useCallback(async () => {
    await load({ force: true })
    void revalidatePendingDecisionCount({ force: true })
  }, [load])

  const retry = useCallback(() => {
    setState({
      status: "loading",
      snapshot: null,
      error: null,
      forbidden: false,
    })
    void load({ force: true })
  }, [load])

  const setUrl = useCallback((next: Partial<UrlState>, replace = false) => {
    setUrlState((current) => {
      const updated = { ...current, ...next }
      writeUrlState(updated, replace)
      return updated
    })
  }, [])

  useEffect(() => {
    const onPopState = () => {
      const restored = readUrlState()
      setUrlState(restored)
      setOutletFilter(restored.outlet)
      setQuery(restored.q)
      setSelectedId(restored.caseId)
    }
    window.addEventListener("popstate", onPopState)
    return () => window.removeEventListener("popstate", onPopState)
  }, [])

  const items = state.snapshot?.items ?? []
  const outlets = state.snapshot?.outlets ?? []
  const actionable = useMemo(
    () => items.filter((item) => !item.onlyUnscheduled),
    [items]
  )
  const stageCounts = useMemo(() => summarizeStages(actionable), [actionable])
  const stageRows = useMemo(
    () => stageItems(actionable, urlState.stage),
    [actionable, urlState.stage]
  )
  const baseFiltered = useMemo(
    () => stageRows.filter((item) => matchesFilters(item, outletFilter, query)),
    [outletFilter, query, stageRows]
  )
  const visibleItems = useMemo(() => {
    const visible = baseFiltered.filter((item) =>
      matchesType(item, urlState.type)
    )
    // The decided row has left its stage; keep it in place while it collapses.
    if (
      leavingItem &&
      urlState.stage === "decision" &&
      !visible.some((item) => item.id === leavingItem.id) &&
      matchesType(leavingItem, urlState.type) &&
      matchesFilters(leavingItem, outletFilter, query)
    ) {
      const withLeaving = [...visible]
      withLeaving.splice(
        Math.min(Math.max(leavingIndex, 0), visible.length),
        0,
        leavingItem
      )
      return withLeaving
    }
    return visible
  }, [
    baseFiltered,
    leavingIndex,
    leavingItem,
    outletFilter,
    query,
    urlState.stage,
    urlState.type,
  ])
  const selected =
    visibleItems.find((item) => item.id === selectedId) ?? visibleItems[0]
  const selectedKey = selected?.id
  const suggestedOutcomeState: FinalizationOutcome =
    selected?.suggestedOutcome ?? "present"

  useEffect(() => {
    // The first case shown needs no entry fade.
    if (!shownDetailId && selectedKey) setShownDetailId(selectedKey)
  }, [selectedKey, shownDetailId])

  useEffect(() => {
    if (selected && selected.id !== selectedId) {
      setSelectedId(selected.id)
      setUrl({ caseId: selected.id }, true)
    }
    if (!visibleItems.length && selectedId) {
      setSelectedId("")
      setUrl({ caseId: "" }, true)
    }
  }, [selected, selectedId, visibleItems.length, setUrl])

  useEffect(() => {
    if (!selectedKey) return
    setOutcome(suggestedOutcomeState)
    setDecisionReason("")
    setFinalReason("")
    setReversalReason("")
    setReversalOpen(false)
    setSupplementBlocked(false)
    setActionError("")
    setDecisionReasonError("")
    // The draft only resets when the case or its server-suggested outcome
    // changes; `suggestedOutcomeState` is a primitive for that reason.
  }, [selectedKey, suggestedOutcomeState])

  // Photos and the review basis come from the effective projection. The key is
  // a primitive because this effect writes back into the row it read: keying on
  // `selected` would re-trigger itself. Every case with an employee and a work
  // date reads it: the recorded session photos matter before a decision too.
  const projectionKey =
    selected?.workDate && selected.employeeId
      ? `${selected.id}:${selected.employeeId}:${selected.workDate}`
      : ""
  const projectionItem = useRef<QueueItem | null>(null)
  if (selected && projectionKey) projectionItem.current = selected
  useEffect(() => {
    const item = projectionItem.current
    if (!projectionKey || !item?.workDate) return
    const id = item.id
    let cancelled = false
    source
      .dayContext(item)
      .then((context) => {
        if (cancelled) return
        setState((current) =>
          current.status === "ready"
            ? {
                ...current,
                snapshot: {
                  ...current.snapshot,
                  items: current.snapshot.items.map((row) =>
                    row.id === id
                      ? {
                          ...row,
                          sessionPhotos: context.photos,
                          reviewedBasis: context.reviewedBasis,
                          suggestedOutcome: context.outcome,
                          finalizationBlockedReason:
                            context.blockedReason ??
                            row.finalizationBlockedReason,
                        }
                      : row
                  ),
                },
              }
            : current
        )
      })
      .catch(() => {
        if (cancelled) return
        setState((current) =>
          current.status === "ready"
            ? {
                ...current,
                snapshot: {
                  ...current.snapshot,
                  items: current.snapshot.items.map((row) =>
                    row.id === id ? { ...row, photoUnavailable: true } : row
                  ),
                },
              }
            : current
        )
      })
    return () => {
      cancelled = true
    }
  }, [projectionKey, source])

  function chooseStage(stage: Stage) {
    setUrl({ stage, type: "all" })
    setActionError("")
  }

  function chooseCase(id: string) {
    setSelectedId(id)
    setUrl({ caseId: id })
    setActionError("")
  }

  function resetFilters() {
    setQuery("")
    setOutletFilter("all")
    setUrl({ q: "", outlet: "all", type: "all" })
  }

  function visibleTypeCount(type: CaseType) {
    return baseFiltered.filter((item) => item.type === type).length
  }

  async function mutate(
    action: () => Promise<void>,
    successMessage: string,
    fallback: string,
    fields: readonly string[],
    inlineField?: {
      field: string
      onError: (message: string) => void
    }
  ): Promise<boolean> {
    if (busy) return false
    setBusy(true)
    setActionError("")
    try {
      await action()
      await reloadAndRefreshBadge()
      show(successMessage)
      return true
    } catch (caught) {
      // A field-scoped validation error belongs next to its input; API errors
      // without that field still surface in the page-top alert.
      const scoped = inlineField
        ? caught instanceof ApiError
          ? caught.errors?.[inlineField.field]?.[0]
          : undefined
        : undefined
      if (inlineField && scoped) {
        inlineField.onError(scoped)
      } else {
        setActionError(mutationMessage(caught, fields, fallback))
      }
      return false
    } finally {
      setBusy(false)
    }
  }

  function decide(decision: "approved" | "rejected") {
    if (!selected || busy || !canDecideQueue) return
    const item = selected
    const index = visibleItems.findIndex((row) => row.id === item.id)
    // Advance to the row that slides into place; fall back to the one above.
    const next = visibleItems[index + 1] ?? visibleItems[index - 1]
    setLeavingId(item.id)
    setLeavingItem(item)
    setLeavingIndex(index)
    setDecisionReasonError("")
    const settled = mutate(
      () => source.decide(item, decision, decisionReason),
      decision === "approved"
        ? "Kasus disetujui · menunggu penetapan"
        : "Kasus ditolak · masuk riwayat",
      "Keputusan belum dapat disimpan.",
      ["decision", "reason"],
      {
        field: "reason",
        onError: (message) => {
          setDecisionReasonError(message)
          setDecisionReasonFocus((count) => count + 1)
        },
      }
    )
    pendingLeave.current = { nextId: next?.id ?? "", settled }
  }

  function finalize() {
    if (!selected || busy || !finalReason.trim()) return
    const item = selected
    const chosen = outcome
    void mutate(
      () =>
        source.finalize(
          item,
          chosen,
          finalReason.trim(),
          item.reviewedBasis ?? null
        ),
      `Hasil ditetapkan: ${OUTCOME_LABEL[chosen]}. Alasan dan revisi tercatat di riwayat.`,
      "Hasil kehadiran belum dapat ditetapkan.",
      ["outcome", "reason", "reviewed_basis", "work_date"]
    ).then((ok) => {
      if (ok) setFinalReason("")
    })
  }

  function reverse() {
    const decisionId = selected?.reversalDecisionId
    if (!selected || !decisionId || busy || !reversalReason.trim() || !isOwner)
      return
    const item = selected
    void mutate(
      () => source.reverse(item, decisionId, reversalReason.trim()),
      "Keputusan dibatalkan. Tinjau kembali hasil yang sudah ditetapkan.",
      "Keputusan belum dapat dibatalkan.",
      ["decision_id", "reason"]
    ).then((ok) => {
      if (!ok) return
      setReversalReason("")
      setReversalOpen(false)
    })
  }

  function discover() {
    if (discovery === "loading" || busy) return
    setDiscovery("loading")
    setActionError("")
    source
      .discover()
      .then(async (result) => {
        setLastSearch(wibClockNow())
        setDiscovery("idle")
        if (result.created > 0) setUrl({ stage: "decision", type: "all" })
        await reloadAndRefreshBadge()
        show(
          result.created > 0
            ? `${result.created} kasus baru ditemukan`
            : "Tidak ada kasus baru"
        )
      })
      .catch((caught: unknown) => {
        setDiscovery("error")
        setActionError(
          caught instanceof ApiError
            ? caught.message
            : "Pencarian tinjauan baru gagal."
        )
      })
  }

  function moveSelection(direction: -1 | 1) {
    if (!visibleItems.length) return
    const index = visibleItems.findIndex((item) => item.id === selected?.id)
    const nextIndex =
      (index + direction + visibleItems.length) % visibleItems.length
    chooseCase(visibleItems[nextIndex].id)
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement
      if (
        target instanceof Element &&
        target.closest("input, textarea, select, [role=dialog]")
      )
        return
      if (event.key === "ArrowDown" || event.key.toLowerCase() === "j") {
        event.preventDefault()
        moveSelection(1)
      } else if (event.key === "ArrowUp" || event.key.toLowerCase() === "k") {
        event.preventDefault()
        moveSelection(-1)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  })

  const finishLeaving = useCallback(() => {
    const pending = pendingLeave.current
    if (!pending) return
    pendingLeave.current = null
    // The collapse runs while the request is in flight, but the selection only
    // advances once the server confirmed the decision.
    void pending.settled.then((ok) => {
      setLeavingId("")
      setLeavingItem(null)
      setLeavingIndex(-1)
      if (!ok) return
      setSelectedId(pending.nextId)
      setUrl({ caseId: pending.nextId }, true)
    })
  }, [setUrl])

  useEffect(() => {
    if (!leavingId) return
    // Started after the collapse style is committed, so it cannot cut the
    // transition short. The row's transitionend normally finishes first.
    const timer = setTimeout(
      finishLeaving,
      prefersReducedMotion() ? 0 : ROW_COLLAPSE_FALLBACK_MS
    )
    return () => clearTimeout(timer)
  }, [leavingId, finishLeaving])

  if (state.status === "loading")
    return <QueueSkeleton label="Antrean perlu ditindak" />

  if (state.status === "error")
    return state.forbidden ? (
      <section
        aria-label="Antrean perlu ditindak"
        className="flex min-h-[260px] items-center justify-center rounded-[var(--radius-card)] border border-border bg-card p-6 text-center shadow-(--shadow-surface)"
      >
        <p className="text-label">Anda tidak punya akses ke bagian ini.</p>
      </section>
    ) : (
      <section
        aria-label="Antrean perlu ditindak"
        className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border border-border bg-card p-6 text-center shadow-(--shadow-surface)"
      >
        <p className="text-label">Antrean gagal dimuat</p>
        <p className="text-caption text-muted-foreground" role="alert">
          {state.error}
        </p>
        <Button onClick={retry} type="button" variant="outline">
          <RefreshCw aria-hidden="true" data-icon="inline-start" />
          Coba lagi
        </Button>
      </section>
    )

  const activeFilters =
    urlState.type !== "all" || outletFilter !== "all" || query.length > 0

  return (
    <section
      aria-label="Antrean perlu ditindak"
      className="flex min-w-0 flex-1 flex-col gap-5"
    >
      <KpiTabs
        className="grid-cols-1 md:grid-cols-3"
        controls="review-workspace"
        idPrefix="stage"
        items={STAGES.map(({ id, label }) => ({
          id,
          label,
          value: stageCounts[id],
          hint:
            id === "decision"
              ? oldestWaitingLabel(stageRows)
              : id === "finalization"
                ? "Catatan belum diperbarui"
                : "Ditolak atau ditetapkan",
        }))}
        label="Tahap tinjauan"
        onSelect={chooseStage}
        selected={urlState.stage}
      />

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div aria-live="polite" className="min-w-0 text-caption">
          {discovery === "loading" && (
            <p className="text-caption text-muted-foreground" role="status">
              Sedang mencari tinjauan baru…
            </p>
          )}
          {discovery === "empty" && (
            <p className="text-caption text-muted-foreground" role="status">
              Tidak ada kasus baru · terakhir dicari {lastSearch}
            </p>
          )}
          {discovery === "error" && (
            <p className="text-caption text-danger-strong" role="alert">
              Pencarian gagal. Coba lagi.
            </p>
          )}
        </div>
        <Button
          disabled={discovery === "loading"}
          onClick={discover}
          type="button"
        >
          <FileSearch aria-hidden="true" data-icon="inline-start" />
          {discovery === "loading" ? "Mencari…" : "Cari tinjauan baru"}
        </Button>
      </div>

      {actionError && (
        <Alert variant="destructive">
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}

      <div
        aria-labelledby={`stage-${urlState.stage}`}
        className="grid min-h-0 min-w-0 flex-1 gap-5 lg:grid-cols-12"
        id="review-workspace"
        role="tabpanel"
      >
        <QueuePanel
          activeFilters={activeFilters}
          baseCount={baseFiltered.length}
          lastSearch={lastSearch}
          leavingId={leavingId}
          onLeaveEnd={finishLeaving}
          outletFilter={outletFilter}
          outletOptions={outlets}
          query={query}
          selectedId={selected?.id ?? ""}
          simulation="berisi"
          stage={urlState.stage}
          stageCount={stageCounts[urlState.stage]}
          type={urlState.type}
          unscheduledCount={items.filter((item) => item.onlyUnscheduled).length}
          visibleItems={visibleItems}
          visibleTypeCounts={{
            correction: visibleTypeCount("correction"),
            leave: visibleTypeCount("leave"),
            missing: visibleTypeCount("missing"),
            conflict: visibleTypeCount("conflict"),
            overtime: visibleTypeCount("overtime"),
          }}
          onChooseCase={chooseCase}
          onOutletChange={(value) => {
            setOutletFilter(value)
            setUrl({ outlet: value })
          }}
          onQueryChange={(value) => {
            setQuery(value)
            setUrl({ q: value }, true)
          }}
          onRemoveOutlet={() => {
            setOutletFilter("all")
            setUrl({ outlet: "all" })
          }}
          onRemoveQuery={() => {
            setQuery("")
            setUrl({ q: "" }, true)
          }}
          onResetFilters={resetFilters}
          onRetry={retry}
          onTypeChange={(type) => setUrl({ type })}
        />

        <CaseDetailPane
          entering={Boolean(shownDetailId && shownDetailId !== selected?.id)}
          evidence={
            selected ? (
              <EvidenceSection
                item={selected}
                onSupplementChange={setSupplementBlocked}
              />
            ) : null
          }
          footer={
            <DecisionFooter
              busy={busy || supplementBlocked}
              canDecideRole={canDecideQueue}
              decisionReason={decisionReason}
              decisionReasonError={decisionReasonError}
              decisionReasonFocus={decisionReasonFocus}
              finalReason={finalReason}
              isOwner={isOwner}
              item={selected}
              onDecide={decide}
              onDecisionReason={(value) => {
                setDecisionReason(value)
                if (decisionReasonError) setDecisionReasonError("")
              }}
              onFinalReason={setFinalReason}
              onFinalize={finalize}
              onOutcome={setOutcome}
              onReverse={reverse}
              onReversalOpen={setReversalOpen}
              onReversalReason={setReversalReason}
              outcome={outcome}
              reversalOpen={reversalOpen}
              reversalReason={reversalReason}
              stage={urlState.stage}
            />
          }
          history={
            <HistoryBlock
              history={selected ? employeeHistoryWithin(items, selected) : []}
            />
          }
          item={selected}
          onAnimationSettled={setShownDetailId}
          onOpenEvidence={() => undefined}
          simulation="berisi"
          stage={urlState.stage}
        />
      </div>

      <BackofficeToast
        className="bottom-44"
        onDismiss={dismiss}
        onHold={hold}
        toast={toast}
      />
    </section>
  )
}

const OUTCOME_LABEL: Record<FinalizationOutcome, string> = {
  present: "Hadir",
  leave: "Cuti",
  sick: "Sakit",
  permission: "Izin",
  absence: "Tidak hadir",
  exceptional_attendance: "Kehadiran khusus",
}

function oldestWaitingLabel(items: readonly QueueItem[]) {
  const oldest = items
    .map((item) => Number(item.age.match(/^(\d+) hari/)?.[1] ?? 0))
    .reduce((max, days) => Math.max(max, days), 0)
  if (!oldest) return "semua hari ini"
  return oldest === 1 ? "tertua 1 hari" : `tertua ${oldest} hari`
}

function QueueSkeleton({ label }: { label: string }) {
  return (
    <section
      aria-busy="true"
      aria-label={label}
      className="flex min-h-0 flex-1 flex-col gap-5"
    >
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <Skeleton className="h-[92px] rounded-[10px] motion-reduce:animate-none" />
        <Skeleton className="h-[92px] rounded-[10px] motion-reduce:animate-none" />
        <Skeleton className="h-[92px] rounded-[10px] motion-reduce:animate-none" />
      </div>
      <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <div
            aria-label="Antrean sedang dimuat"
            className="space-y-3 p-4"
            role="region"
          >
            <Skeleton className="h-12 motion-reduce:animate-none" />
            <Skeleton className="h-12 motion-reduce:animate-none" />
            <Skeleton className="h-12 motion-reduce:animate-none" />
          </div>
        </Card>
        <Card className="gap-4 p-5 lg:col-span-7">
          <Skeleton className="h-8 w-1/2 motion-reduce:animate-none" />
          <Skeleton className="h-32 motion-reduce:animate-none" />
        </Card>
      </div>
    </section>
  )
}
