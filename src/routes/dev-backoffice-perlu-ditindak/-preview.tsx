import { createFileRoute, notFound } from "@tanstack/react-router"
import { Check, FileSearch } from "lucide-react"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { BackofficePreviewShell } from "@/components/backoffice/backoffice-preview-shell"
import {
  DEV_STATES,
  DevStatePopover,
  devStateOptions,
  useDevState,
} from "@/components/backoffice/dev-state-popover"
import { KpiTabs } from "@/components/backoffice/kpi-tabs"
import { PageHeader } from "@/components/backoffice/page-header"
import {
  getSnapshot,
  type PreviewCorrection,
  subscribe,
  updatePreviewCorrection,
} from "@/components/backoffice/preview-store"
import {
  BackofficeToast,
  useBackofficeToast,
} from "@/components/backoffice/toast"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { stageOf } from "./perlu-ditindak/-adapter"
import { CaseDetailPane } from "./perlu-ditindak/-components/-detail-pane"
import { QueuePanel } from "./perlu-ditindak/-components/-queue-panel"
import type {
  CaseType,
  QueueItem,
  Stage,
} from "./perlu-ditindak/-components/-types"
import {
  readUrlState,
  STAGES,
  type UrlState,
  writeUrlState,
} from "./perlu-ditindak/-components/-url-state"

const INITIAL_ITEMS: QueueItem[] = [
  {
    id: "req-204",
    type: "correction",
    title: "Koreksi presensi keluar",
    employee: "Karyawan Contoh 04",
    outlet: "Outlet Utara",
    date: "Sen 24 Nov",
    age: "1 hari lalu",
    reason: "Lupa absen keluar, HP mati.",
    recordedIn: "08.12",
    recordedOut: "—",
    proposedIn: "08.12",
    proposedOut: "17.06",
    permission: true,
    employeeRequest: true,
    status: "pending",
    finalized: false,
  },
  {
    id: "req-205",
    type: "leave",
    title: "Permintaan izin keluarga",
    employee: "Karyawan Contoh 01",
    outlet: "Outlet Utara",
    date: "Sen 24 Nov",
    requestedRange: "24 Nov",
    leaveType: "Izin keluarga",
    age: "2 jam lalu",
    reason: "Keperluan keluarga.",
    recordedIn: "—",
    recordedOut: "—",
    proposedIn: "—",
    proposedOut: "—",
    permission: true,
    employeeRequest: true,
    status: "pending",
    finalized: false,
  },
  {
    id: "req-206",
    type: "correction",
    title: "Koreksi presensi masuk",
    employee: "Karyawan Contoh 06",
    outlet: "Outlet Selatan",
    date: "Min 23 Nov",
    age: "4 jam lalu",
    reason: "Presensi masuk tercatat terlambat karena koneksi terputus.",
    recordedIn: "09.14",
    recordedOut: "17.02",
    proposedIn: "09.02",
    proposedOut: "17.02",
    permission: true,
    employeeRequest: true,
    status: "pending",
    finalized: false,
  },
  {
    id: "req-207",
    type: "leave",
    title: "Permintaan izin",
    employee: "Karyawan Contoh 08",
    outlet: "Outlet Selatan",
    date: "Min 23 Nov",
    requestedRange: "23 Nov",
    leaveType: "Kontrol kesehatan",
    age: "6 jam lalu",
    reason: "Kontrol kesehatan.",
    recordedIn: "—",
    recordedOut: "—",
    proposedIn: "—",
    proposedOut: "—",
    permission: true,
    employeeRequest: true,
    status: "pending",
    finalized: false,
  },
  {
    id: "rev-301",
    type: "missing",
    title: "Lupa presensi keluar",
    employee: "Karyawan Contoh 02",
    outlet: "Outlet Selatan",
    date: "Min 23 Nov",
    age: "1 hari lalu",
    reason: "Sesi terbuka melewati akhir jadwal.",
    recordedIn: "09.04",
    recordedOut: "—",
    proposedIn: "09.04",
    proposedOut: "17.10",
    permission: true,
    employeeRequest: false,
    status: "pending",
    finalized: false,
  },
  {
    id: "rev-302",
    type: "conflict",
    title: "Izin berbenturan dengan presensi",
    employee: "Karyawan Contoh 03",
    outlet: "Outlet Utara",
    date: "Sab 22 Nov",
    requestedRange: "22 Nov",
    leaveType: "Izin keluarga",
    age: "1 hari lalu",
    reason: "Ada catatan presensi pada tanggal izin disetujui.",
    recordedIn: "08.04",
    recordedOut: "16.58",
    proposedIn: "—",
    proposedOut: "—",
    permission: false,
    employeeRequest: false,
    status: "pending",
    finalized: false,
  },
  {
    id: "rev-303",
    type: "missing",
    title: "Lupa presensi keluar",
    employee: "Karyawan Contoh 09",
    outlet: "Outlet Utara",
    date: "Jum 21 Nov",
    age: "2 hari lalu",
    reason: "Catatan keluar belum ditemukan.",
    recordedIn: "08.30",
    recordedOut: "—",
    proposedIn: "08.30",
    proposedOut: "17.00",
    permission: true,
    employeeRequest: false,
    status: "pending",
    finalized: false,
  },
  {
    id: "rev-304",
    type: "missing",
    title: "Lupa keluar + tanpa jadwal",
    employee: "Karyawan Contoh 02",
    outlet: "Outlet Utara",
    date: "Kam 20 Nov",
    age: "3 hari lalu",
    reason: "Indikator gabungan perlu ditinjau.",
    recordedIn: "09.12",
    recordedOut: "—",
    proposedIn: "09.12",
    proposedOut: "17.15",
    permission: true,
    employeeRequest: false,
    mixedUnscheduled: true,
    status: "pending",
    finalized: false,
  },
  {
    id: "rev-305",
    type: "correction",
    title: "Koreksi presensi masuk",
    employee: "Karyawan Contoh 10",
    outlet: "Outlet Selatan",
    date: "Kam 20 Nov",
    age: "3 hari lalu",
    reason: "Waktu presensi masuk perlu dikoreksi.",
    recordedIn: "08.15",
    recordedOut: "17.05",
    proposedIn: "08.05",
    proposedOut: "17.05",
    permission: true,
    employeeRequest: false,
    status: "pending",
    finalized: false,
  },
  {
    id: "req-208",
    type: "correction",
    title: "Koreksi presensi keluar",
    employee: "Karyawan Contoh 07",
    outlet: "Outlet Selatan",
    date: "Sen 24 Nov",
    age: "3 jam lalu",
    reason: "Catatan keluar tertukar dengan waktu istirahat.",
    recordedIn: "08.20",
    recordedOut: "12.00",
    proposedIn: "08.20",
    proposedOut: "17.00",
    permission: true,
    employeeRequest: true,
    status: "approved",
    finalized: false,
  },
  {
    id: "req-209",
    type: "correction",
    title: "Koreksi presensi masuk",
    employee: "Karyawan Contoh 05",
    outlet: "Outlet Utara",
    date: "Min 23 Nov",
    age: "1 hari lalu",
    reason: "Ponsel mati saat mulai bekerja.",
    recordedIn: "—",
    recordedOut: "17.10",
    proposedIn: "08.10",
    proposedOut: "17.10",
    permission: true,
    employeeRequest: true,
    status: "approved",
    finalized: false,
  },
  {
    id: "hist-401",
    type: "leave",
    title: "Permintaan izin",
    employee: "Karyawan Contoh 15",
    outlet: "Outlet Utara",
    date: "Jum 21 Nov",
    requestedRange: "21 Nov",
    leaveType: "Izin keluarga",
    age: "4 hari lalu",
    reason: "Izin keluarga.",
    recordedIn: "—",
    recordedOut: "—",
    proposedIn: "—",
    proposedOut: "—",
    permission: true,
    employeeRequest: true,
    status: "approved",
    finalized: true,
  },
  {
    id: "hist-402",
    type: "correction",
    title: "Koreksi presensi masuk",
    employee: "Karyawan Contoh 16",
    outlet: "Outlet Selatan",
    date: "Kam 20 Nov",
    age: "5 hari lalu",
    reason: "Waktu masuk disesuaikan dari bukti.",
    recordedIn: "08.45",
    recordedOut: "17.00",
    proposedIn: "08.15",
    proposedOut: "17.00",
    permission: true,
    employeeRequest: true,
    status: "approved",
    finalized: true,
  },
  {
    id: "hist-403",
    type: "missing",
    title: "Lupa presensi keluar",
    employee: "Karyawan Contoh 17",
    outlet: "Outlet Selatan",
    date: "Rab 19 Nov",
    age: "6 hari lalu",
    reason: "Waktu keluar tidak dapat diverifikasi.",
    recordedIn: "09.02",
    recordedOut: "—",
    proposedIn: "09.02",
    proposedOut: "—",
    permission: true,
    employeeRequest: false,
    status: "rejected",
    finalized: false,
  },
  ...Array.from({ length: 4 }, (_, index) => ({
    id: `unscheduled-${index + 1}`,
    type: "missing" as const,
    title: "Kerja tanpa jadwal",
    employee: `Karyawan Contoh ${String(index + 18).padStart(2, "0")}`,
    outlet: index % 2 ? "Outlet Utara" : "Outlet Selatan",
    date: "Sen 24 Nov",
    age: "1 hari lalu",
    reason: "Fixture indikator tunggal unscheduled_work.",
    recordedIn: "08.00",
    recordedOut: "16.00",
    proposedIn: "—",
    proposedOut: "—",
    permission: true,
    employeeRequest: false,
    status: "pending" as const,
    finalized: false,
    onlyUnscheduled: true,
  })),
]

function previewCorrectionToQueueItem(
  correction: PreviewCorrection
): QueueItem {
  return {
    id: correction.id,
    type: "correction",
    title: "Koreksi presensi oleh Supervisor",
    employee: correction.employee,
    employeeId: correction.employeeId,
    outletId: correction.outletId,
    outlet: correction.outlet,
    date: correction.date,
    sessionDate: correction.sessionDate,
    supervisorCorrectionKind: correction.correctionKind,
    age: "Baru diajukan",
    reason: correction.reason,
    recordedIn: correction.recordedIn,
    recordedOut: correction.recordedOut,
    recordedEvidence: correction.recordedEvidence,
    proposedIn: correction.proposedIn,
    proposedOut: correction.proposedOut,
    proposedOutNextDay: correction.proposedOutNextDay,
    permission: true,
    employeeRequest: false,
    status: correction.status,
    finalized: correction.finalized,
    supervisorCorrection: true,
    previewCorrectionId: correction.id,
    decisionNote: correction.decisionNote,
    finalizationNote: correction.finalizationNote,
  }
}

const DISCOVERED_ITEMS: QueueItem[] = [
  {
    id: "discovered-501",
    type: "conflict",
    title: "Potensi tidak hadir",
    employee: "Karyawan Contoh 19",
    outlet: "Outlet Utara",
    date: "Sel 25 Nov",
    age: "Baru ditemukan",
    reason: "Fixture tinjauan baru dari pencarian offline.",
    recordedIn: "—",
    recordedOut: "—",
    proposedIn: "—",
    proposedOut: "—",
    permission: true,
    employeeRequest: false,
    status: "pending",
    finalized: false,
  },
  {
    id: "discovered-502",
    type: "missing",
    title: "Lupa presensi keluar",
    employee: "Karyawan Contoh 20",
    outlet: "Outlet Selatan",
    date: "Sel 25 Nov",
    age: "Baru ditemukan",
    reason: "Fixture tinjauan baru dari pencarian offline.",
    recordedIn: "08.10",
    recordedOut: "—",
    proposedIn: "08.10",
    proposedOut: "17.00",
    permission: true,
    employeeRequest: false,
    status: "pending",
    finalized: false,
  },
]

function stageItems(items: QueueItem[], stage: Stage) {
  return items.filter((item) => stageOf(item) === stage)
}

/** Row collapse duration; matches `duration-180` on the queue row wrapper. */
const ROW_COLLAPSE_MS = 180
/** Unmounts the leaving row if its `transitionend` never arrives. */
const ROW_COLLAPSE_FALLBACK_MS = ROW_COLLAPSE_MS + 120

function matchesFilters(item: QueueItem, outlet: string, query: string) {
  return (
    (outlet === "all" || item.outlet === outlet) &&
    `${item.employee} ${item.title} ${item.outlet}`
      .toLocaleLowerCase("id-ID")
      .includes(query.toLocaleLowerCase("id-ID"))
  )
}

function matchesType(item: QueueItem, type: string) {
  return type === "all" || item.type === type
}

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
}

export function actionableQueue<T extends { onlyUnscheduled?: boolean }>(
  items: T[]
) {
  return items.filter((item) => !item.onlyUnscheduled)
}

export function previewDecisionCount(
  corrections: readonly PreviewCorrection[]
) {
  const items = [
    ...INITIAL_ITEMS,
    ...corrections.map(previewCorrectionToQueueItem),
  ]
  return stageItems(actionableQueue(items), "decision").length
}

function OfflinePerluDitindakPreview() {
  const initialUrl = useRef(readUrlState())
  const [fixtureItems, setFixtureItems] = useState<QueueItem[]>(INITIAL_ITEMS)
  const previewCorrections = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getSnapshot
  )
  const items = useMemo(
    () => [
      ...fixtureItems,
      ...previewCorrections.map(previewCorrectionToQueueItem),
    ],
    [fixtureItems, previewCorrections]
  )
  const [urlState, setUrlState] = useState(initialUrl.current)
  const [outletFilter, setOutletFilter] = useState(urlState.outlet)
  const [query, setQuery] = useState(urlState.q)
  const [selectedId, setSelectedId] = useState(urlState.caseId)
  const [approveReasonOpen, setApproveReasonOpen] = useState(false)
  const [decisionReason, setDecisionReason] = useState("")
  const [finalReason, setFinalReason] = useState("")
  const [evidenceView, setEvidenceView] = useState("")
  const { toast, show, dismiss, hold } = useBackofficeToast()
  const [discovery, setDiscovery] = useState<
    "idle" | "loading" | "done" | "empty" | "error"
  >("idle")
  const [lastSearch, setLastSearch] = useState("08.40")
  const [simulation, setSimulation] = useDevState(DEV_STATES, "berisi")
  const [leavingId, setLeavingId] = useState("")
  const [leavingItem, setLeavingItem] = useState<QueueItem | null>(null)
  const [leavingIndex, setLeavingIndex] = useState(-1)
  const [shownDetailId, setShownDetailId] = useState("")
  const discoveryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingLeave = useRef<{
    nextId: string
    message: string
    previous: QueueItem
  } | null>(null)

  const setUrl = useCallback(
    (next: Partial<UrlState>, replace = false) => {
      const updated = { ...urlState, ...next }
      writeUrlState(updated, replace)
      setUrlState(updated)
    },
    [urlState]
  )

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

  useEffect(
    () => () => {
      if (discoveryTimer.current) clearTimeout(discoveryTimer.current)
    },
    []
  )

  const actionable = useMemo(() => actionableQueue(items), [items])
  const stageCounts = useMemo(
    () => ({
      decision: stageItems(actionable, "decision").length,
      finalization: stageItems(actionable, "finalization").length,
      history: stageItems(actionable, "history").length,
    }),
    [actionable]
  )
  const stageRows = useMemo(
    () => stageItems(actionable, urlState.stage),
    [actionable, urlState.stage]
  )
  const baseFiltered = useMemo(
    () => stageRows.filter((item) => matchesFilters(item, outletFilter, query)),
    [outletFilter, query, stageRows]
  )
  const visibleItems = useMemo(() => {
    // Same order as the grouped queue (employee requests first), so keyboard
    // navigation and auto-advance follow what is on screen.
    const visible = baseFiltered
      .filter((item) => matchesType(item, urlState.type))
      .sort((a, b) => Number(b.employeeRequest) - Number(a.employeeRequest))
    // The decided row has already left its stage; keep it in place while it collapses.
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

  const selectedIdValue = selected?.id
  useEffect(() => {
    // The first case shown needs no entry fade.
    if (!shownDetailId && selectedIdValue) setShownDetailId(selectedIdValue)
  }, [selectedIdValue, shownDetailId])
  useEffect(() => {
    if (selected && selected.id !== selectedId) {
      setSelectedId(selected.id)
      setUrl({ caseId: selected.id }, true)
    }
    if (!visibleItems.length && selectedId) {
      setSelectedId("")
      setUrl({ caseId: "" }, true)
    }
  }, [selected, selectedId, setUrl, visibleItems.length])

  function chooseStage(stage: Stage) {
    setUrl({ stage, type: "all" })
    setDecisionReason("")
    setFinalReason("")
  }

  function chooseCase(id: string) {
    setSelectedId(id)
    setUrl({ caseId: id })
    setDecisionReason("")
    setFinalReason("")
  }

  function resetFilters() {
    setQuery("")
    setOutletFilter("all")
    setUrl({ q: "", outlet: "all", type: "all" })
  }

  function visibleTypeCount(type: CaseType) {
    return baseFiltered.filter((item) => item.type === type).length
  }

  function showToast(message: string, previous?: QueueItem) {
    show(
      message,
      previous ? { onClick: () => undoDecision(previous) } : undefined
    )
  }

  function decide(decision: "approved" | "rejected") {
    if (!selected?.permission || leavingId) return
    const index = visibleItems.findIndex((item) => item.id === selected.id)
    // Advance to the row that slides into place; fall back to the one above.
    const next = visibleItems[index + 1] ?? visibleItems[index - 1]
    pendingLeave.current = {
      nextId: next?.id ?? "",
      message:
        decision === "approved"
          ? "Disetujui · menunggu penetapan"
          : "Ditolak · masuk riwayat",
      previous: selected,
    }
    setLeavingId(selected.id)
    setLeavingItem(selected)
    setLeavingIndex(index)
    const changes = {
      status: decision,
      decisionNote: decisionReason.trim(),
    } as const
    if (selected.previewCorrectionId)
      updatePreviewCorrection(selected.previewCorrectionId, changes)
    else
      setFixtureItems((current) =>
        current.map((item) =>
          item.id === selected.id ? { ...item, ...changes } : item
        )
      )
    setDecisionReason("")
    setApproveReasonOpen(false)
  }

  function finishLeaving() {
    const pending = pendingLeave.current
    if (!pending) return
    pendingLeave.current = null
    setLeavingId("")
    setLeavingItem(null)
    setLeavingIndex(-1)
    setSelectedId(pending.nextId)
    setUrl({ caseId: pending.nextId }, true)
    showToast(pending.message, pending.previous)
  }
  const finishLeavingRef = useRef(finishLeaving)
  finishLeavingRef.current = finishLeaving

  useEffect(() => {
    if (!leavingId) return
    // Started after the collapse style is committed, so it cannot cut the
    // transition short. The row's transitionend normally finishes first.
    const timer = setTimeout(
      () => finishLeavingRef.current(),
      prefersReducedMotion() ? 0 : ROW_COLLAPSE_FALLBACK_MS
    )
    return () => clearTimeout(timer)
  }, [leavingId])

  function undoDecision(undoItem: QueueItem) {
    const previewStatus =
      undoItem.status === "cancelled" ? "rejected" : undoItem.status
    if (undoItem.previewCorrectionId)
      updatePreviewCorrection(undoItem.previewCorrectionId, {
        status: previewStatus,
        finalized: undoItem.finalized,
        decisionNote: undoItem.decisionNote,
        finalizationNote: undoItem.finalizationNote,
      })
    else
      setFixtureItems((current) =>
        current.map((item) => (item.id === undoItem.id ? undoItem : item))
      )
    setSelectedId(undoItem.id)
    setLeavingItem(null)
    setLeavingIndex(-1)
    setUrl({ stage: "decision", caseId: undoItem.id }, true)
    pendingLeave.current = null
    setLeavingId("")
  }

  function finalize() {
    if (selected?.status !== "approved" || !finalReason.trim()) return
    const changes = {
      finalized: true,
      finalizationNote: finalReason.trim(),
    }
    if (selected.previewCorrectionId)
      updatePreviewCorrection(selected.previewCorrectionId, changes)
    else
      setFixtureItems((current) =>
        current.map((item) =>
          item.id === selected.id ? { ...item, ...changes } : item
        )
      )
    setFinalReason("")
    showToast("Catatan presensi sudah diperbarui")
  }

  function discover() {
    if (discovery === "loading") return
    setDiscovery("loading")
    discoveryTimer.current = setTimeout(() => {
      setLastSearch("08.42")
      const fresh = DISCOVERED_ITEMS.filter(
        (candidate) => !items.some((item) => item.id === candidate.id)
      )
      if (!fresh.length) {
        setDiscovery("empty")
        return
      }
      setFixtureItems((current) => [...current, ...fresh])
      setDiscovery("done")
      setUrl({ stage: "decision", type: "all" })
    }, 650)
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

  const activeFilters =
    urlState.type !== "all" || outletFilter !== "all" || query.length > 0
  const waitingOldest = stageItems(actionable, "decision").some(
    (item) => item.age === "6 hari lalu"
  )
    ? "tertua 6 hari"
    : "tertua 3 hari"

  const footer =
    urlState.stage === "decision" ? (
      <div className="flex flex-col gap-2">
        {selected && !selected.permission && (
          <p className="text-caption text-warning-strong">
            Keputusan memerlukan pengelola lain.
          </p>
        )}
        {approveReasonOpen && (
          <label
            className="flex flex-col gap-1 text-label lg:flex-row lg:items-center lg:gap-3"
            htmlFor="decision-reason"
          >
            Alasan persetujuan{" "}
            <Textarea
              id="decision-reason"
              onChange={(event) => setDecisionReason(event.target.value)}
              placeholder="Tambahkan konteks (opsional)"
              value={decisionReason}
            />
          </label>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            aria-expanded={approveReasonOpen}
            className="min-h-8 px-0 text-caption text-muted-foreground hover:text-foreground"
            onClick={() => setApproveReasonOpen((open) => !open)}
            type="button"
          >
            {approveReasonOpen ? "Tutup alasan" : "Tambah alasan"}
          </button>
          <div className="flex gap-2">
            <Button
              disabled={!selected?.permission || Boolean(leavingId)}
              onClick={() => decide("rejected")}
              type="button"
              variant="outline"
            >
              Tolak
            </Button>
            <Button
              disabled={!selected?.permission || Boolean(leavingId)}
              onClick={() => decide("approved")}
              type="button"
            >
              <Check aria-hidden="true" data-icon="inline-start" />
              Setujui
            </Button>
          </div>
        </div>
      </div>
    ) : urlState.stage === "finalization" ? (
      <div className="space-y-2">
        <p className="text-label">
          Disetujui — catatan presensi belum diperbarui
        </p>
        {selected?.decisionNote && (
          <p className="text-caption text-muted-foreground">
            Alasan keputusan: {selected.decisionNote}
          </p>
        )}
        <label
          className="flex flex-col gap-1 text-label lg:flex-row lg:items-center lg:gap-3"
          htmlFor="final-reason"
        >
          Alasan penetapan{" "}
          <Textarea
            className="h-10 min-h-10 flex-1 resize-none"
            id="final-reason"
            onChange={(event) => setFinalReason(event.target.value)}
            placeholder="Jelaskan hasil yang ditetapkan"
            value={finalReason}
          />
        </label>
        <div className="flex justify-end">
          <Button
            disabled={!finalReason.trim()}
            onClick={finalize}
            type="button"
          >
            Tetapkan hasil
          </Button>
        </div>
      </div>
    ) : (
      <div>
        <p className="text-label">
          {selected?.status === "rejected"
            ? "Ditolak"
            : "Catatan presensi sudah diperbarui"}
        </p>
        {selected?.decisionNote && (
          <p className="mt-1 text-caption text-muted-foreground">
            Alasan keputusan: {selected.decisionNote}
          </p>
        )}
        {selected?.finalizationNote && (
          <p className="mt-1 text-caption text-muted-foreground">
            Alasan penetapan: {selected.finalizationNote}
          </p>
        )}
      </div>
    )

  return (
    <BackofficePreviewShell
      activeRoute="perlu-ditindak"
      counts={{ "perlu-ditindak": stageCounts.decision }}
      devControls={
        <DevStatePopover
          id="simulation-state"
          onChange={setSimulation}
          options={devStateOptions(DEV_STATES)}
          value={simulation}
        />
      }
    >
      <main className="flex w-full max-w-[1440px] min-w-0 flex-1 flex-col gap-5 p-5 lg:h-[calc(100dvh-64px)] lg:min-h-0 lg:overflow-hidden">
        <PageHeader
          actions={
            <Button
              disabled={discovery === "loading"}
              onClick={discover}
              type="button"
            >
              <FileSearch aria-hidden="true" data-icon="inline-start" />
              {discovery === "loading" ? "Mencari…" : "Cari tinjauan baru"}
            </Button>
          }
          className="shrink-0 md:min-h-8 md:items-center"
          description={`Terakhir dicari ${lastSearch}`}
          title="Perlu ditindak"
        />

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
                ? waitingOldest
                : id === "finalization"
                  ? "Catatan belum diperbarui"
                  : "Ditolak atau ditetapkan",
          }))}
          label="Tahap tinjauan"
          onSelect={chooseStage}
          selected={urlState.stage}
        />

        {discovery !== "idle" && (
          <div aria-live="polite" className="shrink-0 text-caption">
            {discovery === "loading" && (
              <p className="text-caption text-muted-foreground" role="status">
                Sedang mencari tinjauan baru…
              </p>
            )}
            {discovery === "done" && (
              <p className="text-caption text-success-strong" role="status">
                2 kasus baru ditemukan
              </p>
            )}
            {discovery === "empty" && (
              <p className="text-caption text-muted-foreground" role="status">
                Tidak ada kasus baru
              </p>
            )}
            {discovery === "error" && (
              <p className="text-caption text-danger-strong" role="alert">
                Pencarian gagal. Coba lagi.
              </p>
            )}
          </div>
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
            query={query}
            selectedId={selected?.id ?? ""}
            simulation={simulation}
            stage={urlState.stage}
            stageCount={stageCounts[urlState.stage]}
            type={urlState.type}
            unscheduledCount={
              items.filter((item) => item.onlyUnscheduled).length
            }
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
            onRetry={() => setSimulation("berisi")}
            onTypeChange={(type) => setUrl({ type })}
          />

          <CaseDetailPane
            entering={Boolean(shownDetailId && shownDetailId !== selected?.id)}
            footer={footer}
            history={
              <p className="text-caption text-muted-foreground">
                1 koreksi / 30 hari. Fixture riwayat untuk pratinjau offline.
              </p>
            }
            item={selected}
            onAnimationSettled={setShownDetailId}
            onOpenEvidence={setEvidenceView}
            simulation={simulation}
            stage={urlState.stage}
          />
        </div>
      </main>
      <Dialog
        onOpenChange={(open) => {
          if (!open) setEvidenceView("")
        }}
        open={Boolean(evidenceView)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{evidenceView}</DialogTitle>
            <DialogDescription>
              Pratinjau placeholder fixture offline. Bukti produksi tidak
              dimuat.
            </DialogDescription>
          </DialogHeader>
          <div className="grid min-h-56 place-items-center rounded-[8px] bg-muted">
            <span className="text-caption text-muted-foreground">
              Bukti fixture, tidak ada gambar produksi
            </span>
          </div>
          <p className="text-caption text-muted-foreground">
            18 m dari titik outlet · 17.06
          </p>
        </DialogContent>
      </Dialog>
      {/* bottom-44 keeps the toast 12px above the tallest decision footer
          (stage 2, 164px including the page padding). */}
      <BackofficeToast
        className="bottom-44"
        onDismiss={dismiss}
        onHold={hold}
        toast={toast}
      />
    </BackofficePreviewShell>
  )
}

// Nexus spacing and typography anchor the operations workspace; the queue/detail split keeps decisions scannable, while short motion clarifies stage and row changes. Fixture names and counts are illustrative offline data.
export const Route = createFileRoute("/dev-backoffice-perlu-ditindak")({
  // URL-driven fixture state is read on the client; skip SSR to avoid hydration mismatches.
  ssr: false,
  validateSearch: (search: Record<string, unknown>) => ({
    stage: typeof search.stage === "string" ? search.stage : "decision",
    type: typeof search.type === "string" ? search.type : "all",
    outlet: typeof search.outlet === "string" ? search.outlet : "all",
    q: typeof search.q === "string" ? search.q : "",
    case: typeof search.case === "string" ? search.case : "",
  }),
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({ meta: [{ title: "Pratinjau Perlu ditindak | HadirinAja" }] }),
  component: OfflinePerluDitindakPreview,
})
