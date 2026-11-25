import { createFileRoute, notFound } from "@tanstack/react-router"
import { Check, FileSearch, UserRound } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { BackofficePreviewShell } from "@/components/backoffice/backoffice-preview-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { QueuePanel } from "./dev-backoffice-perlu-ditindak/-queue-panel"
import type {
  CaseType,
  QueueItem,
  Stage,
} from "./dev-backoffice-perlu-ditindak/-types"
import { AttendanceComparison } from "./dev-backoffice-perlu-ditindak/detail/-comparison"
import { EvidenceRow } from "./dev-backoffice-perlu-ditindak/detail/-evidence"
import { AttendanceTimeline } from "./dev-backoffice-perlu-ditindak/detail/-timeline"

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

const STAGES: { id: Stage; label: string }[] = [
  { id: "decision", label: "Perlu keputusan" },
  { id: "finalization", label: "Menunggu penetapan" },
  { id: "history", label: "Riwayat" },
]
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

type UrlState = {
  stage: Stage
  type: CaseType | "all"
  outlet: string
  q: string
  caseId: string
}

function readUrlState(): UrlState {
  if (typeof window === "undefined") {
    return { stage: "decision", type: "all", outlet: "all", q: "", caseId: "" }
  }
  const params = new URLSearchParams(window.location.search)
  const stageValue = params.get("stage")
  const typeValue = params.get("type")
  return {
    stage: STAGES.some(({ id }) => id === stageValue)
      ? (stageValue as Stage)
      : ("decision" as Stage),
    type: ["correction", "leave", "missing", "conflict"].includes(
      typeValue ?? ""
    )
      ? (typeValue as CaseType)
      : "all",
    outlet: params.get("outlet") ?? "all",
    q: params.get("q") ?? "",
    caseId: params.get("case") ?? "",
  }
}

function writeUrlState(
  state: ReturnType<typeof readUrlState>,
  replace = false
) {
  const url = new URL(window.location.href)
  const searchKeys = [
    ["stage", "stage"],
    ["type", "type"],
    ["outlet", "outlet"],
    ["q", "q"],
    ["case", "caseId"],
  ] as const
  for (const [key, stateKey] of searchKeys) {
    const value = state[stateKey]
    const defaultValue = key === "stage" ? "decision" : "all"
    if (value && value !== defaultValue) url.searchParams.set(key, value)
    else url.searchParams.delete(key)
  }
  window.history[replace ? "replaceState" : "pushState"]({}, "", url)
}

function stageItems(items: QueueItem[], stage: Stage) {
  return items.filter((item) =>
    stage === "decision"
      ? item.status === "pending"
      : stage === "finalization"
        ? item.status === "approved" && !item.finalized
        : item.status === "rejected" || item.finalized
  )
}

/** Row collapse duration; matches `duration-180` on the queue row wrapper. */
const ROW_COLLAPSE_MS = 180
/** Unmounts the leaving row if its `transitionend` never arrives. */
const ROW_COLLAPSE_FALLBACK_MS = ROW_COLLAPSE_MS + 120
const TOAST_VISIBLE_MS = 4880
const TOAST_EXIT_MS = 120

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

function OfflinePerluDitindakPreview() {
  const initialUrl = useRef(readUrlState())
  const [items, setItems] = useState<QueueItem[]>(INITIAL_ITEMS)
  const [urlState, setUrlState] = useState(initialUrl.current)
  const [outletFilter, setOutletFilter] = useState(urlState.outlet)
  const [query, setQuery] = useState(urlState.q)
  const [selectedId, setSelectedId] = useState(urlState.caseId)
  const [approveReasonOpen, setApproveReasonOpen] = useState(false)
  const [decisionReason, setDecisionReason] = useState("")
  const [finalReason, setFinalReason] = useState("")
  const [evidenceView, setEvidenceView] = useState("")
  const [toast, setToast] = useState("")
  const [toastClosing, setToastClosing] = useState(false)
  const [discovery, setDiscovery] = useState<
    "idle" | "loading" | "done" | "empty" | "error"
  >("idle")
  const [lastSearch, setLastSearch] = useState("08.40")
  const [simulation, setSimulation] = useState<
    "berisi" | "memuat" | "kosong" | "gagal" | "tidak-berwenang"
  >("berisi")
  const [undoItem, setUndoItem] = useState<QueueItem | null>(null)
  const [leavingId, setLeavingId] = useState("")
  const [leavingItem, setLeavingItem] = useState<QueueItem | null>(null)
  const [leavingIndex, setLeavingIndex] = useState(-1)
  const [shownDetailId, setShownDetailId] = useState("")
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const toastExitTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const discoveryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingLeave = useRef<{
    nextId: string
    message: string
    previous: QueueItem
  } | null>(null)

  const setUrl = useCallback(
    (next: Partial<typeof urlState>, replace = false) => {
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
      if (toastTimer.current) clearTimeout(toastTimer.current)
      if (toastExitTimer.current) clearTimeout(toastExitTimer.current)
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
    if (toastTimer.current) clearTimeout(toastTimer.current)
    if (toastExitTimer.current) clearTimeout(toastExitTimer.current)
    setToastClosing(false)
    setToast(message)
    setUndoItem(previous ?? null)
    toastTimer.current = setTimeout(() => {
      setToastClosing(true)
      toastExitTimer.current = setTimeout(() => {
        setToast("")
        setUndoItem(null)
      }, TOAST_EXIT_MS)
    }, TOAST_VISIBLE_MS)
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
    setItems((current) =>
      current.map((item) =>
        item.id === selected.id
          ? { ...item, status: decision, decisionNote: decisionReason.trim() }
          : item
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

  function undoDecision() {
    if (!undoItem) return
    setItems((current) =>
      current.map((item) => (item.id === undoItem.id ? undoItem : item))
    )
    setSelectedId(undoItem.id)
    setLeavingItem(null)
    setLeavingIndex(-1)
    setUrl({ stage: "decision", caseId: undoItem.id }, true)
    setToast("")
    setToastClosing(false)
    setUndoItem(null)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    if (toastExitTimer.current) clearTimeout(toastExitTimer.current)
    pendingLeave.current = null
    setLeavingId("")
  }

  function finalize() {
    if (selected?.status !== "approved" || !finalReason.trim()) return
    setItems((current) =>
      current.map((item) =>
        item.id === selected.id
          ? { ...item, finalized: true, finalizationNote: finalReason.trim() }
          : item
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
      setItems((current) => [...current, ...fresh])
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
  return (
    <BackofficePreviewShell
      activeRoute="perlu-ditindak"
      counts={{ "perlu-ditindak": stageCounts.decision }}
      popover={
        <>
          <label className="text-label" htmlFor="simulation-state">
            Keadaan antrean
          </label>
          <select
            className="h-8 min-w-0 flex-1 rounded-[8px] border border-border bg-card px-2 text-caption"
            id="simulation-state"
            onChange={(event) =>
              setSimulation(event.target.value as typeof simulation)
            }
            value={simulation}
          >
            <option value="berisi">Berisi</option>
            <option value="memuat">Memuat</option>
            <option value="kosong">Kosong</option>
            <option value="gagal">Gagal</option>
            <option value="tidak-berwenang">Tidak berwenang</option>
          </select>
        </>
      }
    >
      <main className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-1 flex-col gap-5 p-4 sm:p-5 lg:h-[calc(100dvh-64px)] lg:min-h-0 lg:overflow-hidden lg:pb-4">
        <div className="flex shrink-0 flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div>
            <h1 className="text-title">Perlu ditindak</h1>
            <p className="mt-1 text-caption text-muted-foreground">
              Terakhir dicari {lastSearch}
            </p>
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

        <div
          aria-label="Tahap tinjauan"
          className="grid shrink-0 grid-cols-1 gap-5 md:grid-cols-3"
          onKeyDown={(event) => {
            const currentIndex = STAGES.findIndex(
              ({ id }) => id === urlState.stage
            )
            const nextIndex =
              event.key === "ArrowRight"
                ? (currentIndex + 1) % STAGES.length
                : event.key === "ArrowLeft"
                  ? (currentIndex - 1 + STAGES.length) % STAGES.length
                  : event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? STAGES.length - 1
                      : -1
            if (nextIndex < 0) return
            event.preventDefault()
            const stage = STAGES[nextIndex]
            chooseStage(stage.id)
            document.getElementById(`stage-${stage.id}`)?.focus()
          }}
          role="tablist"
        >
          {STAGES.map(({ id, label }) => (
            <button
              aria-controls="review-workspace"
              aria-selected={urlState.stage === id}
              className={`flex min-h-[92px] flex-col justify-between rounded-[var(--radius-card)] border bg-card p-5 text-left text-card-foreground shadow-(--shadow-surface) transition-[border-color] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none ${urlState.stage === id ? "border-primary" : "border-border hover:border-border-hover"}`}
              id={`stage-${id}`}
              key={id}
              onClick={() => chooseStage(id)}
              role="tab"
              tabIndex={urlState.stage === id ? 0 : -1}
              type="button"
            >
              <span className="text-[13px] font-medium text-muted-foreground">
                {label}
              </span>{" "}
              <span className="flex items-end justify-between gap-3">
                <strong className="text-[27px] leading-none font-bold tabular-nums">
                  {stageCounts[id]}
                </strong>{" "}
                <span className="text-caption text-muted-foreground">
                  {id === "decision"
                    ? waitingOldest
                    : id === "finalization"
                      ? "Catatan belum diperbarui"
                      : "Ditolak atau ditetapkan"}
                </span>
              </span>
            </button>
          ))}
        </div>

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

          <section
            aria-label="Rincian kasus"
            className="h-full min-h-0 min-w-0 lg:col-span-7"
          >
            {simulation === "memuat" ? (
              <Card aria-label="Rincian sedang dimuat" className="gap-4 p-5">
                <Skeleton className="h-8 w-1/2 motion-reduce:animate-none" />
                <Skeleton className="h-32 motion-reduce:animate-none" />
                <Skeleton className="h-24 motion-reduce:animate-none" />
              </Card>
            ) : selected && simulation === "berisi" ? (
              <Card
                className={`flex h-full min-h-0 flex-col gap-0 overflow-hidden py-0 nexus:gap-0 dev-review-motion-card ${shownDetailId && shownDetailId !== selected.id ? "case-detail-enter" : ""}`}
                key={selected.id}
                onAnimationEnd={(event) => {
                  if (
                    event.target === event.currentTarget &&
                    event.animationName === "case-detail-enter"
                  )
                    setShownDetailId(selected.id)
                }}
              >
                <CardHeader className="shrink-0 border-b border-border px-5 py-5">
                  <div className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-label text-muted-foreground"
                    >
                      <UserRound aria-hidden="true" className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <CardTitle className="text-subtitle leading-tight">
                        {selected.employee}
                      </CardTitle>
                      <p className="mt-1 text-label text-foreground">
                        {selected.title}
                      </p>
                      <p className="mt-0.5 text-caption text-muted-foreground">
                        {selected.type === "conflict"
                          ? `${selected.leaveType ?? "Izin"} · ${selected.requestedRange ?? selected.date} · ${selected.outlet} · ${selected.age}`
                          : `${selected.outlet} · ${selected.date} · ${selected.age}`}
                      </p>
                    </div>
                    <Badge
                      variant={selected.employeeRequest ? "info" : "outline"}
                    >
                      {selected.employeeRequest
                        ? "Permintaan karyawan"
                        : "Temuan sistem"}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent
                  className={`flex min-h-0 flex-1 flex-col gap-5 overflow-x-hidden px-5 py-5 lg:grid lg:content-start ${selected.type === "leave" ? "lg:grid-cols-1" : "lg:grid-cols-2"} ${urlState.stage === "history" ? "overflow-y-auto" : "overflow-y-hidden"}`}
                >
                  {selected.type === "leave" && (
                    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 rounded-[8px] bg-muted/60 px-3 py-2 text-caption">
                      <span>
                        Tanggal izin:{" "}
                        <strong>
                          {selected.requestedRange ?? selected.date}
                        </strong>
                      </span>
                      <span>
                        Jenis: <strong>{selected.leaveType ?? "Izin"}</strong>
                      </span>
                    </div>
                  )}
                  {selected.type !== "leave" && (
                    <AttendanceTimeline item={selected} />
                  )}
                  {selected.type !== "leave" && (
                    <AttendanceComparison item={selected} />
                  )}
                  {selected.type === "leave" && (
                    <section className="shrink-0">
                      <h3 className="mb-2 text-label uppercase">
                        Presensi pada tanggal itu
                      </h3>
                      <p className="text-caption text-muted-foreground">
                        {selected.recordedIn === "—" &&
                        selected.recordedOut === "—"
                          ? "Tidak ada presensi"
                          : `${selected.recordedIn}–${selected.recordedOut}`}
                      </p>
                    </section>
                  )}
                  <section className="shrink-0">
                    <h3 className="mb-2 text-label uppercase">
                      Alasan karyawan
                    </h3>
                    <p className="text-caption">{selected.reason}</p>
                  </section>
                  <EvidenceRow item={selected} onOpen={setEvidenceView} />
                  {urlState.stage !== "finalization" && (
                    <details
                      className={`shrink-0 border-b border-border pb-2 ${selected.type === "leave" ? "" : "lg:col-span-2"}`}
                    >
                      <summary className="cursor-pointer text-label uppercase">
                        Riwayat karyawan
                      </summary>
                      <p className="mt-2 text-caption text-muted-foreground">
                        1 koreksi / 30 hari. Fixture riwayat untuk pratinjau
                        offline.
                      </p>
                    </details>
                  )}
                </CardContent>
                <div className="z-10 shrink-0 border-t border-border bg-card p-5">
                  {urlState.stage === "decision" && (
                    <div className="flex flex-col gap-2">
                      {!selected.permission && (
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
                            onChange={(event) =>
                              setDecisionReason(event.target.value)
                            }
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
                            disabled={
                              !selected.permission || Boolean(leavingId)
                            }
                            onClick={() => decide("rejected")}
                            type="button"
                            variant="outline"
                          >
                            Tolak
                          </Button>
                          <Button
                            disabled={
                              !selected.permission || Boolean(leavingId)
                            }
                            onClick={() => decide("approved")}
                            type="button"
                          >
                            <Check
                              aria-hidden="true"
                              data-icon="inline-start"
                            />
                            Setujui
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                  {urlState.stage === "finalization" && (
                    <div className="space-y-2">
                      <p className="text-label">
                        Disetujui — catatan presensi belum diperbarui
                      </p>
                      {selected.decisionNote && (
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
                          id="final-reason"
                          onChange={(event) =>
                            setFinalReason(event.target.value)
                          }
                          placeholder="Jelaskan hasil yang ditetapkan"
                          className="h-10 min-h-10 flex-1 resize-none"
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
                  )}
                  {urlState.stage === "history" && (
                    <div>
                      <p className="text-label">
                        {selected.status === "rejected"
                          ? "Ditolak"
                          : "Catatan presensi sudah diperbarui"}
                      </p>
                      {selected.decisionNote && (
                        <p className="mt-1 text-caption text-muted-foreground">
                          Alasan keputusan: {selected.decisionNote}
                        </p>
                      )}
                      {selected.finalizationNote && (
                        <p className="mt-1 text-caption text-muted-foreground">
                          Alasan penetapan: {selected.finalizationNote}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            ) : (
              <Card className="min-h-[260px] items-center justify-center p-6 text-center">
                <p className="text-label">
                  {simulation === "tidak-berwenang"
                    ? "Tidak berwenang melihat rincian ini"
                    : "Pilih kasus untuk melihat rinciannya"}
                </p>
              </Card>
            )}
          </section>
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
      {/* Mounted empty so screen readers register the live region before the
          first message. bottom-44 keeps it 12px above the tallest decision footer
          (stage 2, 164px including the page padding). */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-44 left-1/2 z-50 flex max-w-[calc(100vw-2.5rem)] -translate-x-1/2 justify-center"
        role="status"
      >
        {toast && (
          <div
            className={`pointer-events-auto flex items-center gap-3 rounded-[8px] border border-border bg-card px-4 py-3 shadow-sm ${toastClosing ? "review-toast-exit" : "review-toast-enter"}`}
          >
            <span className="text-label">{toast}</span>
            {undoItem && (
              <button
                className="min-h-8 font-semibold text-primary hover:underline"
                onClick={undoDecision}
                type="button"
              >
                Batalkan
              </button>
            )}
          </div>
        )}
      </div>
    </BackofficePreviewShell>
  )
}

// Nexus spacing and typography anchor the operations workspace; the queue/detail split keeps decisions scannable, while short motion clarifies stage and row changes. Fixture names and counts are illustrative offline data.
export const Route = createFileRoute("/dev-backoffice-perlu-ditindak")({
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
