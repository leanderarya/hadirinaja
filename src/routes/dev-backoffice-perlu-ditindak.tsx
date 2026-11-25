import { createFileRoute, notFound } from "@tanstack/react-router"
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock3,
  FileSearch,
  Image,
  MapPin,
  Menu,
  RefreshCw,
  Search,
  X,
} from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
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

type Stage = "decision" | "finalization" | "history"
type CaseType = "correction" | "leave" | "missing" | "conflict"
type QueueItem = {
  id: string
  type: CaseType
  title: string
  employee: string
  outlet: string
  date: string
  age: string
  reason: string
  recordedIn: string
  recordedOut: string
  proposedIn: string
  proposedOut: string
  permission: boolean
  employeeRequest: boolean
  mixedUnscheduled?: boolean
  status: "pending" | "approved" | "rejected"
  finalized: boolean
  onlyUnscheduled?: boolean
  decisionNote?: string
  finalizationNote?: string
}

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

const TYPE_LABELS: Record<CaseType, string> = {
  correction: "Koreksi",
  leave: "Izin",
  missing: "Lupa keluar",
  conflict: "Konflik",
}
const TYPE_ORDER: CaseType[] = ["correction", "leave", "missing", "conflict"]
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
    type: TYPE_ORDER.includes(typeValue as CaseType)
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

function timePosition(value: string) {
  if (value === "—") return null
  const [hours, minutes] = value.split(".").map(Number)
  return Math.max(0, Math.min(100, ((hours * 60 + minutes - 360) / 1080) * 100))
}

function durationLabel(start: string, end: string) {
  if (start === "—" || end === "—") return "—"
  const [startHour, startMinute] = start.split(".").map(Number)
  const [endHour, endMinute] = end.split(".").map(Number)
  const duration = endHour * 60 + endMinute - (startHour * 60 + startMinute)
  if (duration < 0) return "—"
  return `${Math.floor(duration / 60)}j ${String(duration % 60).padStart(2, "0")}m`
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
  const [evidenceOpen, setEvidenceOpen] = useState(false)
  const [evidenceView, setEvidenceView] = useState("")
  const [toast, setToast] = useState("")
  const [discovery, setDiscovery] = useState<
    "idle" | "loading" | "done" | "empty" | "error"
  >("idle")
  const [lastSearch, setLastSearch] = useState("08.40")
  const [simulation, setSimulation] = useState<
    "berisi" | "memuat" | "kosong" | "gagal" | "tidak-berwenang"
  >("berisi")
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [undoItem, setUndoItem] = useState<QueueItem | null>(null)
  const [leavingId, setLeavingId] = useState("")
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const discoveryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const decisionTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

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
      if (discoveryTimer.current) clearTimeout(discoveryTimer.current)
      if (decisionTimer.current) clearTimeout(decisionTimer.current)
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
    () =>
      stageRows.filter((item) => {
        const outletMatch =
          outletFilter === "all" || item.outlet === outletFilter
        const queryMatch = `${item.employee} ${item.title} ${item.outlet}`
          .toLocaleLowerCase("id-ID")
          .includes(query.toLocaleLowerCase("id-ID"))
        return outletMatch && queryMatch
      }),
    [outletFilter, query, stageRows]
  )
  const visibleItems = useMemo(
    () =>
      baseFiltered.filter(
        (item) => urlState.type === "all" || item.type === urlState.type
      ),
    [baseFiltered, urlState.type]
  )
  const selected =
    visibleItems.find((item) => item.id === selectedId) ?? visibleItems[0]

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
    setEvidenceOpen(false)
    setDecisionReason("")
    setFinalReason("")
  }

  function chooseCase(id: string) {
    setSelectedId(id)
    setUrl({ caseId: id })
    setEvidenceOpen(false)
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
    setToast(message)
    setUndoItem(previous ?? null)
    toastTimer.current = setTimeout(() => {
      setToast("")
      setUndoItem(null)
    }, 5000)
  }

  function decide(decision: "approved" | "rejected") {
    if (!selected?.permission) return
    const previous = selected
    setLeavingId(selected.id)
    decisionTimer.current = setTimeout(() => {
      setItems((current) =>
        current.map((item) =>
          item.id === selected.id
            ? { ...item, status: decision, decisionNote: decisionReason.trim() }
            : item
        )
      )
      setLeavingId("")
    }, 200)
    const next = visibleItems.find((item) => item.id !== selected.id)
    setSelectedId(next?.id ?? "")
    setUrl({ caseId: next?.id ?? "" }, true)
    setDecisionReason("")
    setApproveReasonOpen(false)
    showToast(
      decision === "approved"
        ? "Disetujui · menunggu penetapan"
        : "Ditolak · masuk riwayat",
      previous
    )
  }

  function undoDecision() {
    if (!undoItem) return
    setItems((current) =>
      current.map((item) => (item.id === undoItem.id ? undoItem : item))
    )
    setSelectedId(undoItem.id)
    setUrl({ stage: "decision", caseId: undoItem.id }, true)
    setToast("")
    setUndoItem(null)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    if (decisionTimer.current) clearTimeout(decisionTimer.current)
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
  const recordedStart = selected ? timePosition(selected.recordedIn) : null
  const recordedEnd = selected ? timePosition(selected.recordedOut) : null
  const proposedStart = selected ? timePosition(selected.proposedIn) : null
  const proposedEnd = selected ? timePosition(selected.proposedOut) : null
  const openEnd = selected
    ? timePosition(
        selected.proposedOut === "—" ? "17.00" : selected.proposedOut
      )
    : null

  return (
    <div className="flex min-h-screen overflow-x-hidden bg-canvas text-foreground nexus:bg-(--canvas)">
      {sidebarOpen && (
        <button
          aria-label="Tutup navigasi"
          className="fixed inset-0 z-30 bg-black/20 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          type="button"
        />
      )}
      <aside
        aria-label="Navigasi utama"
        className={`fixed inset-y-0 left-0 z-40 flex w-[240px] shrink-0 flex-col border-r border-border bg-card p-4 transition-transform duration-200 ease-out motion-reduce:transition-none lg:sticky lg:top-0 lg:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex items-center justify-between px-2 pt-1 pb-6">
          <a
            className="text-[19px] font-bold tracking-tight"
            href="/dev-backoffice-perlu-ditindak"
          >
            HadirinAja
          </a>
          <button
            aria-label="Tutup navigasi"
            className="grid size-10 place-items-center rounded-[8px] border border-border text-muted-foreground lg:hidden"
            onClick={() => setSidebarOpen(false)}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
        <p className="mb-2 px-2.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
          Presensi
        </p>
        <nav aria-label="Presensi" className="flex flex-col gap-1">
          <a
            className="flex min-h-10 items-center gap-2.5 rounded-[8px] px-2.5 text-[13px] font-medium text-muted-foreground hover:bg-muted"
            href="/dev-backoffice-hari-ini"
          >
            <Clock3 aria-hidden="true" className="size-4" />
            Hari ini
          </a>
          <a
            aria-current="page"
            className="flex min-h-10 items-center gap-2.5 rounded-[8px] bg-muted px-2.5 text-[13px] font-medium text-foreground"
            href="/dev-backoffice-perlu-ditindak"
          >
            <AlertTriangle aria-hidden="true" className="size-4 text-primary" />
            Perlu ditindak
          </a>
        </nav>
        <p className="mt-auto border-t border-border pt-4 text-[11px] text-muted-foreground">
          Organisasi Contoh
        </p>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-border bg-card px-4 sm:px-6">
          <button
            aria-expanded={sidebarOpen}
            aria-label="Buka navigasi"
            className="grid size-10 place-items-center rounded-[8px] border border-border text-muted-foreground lg:hidden"
            onClick={() => setSidebarOpen(true)}
            type="button"
          >
            <Menu aria-hidden="true" className="size-4" />
          </button>
          <p className="hidden flex-1 text-[13px] font-medium text-muted-foreground lg:block">
            Organisasi Contoh
          </p>
          <p className="truncate text-[13px] font-semibold lg:hidden">
            HadirinAja
          </p>
          <Badge variant="outline">Pratinjau DEV</Badge>
        </header>
        <main className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-1 flex-col gap-4 p-4 sm:p-6">
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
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

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {STAGES.map(({ id, label }) => (
              <button
                aria-pressed={urlState.stage === id}
                className={`rounded-[10px] text-left transition-shadow duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none ${urlState.stage === id ? "ring-2 ring-primary" : ""}`}
                key={id}
                onClick={() => chooseStage(id)}
                type="button"
              >
                <Card className="h-full py-0 transition-colors duration-150 ease-out hover:border-border-hover motion-reduce:transition-none">
                  <CardContent className="flex min-h-[102px] flex-col justify-between px-5 py-4">
                    <span className="text-label text-muted-foreground">
                      {id === "history" ? "Selesai minggu ini" : label}
                    </span>
                    <span className="flex items-end justify-between gap-3">
                      <strong className="text-[27px] leading-none font-bold tabular-nums">
                        {id === "history" ? 14 : stageCounts[id]}
                      </strong>
                      <span className="text-caption text-muted-foreground">
                        {id === "decision" ? (
                          waitingOldest
                        ) : id === "finalization" ? (
                          "Catatan belum diperbarui"
                        ) : (
                          <span className="flex items-center gap-2">
                            <span className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                              <span className="block h-full w-[56%] bg-primary" />
                            </span>
                            14/25
                          </span>
                        )}
                      </span>
                    </span>
                  </CardContent>
                </Card>
              </button>
            ))}
          </div>

          <div
            aria-label="Tahap tinjauan"
            className="flex flex-wrap gap-2 border-b border-border"
            role="tablist"
          >
            {STAGES.map(({ id, label }) => (
              <button
                aria-selected={urlState.stage === id}
                className={`min-h-10 border-b-2 px-3 text-label transition-colors duration-150 ease-out motion-reduce:transition-none ${urlState.stage === id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                key={id}
                onClick={() => chooseStage(id)}
                role="tab"
                type="button"
              >
                {label} <span className="tabular-nums">{stageCounts[id]}</span>
              </button>
            ))}
          </div>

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

          <details className="self-start text-caption text-muted-foreground">
            <summary className="min-h-9 cursor-pointer py-2 font-medium hover:text-foreground">
              Simulasi offline
            </summary>
            <div className="flex flex-wrap items-center gap-2 rounded-[8px] border border-border bg-card p-3">
              <label className="text-label" htmlFor="simulation-state">
                Keadaan antrean
              </label>
              <select
                className="h-8 rounded-[8px] border border-border bg-card px-2 text-caption"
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
            </div>
          </details>

          <div className="grid min-w-0 gap-4 lg:grid-cols-12">
            <section
              aria-label="Antrean Perlu ditindak"
              className="min-w-0 lg:col-span-5"
            >
              <Card className="gap-0 py-0 lg:max-h-[calc(100vh-435px)]">
                <CardHeader className="gap-3 border-b border-border px-4 py-4">
                  <div className="flex flex-wrap gap-1">
                    <button
                      aria-pressed={urlState.type === "all"}
                      className={`min-h-8 rounded-[8px] px-1.5 text-[11px] ${urlState.type === "all" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/70"}`}
                      onClick={() => setUrl({ type: "all" })}
                      type="button"
                    >
                      Semua{" "}
                      <span className="tabular-nums">
                        {baseFiltered.length}
                      </span>
                    </button>
                    {TYPE_ORDER.map((type) => (
                      <button
                        aria-pressed={urlState.type === type}
                        className={`min-h-8 rounded-[8px] px-1.5 text-[11px] ${urlState.type === type ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/70"}`}
                        key={type}
                        onClick={() =>
                          setUrl({
                            type: urlState.type === type ? "all" : type,
                          })
                        }
                        type="button"
                      >
                        {TYPE_LABELS[type]}{" "}
                        <span className="tabular-nums">
                          {visibleTypeCount(type)}
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-2">
                    <label className="sr-only" htmlFor="queue-outlet">
                      Outlet
                    </label>
                    <select
                      className="h-8 min-w-0 rounded-[8px] border border-border bg-card px-2 text-caption"
                      id="queue-outlet"
                      onChange={(event) => {
                        setOutletFilter(event.target.value)
                        setUrl({ outlet: event.target.value })
                      }}
                      value={outletFilter}
                    >
                      <option value="all">Semua outlet</option>
                      <option value="Outlet Utara">Outlet Utara</option>
                      <option value="Outlet Selatan">Outlet Selatan</option>
                    </select>
                    <label className="relative block">
                      <span className="sr-only">Cari tinjauan</span>
                      <Search
                        aria-hidden="true"
                        className="absolute top-2 left-2 size-4 text-muted-foreground"
                      />
                      <input
                        className="h-8 w-full rounded-[8px] border border-border bg-card pr-2 pl-8 text-caption focus-visible:outline-2 focus-visible:outline-primary"
                        onChange={(event) => {
                          setQuery(event.target.value)
                          setUrl({ q: event.target.value }, true)
                        }}
                        placeholder="Cari nama atau kasus"
                        value={query}
                      />
                    </label>
                  </div>
                  <div className="flex min-h-7 flex-wrap items-center gap-1.5 text-caption">
                    <span className="text-muted-foreground">Filter aktif:</span>
                    {!activeFilters && (
                      <span className="text-muted-foreground">Tidak ada</span>
                    )}
                    {urlState.type !== "all" && (
                      <button
                        className="rounded-[6px] bg-muted px-2 py-1 hover:bg-muted/70"
                        onClick={() => setUrl({ type: "all" })}
                        type="button"
                      >
                        {TYPE_LABELS[urlState.type]}{" "}
                        <X aria-hidden="true" className="inline size-3" />
                      </button>
                    )}
                    {outletFilter !== "all" && (
                      <button
                        className="rounded-[6px] bg-muted px-2 py-1 hover:bg-muted/70"
                        onClick={() => {
                          setOutletFilter("all")
                          setUrl({ outlet: "all" })
                        }}
                        type="button"
                      >
                        {outletFilter}{" "}
                        <X aria-hidden="true" className="inline size-3" />
                      </button>
                    )}
                    {query && (
                      <button
                        className="rounded-[6px] bg-muted px-2 py-1 hover:bg-muted/70"
                        onClick={() => {
                          setQuery("")
                          setUrl({ q: "" }, true)
                        }}
                        type="button"
                      >
                        “{query}”{" "}
                        <X aria-hidden="true" className="inline size-3" />{" "}
                      </button>
                    )}
                    <button
                      className="ml-auto min-h-8 px-2 text-primary hover:underline"
                      onClick={resetFilters}
                      type="button"
                    >
                      Reset
                    </button>
                  </div>
                </CardHeader>
                {simulation === "memuat" ? (
                  <div
                    aria-label="Antrean sedang dimuat"
                    className="space-y-3 p-4"
                    role="region"
                  >
                    <Skeleton className="h-12" />
                    <Skeleton className="h-12" />
                    <Skeleton className="h-12" />
                  </div>
                ) : simulation === "kosong" ? (
                  <div className="p-8 text-center">
                    <p className="text-label">Semua beres</p>
                    <p className="mt-1 text-caption text-muted-foreground">
                      Terakhir dicari {lastSearch}
                    </p>
                  </div>
                ) : simulation === "gagal" ? (
                  <div className="p-6 text-center">
                    <p className="text-label">Antrean gagal dimuat</p>
                    <Button
                      className="mt-3"
                      onClick={() => setSimulation("berisi")}
                      type="button"
                      variant="outline"
                    >
                      <RefreshCw aria-hidden="true" data-icon="inline-start" />
                      Coba lagi
                    </Button>
                  </div>
                ) : simulation === "tidak-berwenang" ? (
                  <div className="p-6 text-center">
                    <p className="text-label">
                      Tidak berwenang melihat antrean ini
                    </p>
                  </div>
                ) : visibleItems.length === 0 ? (
                  <div className="p-8 text-center">
                    <p className="text-label">
                      {stageCounts[urlState.stage] === 0
                        ? "Semua beres"
                        : "Tidak ada hasil pada filter ini"}
                    </p>
                    <p className="mt-1 text-caption text-muted-foreground">
                      {stageCounts[urlState.stage] === 0
                        ? `Terakhir dicari ${lastSearch}`
                        : "Hapus filter untuk melihat antrean."}
                    </p>
                    {activeFilters && (
                      <Button
                        className="mt-3"
                        onClick={resetFilters}
                        type="button"
                        variant="outline"
                      >
                        Reset filter
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    <div className="grid grid-cols-[minmax(0,1fr)_84px_70px] bg-muted px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                      <span>Kasus</span>
                      <span>Outlet · tgl</span>
                      <span>
                        {urlState.stage === "decision" ? "Usia" : "Status"}
                      </span>
                    </div>
                    {visibleItems.map((item) => (
                      <button
                        aria-current={
                          selected?.id === item.id ? "true" : undefined
                        }
                        aria-label={`${item.employee}, ${item.title}, ${item.age}`}
                        className={`grid w-full grid-cols-[minmax(0,1fr)_84px_70px] items-center gap-2 border-t border-border px-4 py-2.5 text-left transition-[opacity,transform,max-height,min-height,padding] duration-200 ease-out hover:bg-muted/60 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-primary motion-reduce:transition-none ${leavingId === item.id ? "min-h-0 max-h-0 origin-top scale-y-0 overflow-hidden py-0 opacity-0" : "min-h-[62px]"} ${selected?.id === item.id ? "border-l-[3px] border-l-primary bg-muted/50 pl-[13px]" : "bg-card"}`}
                        key={item.id}
                        onClick={() => chooseCase(item.id)}
                        type="button"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-label">
                            {item.employee}
                          </span>
                          <span className="block truncate text-caption text-muted-foreground">
                            {TYPE_LABELS[item.type]}
                            {item.mixedUnscheduled && " + tanpa jadwal"}
                          </span>
                        </span>
                        <span className="truncate text-caption text-muted-foreground">
                          {item.outlet}
                          <br />
                          {item.date}
                        </span>
                        <span className="text-caption text-muted-foreground">
                          {urlState.stage === "decision"
                            ? item.age
                            : item.status === "rejected"
                              ? "Ditolak"
                              : item.finalized
                                ? "Diperbarui"
                                : "Disetujui"}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="border-t border-border px-4 py-3 text-caption text-muted-foreground">
                  {items.filter((item) => item.onlyUnscheduled).length} sesi
                  hanya “tanpa jadwal” tidak perlu ditindak
                </div>
              </Card>
            </section>

            <section
              aria-label="Rincian kasus"
              className="min-w-0 lg:col-span-7"
            >
              {simulation === "memuat" ? (
                <Card aria-label="Rincian sedang dimuat" className="gap-4 p-5">
                  <Skeleton className="h-8 w-1/2" />
                  <Skeleton className="h-32" />
                  <Skeleton className="h-24" />
                </Card>
              ) : selected && simulation === "berisi" ? (
                <Card className="gap-0 py-0 lg:max-h-[calc(100vh-440px)] lg:min-h-[320px]">
                  <CardHeader className="border-b border-border px-5 py-4">
                    <div className="flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-label"
                      >
                        {selected.employee.split(" ").at(-1)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <CardTitle className="text-subtitle">
                          {selected.employee} · {selected.title}
                        </CardTitle>
                        <p className="mt-1 text-caption text-muted-foreground">
                          {selected.outlet} · {selected.date} · {selected.age}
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
                  <CardContent className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
                    <div
                      aria-label="Timeline presensi"
                      className="space-y-2"
                      role="img"
                    >
                      <div className="flex justify-between text-caption text-muted-foreground">
                        <span>Timeline</span>
                        <span>06.00–24.00</span>
                      </div>
                      <div className="relative h-8 rounded-[6px] bg-muted">
                        <span className="absolute top-0 bottom-0 left-[12%] border-l border-dashed border-border-strong" />
                        <span className="absolute top-0 bottom-0 left-[50%] border-l border-dashed border-border-strong" />
                        <span className="absolute top-0 bottom-0 left-[88%] border-l border-dashed border-border-strong" />
                        {recordedStart !== null && (
                          <span
                            aria-hidden="true"
                            className="absolute top-[6px] h-2.5 rounded-sm bg-muted-foreground"
                            style={{
                              left: `${recordedStart}%`,
                              width: `${Math.max(0, (recordedEnd ?? openEnd ?? recordedStart) - recordedStart)}%`,
                            }}
                          />
                        )}
                        {recordedStart !== null &&
                          recordedEnd === null &&
                          openEnd !== null && (
                            <span
                              className="absolute top-[4px] h-3 w-2 border border-dashed border-muted-foreground bg-card"
                              style={{ left: `${openEnd}%` }}
                            />
                          )}
                        {proposedStart !== null && proposedEnd !== null && (
                          <span
                            aria-hidden="true"
                            className="absolute bottom-[5px] h-2.5 rounded-sm bg-primary"
                            style={{
                              left: `${proposedStart}%`,
                              width: `${Math.max(0, proposedEnd - proposedStart)}%`,
                            }}
                          />
                        )}
                      </div>
                      <div className="flex justify-between text-[10px] tabular-nums text-muted-foreground">
                        <span>06.00</span>
                        <span>12.00</span>
                        <span>18.00</span>
                        <span>24.00</span>
                      </div>
                      <div className="flex gap-4 text-caption">
                        <span className="flex items-center gap-1.5">
                          <i
                            aria-hidden="true"
                            className="size-2 rounded-sm bg-muted-foreground"
                          />
                          Tercatat
                        </span>
                        <span className="flex items-center gap-1.5">
                          <i
                            aria-hidden="true"
                            className="size-2 rounded-sm bg-primary"
                          />
                          Usulan
                        </span>
                      </div>
                    </div>
                    <div>
                      <h3 className="mb-2 text-label">Bandingkan</h3>
                      <div className="overflow-hidden rounded-[8px] border border-border">
                        <div className="grid grid-cols-[1fr_1fr_1fr_0.7fr] bg-muted px-3 py-2 text-caption font-medium text-muted-foreground">
                          <span></span>
                          <span>Tercatat</span>
                          <span>Usulan</span>
                          <span>Selisih</span>
                        </div>
                        {(
                          [
                            ["Masuk", selected.recordedIn, selected.proposedIn],
                            [
                              "Keluar",
                              selected.recordedOut,
                              selected.proposedOut,
                            ],
                            [
                              "Durasi",
                              durationLabel(
                                selected.recordedIn,
                                selected.recordedOut
                              ),
                              durationLabel(
                                selected.proposedIn,
                                selected.proposedOut
                              ),
                            ],
                          ] as const
                        ).map(([label, recorded, proposed]) => (
                          <div
                            className="grid grid-cols-[1fr_1fr_1fr_0.7fr] border-t border-border px-3 py-2.5 text-caption"
                            key={label}
                          >
                            <span className="font-medium">{label}</span>
                            <span
                              className={
                                recorded !== proposed
                                  ? "text-muted-foreground"
                                  : ""
                              }
                            >
                              {recorded}
                            </span>
                            <span
                              className={
                                recorded !== proposed
                                  ? "rounded-sm bg-primary/10 px-1 font-semibold text-primary"
                                  : ""
                              }
                            >
                              {proposed}
                            </span>
                            <span className="text-muted-foreground">
                              {recorded === proposed
                                ? "—"
                                : recorded === "—"
                                  ? "baru"
                                  : "berubah"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <p className="text-caption">{selected.reason}</p>
                    <div>
                      <button
                        aria-expanded={evidenceOpen}
                        className="flex min-h-9 w-full items-center justify-between border-y border-border py-2 text-label hover:text-primary"
                        onClick={() => setEvidenceOpen((open) => !open)}
                        type="button"
                      >
                        Bukti (2)
                        <ChevronDown
                          aria-hidden="true"
                          className={`size-4 transition-transform motion-reduce:transition-none ${evidenceOpen ? "rotate-180" : ""}`}
                        />
                      </button>
                      {evidenceOpen && (
                        <div
                          aria-label="Bukti kasus"
                          className="grid grid-cols-2 gap-3 py-3"
                          role="region"
                        >
                          {["Foto presensi · 17.06", "Lokasi · 17.06"].map(
                            (evidence) => (
                              <button
                                className="rounded-[8px] border border-border p-3 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
                                key={evidence}
                                onClick={() => setEvidenceView(evidence)}
                                type="button"
                              >
                                <span
                                  aria-hidden="true"
                                  className="mb-2 grid h-16 place-items-center rounded-[6px] bg-muted text-muted-foreground"
                                >
                                  {evidence.startsWith("Foto") ? (
                                    <Image
                                      aria-hidden="true"
                                      className="size-5"
                                    />
                                  ) : (
                                    <MapPin
                                      aria-hidden="true"
                                      className="size-5"
                                    />
                                  )}
                                </span>
                                <span className="block text-caption font-medium">
                                  {evidence}
                                </span>
                                <span className="text-caption text-muted-foreground">
                                  18 m dari titik outlet
                                </span>
                              </button>
                            )
                          )}
                        </div>
                      )}
                    </div>
                    <details className="border-b border-border pb-2">
                      <summary className="min-h-9 cursor-pointer py-2 text-label">
                        Riwayat karyawan: 1 koreksi / 30 hari
                      </summary>
                      <p className="text-caption text-muted-foreground">
                        Fixture riwayat untuk pratinjau offline.
                      </p>
                    </details>
                  </CardContent>
                  <div className="z-10 border-t border-border bg-card p-3">
                    {urlState.stage === "decision" && (
                      <div className="flex flex-col gap-3">
                        {!selected.permission && (
                          <p className="text-caption text-warning-strong">
                            Keputusan memerlukan pengelola lain.
                          </p>
                        )}
                        {approveReasonOpen && (
                          <label
                            className="flex flex-col gap-1 text-label"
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
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            disabled={!selected.permission}
                            onClick={() => decide("rejected")}
                            type="button"
                            variant="outline"
                          >
                            Tolak
                          </Button>
                          <Button
                            disabled={!selected.permission}
                            onClick={() => decide("approved")}
                            type="button"
                          >
                            <Check
                              aria-hidden="true"
                              data-icon="inline-start"
                            />
                            Setujui
                          </Button>
                          <button
                            aria-expanded={approveReasonOpen}
                            className="min-h-8 px-2 text-caption text-muted-foreground hover:text-foreground"
                            onClick={() =>
                              setApproveReasonOpen((open) => !open)
                            }
                            type="button"
                          >
                            {approveReasonOpen
                              ? "Tutup alasan"
                              : "Tambah alasan"}
                          </button>
                        </div>
                      </div>
                    )}
                    {urlState.stage === "finalization" && (
                      <div className="space-y-3">
                        <p className="text-label">
                          Disetujui, catatan presensi belum diperbarui
                        </p>
                        {selected.decisionNote && (
                          <p className="text-caption text-muted-foreground">
                            Alasan keputusan: {selected.decisionNote}
                          </p>
                        )}
                        <label
                          className="flex flex-col gap-1 text-label"
                          htmlFor="final-reason"
                        >
                          Alasan penetapan{" "}
                          <Textarea
                            id="final-reason"
                            onChange={(event) =>
                              setFinalReason(event.target.value)
                            }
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
          <p className="text-caption text-muted-foreground">
            Pilih kasus · ↑ ↓ atau J / K untuk berpindah
          </p>
        </main>
      </div>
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
      {toast && (
        <div
          aria-live="polite"
          className="fixed right-5 bottom-5 z-50 flex items-center gap-3 rounded-[8px] border border-border bg-card px-4 py-3 shadow-sm"
          role="status"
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
