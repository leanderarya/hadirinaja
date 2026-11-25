import { createFileRoute, notFound } from "@tanstack/react-router"
import {
  AlertTriangle,
  Check,
  Clock3,
  FileSearch,
  Menu,
  RefreshCw,
  X,
} from "lucide-react"
import { useMemo, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

type QueueKind = "request" | "review"
type QueueItem = {
  id: string
  kind: QueueKind
  group: "request" | "priority" | "other"
  title: string
  employee: string
  outlet: string
  date: string
  reason: string
  indicators: string[]
  permission: boolean
  original?: string
  proposed?: string
  status: "pending" | "approved" | "rejected"
  finalized: boolean
  origin: "employee" | "system"
}

const INITIAL_ITEMS: QueueItem[] = [
  {
    id: "req-204",
    kind: "request",
    group: "request",
    title: "Koreksi presensi keluar",
    employee: "Karyawan Contoh 04",
    outlet: "Outlet Contoh Utara",
    date: "24 Nov 2026",
    reason: "Lupa mencatat presensi keluar.",
    indicators: ["missing_checkout"],
    permission: true,
    original: "Masuk 08.12 · Keluar belum tercatat",
    proposed: "Masuk 08.12 · Keluar 17.06",
    status: "pending",
    finalized: false,
    origin: "employee",
  },
  {
    id: "req-205",
    kind: "request",
    group: "request",
    title: "Permintaan izin",
    employee: "Karyawan Contoh 01",
    outlet: "Outlet Contoh Utara",
    date: "24 Nov 2026",
    reason: "Keperluan keluarga.",
    indicators: [],
    permission: true,
    status: "pending",
    finalized: false,
    origin: "employee",
  },
  {
    id: "review-301",
    kind: "review",
    group: "priority",
    title: "Presensi keluar belum tercatat",
    employee: "Karyawan Contoh 02",
    outlet: "Outlet Contoh Selatan",
    date: "23 Nov 2026",
    reason: "Sesi terbuka melewati akhir jadwal.",
    indicators: ["missing_checkout"],
    permission: true,
    original: "Masuk 09.04 · Keluar belum tercatat",
    status: "pending",
    finalized: false,
    origin: "system",
  },
  {
    id: "review-302",
    kind: "review",
    group: "priority",
    title: "Izin berbenturan dengan presensi",
    employee: "Karyawan Contoh 03",
    outlet: "Outlet Contoh Utara",
    date: "22 Nov 2026",
    reason: "Ada catatan presensi pada tanggal izin disetujui.",
    indicators: ["approved_leave_with_recorded_attendance"],
    permission: false,
    status: "pending",
    finalized: false,
    origin: "system",
  },
  {
    id: "review-303",
    kind: "review",
    group: "other",
    title: "Lokasi di luar area",
    employee: "Karyawan Contoh 04",
    outlet: "Outlet Contoh Selatan",
    date: "21 Nov 2026",
    reason: "Lokasi peristiwa berada di luar area kebijakan.",
    indicators: ["location_outside_range"],
    permission: true,
    status: "pending",
    finalized: false,
    origin: "system",
  },
  {
    id: "review-304",
    kind: "review",
    group: "priority",
    title: "Presensi keluar dan kerja tanpa jadwal",
    employee: "Karyawan Contoh 02",
    outlet: "Outlet Contoh Utara",
    date: "20 Nov 2026",
    reason: "Indikator gabungan perlu diperiksa bersama.",
    indicators: ["missing_checkout", "unscheduled_work"],
    permission: true,
    status: "pending",
    finalized: false,
    origin: "system",
  },
  {
    id: "noise-only",
    kind: "review",
    group: "other",
    title: "Kerja di luar jadwal",
    employee: "Karyawan Contoh 01",
    outlet: "Outlet Contoh Selatan",
    date: "20 Nov 2026",
    reason: "Indikator tunggal non-actionable.",
    indicators: ["unscheduled_work"],
    permission: true,
    status: "pending",
    finalized: false,
    origin: "system",
  },
]

const GROUPS = [
  { id: "request", title: "Permintaan karyawan", hint: "Diajukan karyawan" },
  {
    id: "priority",
    title: "Presensi keluar dan konflik izin",
    hint: "Perlu konteks jadwal dan catatan",
  },
  { id: "other", title: "Indikator lain", hint: "Perlu penilaian pengelola" },
] as const

const indicatorNames: Record<string, string> = {
  missing_checkout: "Presensi keluar belum tercatat",
  unscheduled_work: "Kerja di luar jadwal",
  approved_leave_with_recorded_attendance: "Izin berbenturan dengan presensi",
  location_outside_range: "Lokasi di luar area",
  outlet_closed: "Outlet tutup",
  rest_day_work: "Kerja pada hari istirahat",
  potential_absence: "Potensi tidak hadir",
}

export function actionableQueue(items: QueueItem[]) {
  return items
    .filter(
      (item) =>
        !(
          item.kind === "review" &&
          item.indicators.length === 1 &&
          item.indicators[0] === "unscheduled_work"
        )
    )
    .sort(
      (a, b) =>
        GROUPS.findIndex(({ id }) => id === a.group) -
        GROUPS.findIndex(({ id }) => id === b.group)
    )
}

function OfflinePerluDitindakPreview() {
  const [items, setItems] = useState(INITIAL_ITEMS)
  const [selectedId, setSelectedId] = useState("req-204")
  const [query, setQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("pending")
  const [reason, setReason] = useState("")
  const [simulateRefreshFailure, setSimulateRefreshFailure] = useState(false)
  const [simulateDiscoveryFailure, setSimulateDiscoveryFailure] =
    useState(false)
  const [refreshMessage, setRefreshMessage] = useState("")
  const [discoveryMessage, setDiscoveryMessage] = useState("")
  const [decisionMessage, setDecisionMessage] = useState("")
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const visibleItems = useMemo(
    () =>
      actionableQueue(items).filter((item) => {
        const matchesStatus =
          statusFilter === "all" || item.status === statusFilter
        const matchesSearch = `${item.employee} ${item.title} ${item.outlet}`
          .toLocaleLowerCase("id-ID")
          .includes(query.toLocaleLowerCase("id-ID"))
        return matchesStatus && matchesSearch
      }),
    [items, query, statusFilter]
  )
  const selected =
    items.find((item) => item.id === selectedId) ?? visibleItems[0]

  function refreshList() {
    setRefreshMessage(
      simulateRefreshFailure
        ? "Daftar belum berhasil dimuat ulang. Antrean yang sudah tampil tetap dipertahankan."
        : "Daftar contoh diperbarui. Tidak ada tinjauan baru yang dicari."
    )
  }

  function discover() {
    if (simulateDiscoveryFailure) {
      setDiscoveryMessage(
        "Pencarian tinjauan gagal. Antrean yang sudah ada tetap tersedia."
      )
      return
    }
    const discoveredId = "review-discovered-potential-absence"
    if (items.some((item) => item.id === discoveredId)) {
      setDiscoveryMessage("Tidak ada tinjauan baru pada simulasi ini.")
      return
    }
    const discovered: QueueItem = {
      id: discoveredId,
      kind: "review",
      group: "other",
      title: "Potensi tidak hadir",
      employee: "Karyawan Contoh 05",
      outlet: "Outlet Contoh Utara",
      date: "19 Nov 2026",
      reason: "Tidak ada catatan presensi pada hari kerja terjadwal.",
      indicators: ["potential_absence"],
      permission: true,
      status: "pending",
      finalized: false,
      origin: "system",
    }
    setItems((current) => [...current, discovered])
    setSelectedId(discoveredId)
    setDiscoveryMessage("Satu tinjauan contoh ditambahkan ke antrean.")
  }

  function decide(decision: "approved" | "rejected") {
    if (!selected?.permission || !reason.trim()) return
    setItems((current) =>
      current.map((item) =>
        item.id === selected.id ? { ...item, status: decision } : item
      )
    )
    setDecisionMessage(
      decision === "approved"
        ? "Keputusan disetujui tersimpan dalam simulasi. Hasil kehadiran belum ditetapkan."
        : "Keputusan ditolak tersimpan dalam simulasi."
    )
    setReason("")
  }

  function finalize() {
    if (selected?.status !== "approved") return
    setItems((current) =>
      current.map((item) =>
        item.id === selected.id ? { ...item, finalized: true } : item
      )
    )
    setDecisionMessage("Hasil kehadiran ditetapkan dalam simulasi.")
  }

  return (
    <div className="flex min-h-screen overflow-x-hidden bg-[#F4F5F8] text-[#111827]">
      {sidebarOpen ? (
        <button
          aria-label="Tutup navigasi"
          className="fixed inset-0 z-30 bg-gray-900/30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          type="button"
        />
      ) : null}
      <aside
        aria-label="Navigasi utama"
        className={`fixed inset-y-0 left-0 z-40 flex w-[240px] shrink-0 flex-col border-r border-[#E6E8EE] bg-white p-4 transition-transform duration-200 ease-out motion-reduce:transition-none lg:sticky lg:top-0 lg:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}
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
            className="grid size-11 place-items-center rounded-[7px] border border-[#E6E8EE] text-[#6B7280] hover:bg-[#F9FAFB] focus-visible:outline-2 focus-visible:outline-[#5347CE] lg:hidden"
            onClick={() => setSidebarOpen(false)}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
        <p className="mb-2 px-2.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6B7280]">
          Presensi
        </p>
        <nav aria-label="Presensi" className="flex flex-col gap-1">
          <a
            className="flex min-h-11 items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-[13px] font-medium text-[#6B7280] hover:bg-[#F9FAFB]"
            href="/dev-backoffice-hari-ini"
          >
            <Clock3 aria-hidden="true" className="size-4" />
            Hari ini
          </a>
          <a
            aria-current="page"
            className="flex min-h-11 items-center gap-2.5 rounded-[8px] bg-[#F4F5F8] px-2.5 py-2 text-[13px] font-medium text-[#111827]"
            href="/dev-backoffice-perlu-ditindak"
          >
            <AlertTriangle
              aria-hidden="true"
              className="size-4 text-[#5347CE]"
            />
            Perlu ditindak
          </a>
        </nav>
        <p className="mt-auto border-t border-[#E6E8EE] pt-4 text-[11px] text-[#6B7280]">
          Organisasi Contoh
        </p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#E6E8EE] bg-white px-4 sm:px-6">
          <button
            aria-expanded={sidebarOpen}
            aria-label="Buka navigasi"
            className="grid size-11 place-items-center rounded-[8px] border border-[#E6E8EE] text-[#6B7280] hover:bg-[#F4F5F8] focus-visible:outline-2 focus-visible:outline-[#5347CE] lg:hidden"
            onClick={() => setSidebarOpen(true)}
            type="button"
          >
            <Menu aria-hidden="true" className="size-4" />
          </button>
          <p className="hidden flex-1 text-[13px] font-medium text-[#6B7280] lg:block">
            Organisasi Contoh
          </p>
          <p className="truncate text-[13px] font-semibold lg:hidden">
            HadirinAja
          </p>
          <Badge variant="outline">Pratinjau DEV</Badge>
        </header>

        <main className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-1 flex-col gap-5 p-4 sm:p-6">
          <div className="flex flex-col justify-between gap-3 xl:flex-row xl:items-end">
            <div>
              <p className="text-[12px] font-medium text-[#6B7280]">
                Presensi / Tindak lanjut
              </p>
              <h1 className="mt-1 text-[22px] font-semibold tracking-[-0.02em] sm:text-[24px]">
                Perlu ditindak
              </h1>
              <p className="mt-1 max-w-2xl text-[13px] leading-5 text-[#6B7280]">
                Tinjau permintaan dan indikator yang membutuhkan keputusan
                pengelola. Data contoh ini tidak berasal dari organisasi aktif.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={refreshList} type="button" variant="outline">
                <RefreshCw aria-hidden="true" data-icon="inline-start" />
                Perbarui daftar
              </Button>
              <Button onClick={discover} type="button">
                <FileSearch aria-hidden="true" data-icon="inline-start" />
                Cari tinjauan baru
              </Button>
            </div>
          </div>

          <section
            aria-label="Pengaturan simulasi offline"
            className="flex flex-col gap-2 rounded-[10px] border border-[#E6E8EE] bg-white px-3 py-3 text-[12px] sm:flex-row sm:items-center sm:justify-between sm:px-4"
          >
            <p className="font-medium">
              Semua tindakan hanya mengubah fixture lokal.
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <label className="flex min-h-11 cursor-pointer items-center gap-2">
                <input
                  checked={simulateRefreshFailure}
                  onChange={(event) =>
                    setSimulateRefreshFailure(event.target.checked)
                  }
                  type="checkbox"
                />
                Simulasikan refresh gagal
              </label>
              <label className="flex min-h-11 cursor-pointer items-center gap-2">
                <input
                  checked={simulateDiscoveryFailure}
                  onChange={(event) =>
                    setSimulateDiscoveryFailure(event.target.checked)
                  }
                  type="checkbox"
                />
                Simulasikan pencarian gagal
              </label>
            </div>
          </section>

          {refreshMessage ? (
            <p className="text-[13px] text-[#6B7280]" role="status">
              {refreshMessage}
            </p>
          ) : null}
          {discoveryMessage ? (
            <p className="text-[13px] text-[#6B7280]" role="status">
              {discoveryMessage}
            </p>
          ) : null}

          <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(420px,1.1fr)]">
            <section
              aria-label="Antrean Perlu ditindak"
              className="flex min-w-0 flex-col gap-4"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-[18px] font-semibold">Antrean</h2>
                  <p className="mt-1 text-[12px] text-[#6B7280]">
                    {visibleItems.length} item pada filter ini
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:flex">
                  <label className="sr-only" htmlFor="queue-search">
                    Cari karyawan atau kasus
                  </label>
                  <input
                    className="col-span-2 h-11 min-w-0 rounded-[8px] border border-[#E6E8EE] bg-white px-3 text-[13px] focus-visible:outline-2 focus-visible:outline-[#5347CE] sm:col-span-1"
                    id="queue-search"
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Cari karyawan atau kasus"
                    value={query}
                  />
                  <label className="sr-only" htmlFor="queue-status">
                    Status antrean
                  </label>
                  <select
                    className="h-11 min-w-0 rounded-[8px] border border-[#E6E8EE] bg-white px-2 text-[12px] focus-visible:outline-2 focus-visible:outline-[#5347CE]"
                    id="queue-status"
                    onChange={(event) => setStatusFilter(event.target.value)}
                    value={statusFilter}
                  >
                    <option value="pending">Menunggu</option>
                    <option value="all">Semua status</option>
                    <option value="approved">Disetujui</option>
                    <option value="rejected">Ditolak</option>
                  </select>
                </div>
              </div>

              {visibleItems.length === 0 ? (
                <div className="rounded-[12px] border border-dashed border-[#D1D5DB] bg-white p-6 text-center">
                  <p className="font-medium">Tidak ada item pada filter ini.</p>
                  <p className="mt-1 text-[13px] text-[#6B7280]">
                    Ubah pencarian atau status untuk melihat item lain.
                  </p>
                </div>
              ) : null}
              {GROUPS.map((group) => {
                const groupItems = visibleItems.filter(
                  (item) => item.group === group.id
                )
                if (!groupItems.length) return null
                return (
                  <section
                    aria-label={group.title}
                    className="flex flex-col gap-2"
                    key={group.id}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="text-[13px] font-semibold">
                        {group.title}
                      </h3>
                      <span className="text-[11px] text-[#6B7280]">
                        {group.hint}
                      </span>
                    </div>
                    <div className="overflow-hidden rounded-[12px] border border-[#E6E8EE] bg-white">
                      {groupItems.map((item, index) => (
                        <button
                          aria-pressed={selected?.id === item.id}
                          className={`flex min-h-[78px] w-full flex-col gap-2 px-3 py-3 text-left transition-colors hover:bg-[#F9FAFB] focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-[#5347CE] sm:flex-row sm:items-start sm:justify-between sm:px-4 ${index ? "border-t border-[#E6E8EE]" : ""} ${selected?.id === item.id ? "bg-[#F9FAFB]" : "bg-white"}`}
                          key={item.id}
                          onClick={() => {
                            setSelectedId(item.id)
                            setDecisionMessage("")
                            setReason("")
                          }}
                          type="button"
                        >
                          <span className="min-w-0">
                            <span className="block text-[13px] font-semibold">
                              {item.title}
                            </span>
                            <span className="mt-1 block text-[12px] text-[#6B7280]">
                              {item.employee} · {item.outlet} · {item.date}
                            </span>
                          </span>
                          <Badge
                            variant={
                              item.status === "pending"
                                ? "warning"
                                : item.status === "approved"
                                  ? "success"
                                  : "destructive"
                            }
                          >
                            {item.status === "pending"
                              ? "Menunggu"
                              : item.status === "approved"
                                ? "Disetujui"
                                : "Ditolak"}
                          </Badge>
                        </button>
                      ))}
                    </div>
                  </section>
                )
              })}
            </section>

            <section aria-label="Rincian kasus" className="min-w-0">
              {selected ? (
                <Card className="gap-0">
                  <CardHeader className="border-b border-[#E6E8EE] px-4 py-4 sm:px-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <CardTitle>{selected.title}</CardTitle>
                        <CardDescription className="mt-1">
                          {selected.employee} · {selected.outlet} ·{" "}
                          {selected.date}
                        </CardDescription>
                        <Badge className="mt-2" variant="outline">
                          {selected.origin === "employee"
                            ? "Permintaan karyawan"
                            : "Flag sistem"}
                        </Badge>
                      </div>
                      <Badge
                        variant={selected.permission ? "success" : "warning"}
                      >
                        {selected.permission
                          ? "Dapat memutus"
                          : "Perlu pengelola lain"}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-4 px-4 py-4 sm:px-5">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                        Alasan
                      </p>
                      <p className="mt-1 text-[13px] leading-5">
                        {selected.reason}
                      </p>
                    </div>
                    {selected.indicators.length ? (
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                          Indikator
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {selected.indicators.map((indicator) => (
                            <Badge key={indicator} variant="outline">
                              {indicatorNames[indicator] ?? indicator}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    {selected.original ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="rounded-[8px] border border-[#E6E8EE] bg-[#F9FAFB] p-3">
                          <p className="text-[11px] font-semibold text-[#6B7280]">
                            Catatan asli
                          </p>
                          <p className="mt-1 text-[13px]">
                            {selected.original}
                          </p>
                        </div>
                        <div className="rounded-[8px] border border-[#E6E8EE] bg-[#F9FAFB] p-3">
                          <p className="text-[11px] font-semibold text-[#6B7280]">
                            Nilai yang diajukan
                          </p>
                          <p className="mt-1 text-[13px]">
                            {selected.proposed ?? "Belum ada nilai usulan"}
                          </p>
                        </div>
                      </div>
                    ) : null}
                    <div className="rounded-[8px] bg-[#EEF2FF] p-3 text-[12px] leading-5 text-[#4338CA]">
                      Bukti presensi sensitif tidak dimuat pada preview offline.
                      Izin ditentukan per kasus, bukan dari peran saja.
                    </div>
                    <div className="rounded-[8px] border border-[#E6E8EE] p-3">
                      <p className="text-[12px] font-semibold">
                        Status hasil kehadiran
                      </p>
                      <p className="mt-1 text-[12px] text-[#6B7280]">
                        {selected.finalized
                          ? "Hasil ditetapkan dalam simulasi."
                          : selected.status === "approved"
                            ? "Keputusan tersimpan, hasil masih menunggu penetapan."
                            : "Belum ditetapkan."}
                      </p>
                    </div>
                    {selected.status === "pending" ? (
                      <div className="flex flex-col gap-3 border-t border-[#E6E8EE] pt-4">
                        <label
                          className="flex flex-col gap-1 text-[12px] font-medium"
                          htmlFor="decision-reason"
                        >
                          Alasan keputusan
                          <textarea
                            className="min-h-20 resize-y rounded-[8px] border border-[#E6E8EE] bg-white px-3 py-2 text-[13px] focus-visible:outline-2 focus-visible:outline-[#5347CE]"
                            id="decision-reason"
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="Tuliskan pertimbangan"
                            value={reason}
                          />
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            disabled={!selected.permission || !reason.trim()}
                            onClick={() => decide("rejected")}
                            type="button"
                            variant="outline"
                          >
                            <X aria-hidden="true" data-icon="inline-start" />
                            Tolak
                          </Button>
                          <Button
                            disabled={!selected.permission || !reason.trim()}
                            onClick={() => decide("approved")}
                            type="button"
                          >
                            <Check
                              aria-hidden="true"
                              data-icon="inline-start"
                            />
                            {selected.kind === "review"
                              ? "Terima tinjauan"
                              : "Setujui permintaan"}
                          </Button>
                        </div>
                      </div>
                    ) : selected.status === "approved" &&
                      !selected.finalized ? (
                      <Button
                        onClick={finalize}
                        type="button"
                        variant="outline"
                      >
                        Tetapkan hasil
                      </Button>
                    ) : null}
                    {decisionMessage ? (
                      <p
                        aria-live="polite"
                        className="text-[13px] text-[#0F766E]"
                        role="status"
                      >
                        {decisionMessage}
                      </p>
                    ) : null}
                  </CardContent>
                </Card>
              ) : (
                <div className="rounded-[12px] border border-dashed border-[#D1D5DB] bg-white p-6 text-center">
                  <p className="font-medium">
                    Pilih item untuk meninjau rinciannya.
                  </p>
                </div>
              )}
            </section>
          </div>
        </main>
      </div>
    </div>
  )
}

// Design rationale: ENERGY 2 / RHYTHM 2 / MOTION 1 follows the Owner-approved Nexus and Hari ini preview. Queue groups reflect action priority, a split detail pane supports desktop scanning, and status color is paired with text.
export const Route = createFileRoute("/dev-backoffice-perlu-ditindak")({
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({
    meta: [{ title: "Pratinjau Perlu ditindak | HadirinAja" }],
  }),
  component: OfflinePerluDitindakPreview,
})
