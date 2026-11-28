import { createFileRoute, Link, redirect } from "@tanstack/react-router"
import {
  CircleAlert,
  FileText,
  History,
  Inbox,
  Settings2,
  Users,
} from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { Cell, Pie, PieChart, Tooltip } from "recharts"
import { toast } from "sonner"
import { EmptyState } from "@/components/backoffice/empty-state"
import { FilterBar } from "@/components/backoffice/filter-bar"
import { PageHeader } from "@/components/backoffice/page-header"
import { PanelCard, StatCard } from "@/components/backoffice-blocks"
import {
  ManagementSidebar,
  ManagementTopbar,
} from "@/components/management-sidebar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { SidebarProvider } from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { ApiError, type AuthSession, apiRequest } from "@/lib/api"

export const Route = createFileRoute("/reports/")({
  // Retired: the Ringkasan dashboard is gone and Hari ini is the landing page.
  // The component stays in the tree for the offline DEV preview only.
  beforeLoad: () => {
    throw redirect({ to: "/hari-ini", replace: true })
  },
  component: ReportsPage,
})

type ReportingOptions = {
  business_units: Array<{ id: number; name: string }>
  outlets: Array<{
    id: number
    name: string
    business_unit_id: number
    business_unit_name: string
  }>
  maximum_days: number
}
type ReportFilters = {
  from: string
  to: string
  business_unit_id?: string
  outlet_ids?: string[]
}
type DashboardData = {
  metrics: Record<string, number>
  outcomes: Record<string, number>
  approval_requests: {
    total_requests: number
    by_type_and_status: Array<{
      type: string
      status: string
      requests: number
    }>
  }
  provenance: {
    active_tenant: { name: string }
    generated_at: string
    reporting_semantics: string
    values: string
  }
}

function localDate(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-")
}

function queryFor(filters: ReportFilters) {
  const params = new URLSearchParams({ from: filters.from, to: filters.to })
  if (filters.business_unit_id)
    params.set("business_unit_id", filters.business_unit_id)
  for (const outletId of filters.outlet_ids ?? [])
    params.append("outlet_ids[]", outletId)
  return params.toString()
}

function formatCount(value: number | undefined) {
  return new Intl.NumberFormat("id-ID").format(value ?? 0)
}

function formatDuration(seconds: number | undefined) {
  if (seconds === undefined) return "—"
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return `${hours} jam ${String(minutes).padStart(2, "0")} menit`
}

function outcomeLabel(value: string) {
  const labels: Record<string, string> = {
    confirmed_absence_pending_finalization:
      "Ketidakhadiran terkonfirmasi · menunggu penetapan hasil",
    exceptional_attendance: "Kehadiran khusus",
    no_recorded_outcome: "Belum ada hasil kehadiran",
    potential_absence: "Potensi tidak hadir",
    present: "Hadir",
    leave: "Cuti",
    sick: "Sakit",
    permission: "Izin",
  }

  return labels[value] ?? value.replaceAll("_", " ")
}

function approvalTypeLabel(value: string) {
  const labels: Record<string, string> = {
    attendance_correction: "Koreksi presensi",
    attendance_review: "Tinjauan presensi",
    leave: "Cuti atau izin",
    overtime: "Lembur",
  }

  return labels[value] ?? value.replaceAll("_", " ")
}

function approvalStatusLabel(value: string, type: string) {
  const labels: Record<string, string> = {
    approved: "Disetujui",
    cancelled: "Dibatalkan",
    rejected: "Ditolak",
  }

  if (value === "pending") {
    return type === "attendance_review"
      ? "Menunggu tinjauan"
      : "Menunggu persetujuan"
  }

  return labels[value] ?? value
}

function ReportsPage() {
  const [navigationSession, setNavigationSession] =
    useState<AuthSession | null>(null)
  const [options, setOptions] = useState<ReportingOptions | null>(null)
  const [data, setData] = useState<DashboardData | null>(null)
  const [from, setFrom] = useState(localDate(new Date()))
  const [to, setTo] = useState(localDate(new Date()))
  const [dateFrom, setDateFrom] = useState(localDate(new Date()))
  const [dateTo, setDateTo] = useState(localDate(new Date()))
  const [businessUnitId, setBusinessUnitId] = useState("")
  const [outletId, setOutletId] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const initialLoad = useRef(false)
  const requestSequence = useRef(0)

  const refresh = useCallback(
    async (next?: {
      from: string
      to: string
      businessUnitId: string
      outletId: string
    }) => {
      const requestId = ++requestSequence.current
      const selected = next ?? { from, to, businessUnitId, outletId }
      setLoading(true)
      setError("")
      try {
        const session = await apiRequest<AuthSession>("/auth/me")
        if (!session.active_membership) {
          window.location.assign("/select-tenant")
          return
        }
        if (
          !session.active_membership.roles.some(
            (role) => role === "owner" || role === "supervisor"
          )
        ) {
          window.location.assign("/attendance")
          return
        }
        setNavigationSession(session)
        const reportOptions =
          options ??
          (await apiRequest<ReportingOptions>("/management/reports/filters"))
        setOptions(reportOptions)
        const query = queryFor({
          from: selected.from,
          to: selected.to,
          business_unit_id: selected.businessUnitId,
          outlet_ids: selected.outletId ? [selected.outletId] : [],
        })
        const dashboard = await apiRequest<DashboardData>(
          `/management/reports/dashboard?${query}`
        )
        if (requestId === requestSequence.current) setData(dashboard)
      } catch (caught) {
        if (requestId !== requestSequence.current) return
        if (
          caught instanceof ApiError &&
          (caught.status === 401 || caught.status === 419)
        ) {
          window.location.assign("/login?expired=1")
          return
        }
        setError(
          caught instanceof ApiError
            ? caught.message
            : "Ringkasan laporan belum dapat dimuat."
        )
        toast.error("Ringkasan belum dapat dimuat", {
          action: { label: "Coba lagi", onClick: () => void refresh() },
        })
        setData(null)
      } finally {
        if (requestId === requestSequence.current) setLoading(false)
      }
    },
    [businessUnitId, from, options, outletId, to]
  )

  useEffect(() => {
    if (!initialLoad.current) {
      initialLoad.current = true
      void refresh()
    }
    const expireSession = () => window.location.assign("/login?expired=1")
    window.addEventListener("hadirinaja:session-expired", expireSession)
    return () =>
      window.removeEventListener("hadirinaja:session-expired", expireSession)
  }, [refresh])

  const visibleOutlets =
    options?.outlets.filter(
      (outlet) =>
        !businessUnitId || String(outlet.business_unit_id) === businessUnitId
    ) ?? []
  const metrics = data?.metrics ?? {}
  const scheduledWorkdays = metrics.scheduled_employee_workdays ?? 0
  const recordedWorkdays = metrics.recorded_attendance_employee_workdays ?? 0
  const attendanceRate = scheduledWorkdays
    ? Math.min(100, Math.round((recordedWorkdays / scheduledWorkdays) * 100))
    : null
  const pendingReviewCount = metrics.pending_review_requests ?? 0
  const maximumDays = options?.maximum_days ?? 31
  const selectedDays =
    dateFrom && dateTo
      ? Math.floor(
          (Date.parse(`${dateTo}T00:00:00Z`) -
            Date.parse(`${dateFrom}T00:00:00Z`)) /
            86_400_000
        ) + 1
      : 0
  const invalidDateRange =
    !from ||
    !to ||
    Number.isNaN(selectedDays) ||
    selectedDays < 1 ||
    selectedDays > maximumDays
  const cards = [
    ["Karyawan unik", metrics.unique_employees],
    ["Hari kerja terjadwal", metrics.scheduled_employee_workdays],
    [
      "Hari kerja belum tercatat",
      Math.max(scheduledWorkdays - recordedWorkdays, 0),
    ],
    ["Karyawan dengan kehadiran", metrics.recorded_attendance_unique_employees],
    ["Hari kerja karyawan", metrics.employee_workdays],
    ["Sesi presensi", metrics.attendance_sessions],
    ["Kasus tinjauan tertunda", metrics.pending_review_requests],
    [
      "Hari kerja dengan tinjauan",
      metrics.employee_workdays_with_unresolved_review,
    ],
    ["Potensi ketidakhadiran", metrics.potential_absence_employee_workdays],
    [
      "Durasi efektif diketahui",
      formatDuration(metrics.known_effective_duration_seconds),
    ],
  ] as const
  const outcomeData = Object.entries(data?.outcomes ?? {}).map(
    ([status, value], index) => ({
      status,
      label: outcomeLabel(status),
      value,
      fill: index < 5 ? `var(--chart-${index + 1})` : "var(--chart-neutral)",
    })
  )
  const outcomeChartConfig = Object.fromEntries(
    outcomeData.map((item) => [
      item.status,
      { label: item.label, color: item.fill },
    ])
  )
  const periodLabel = (value: string) =>
    value
      ? new Intl.DateTimeFormat("id-ID", {
          day: "numeric",
          month: "short",
          timeZone: "UTC",
        }).format(new Date(`${value}T00:00:00Z`))
      : "Pilih tanggal"

  function updateBusinessUnit(value: string) {
    const nextOutlet = visibleOutlets.some(
      (outlet) =>
        String(outlet.id) === outletId &&
        (!value || String(outlet.business_unit_id) === value)
    )
      ? outletId
      : ""
    setBusinessUnitId(value)
    setOutletId(nextOutlet)
    void refresh({ from, to, businessUnitId: value, outletId: nextOutlet })
  }

  const navigationContext = navigationSession?.active_membership
    ? {
        tenantName: navigationSession.active_membership.tenant.name,
        roles: navigationSession.active_membership.roles,
        userName: navigationSession.user.name,
        kioskEnabled: navigationSession.features.kiosk_enabled,
      }
    : null

  return (
    <SidebarProvider className="pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-0">
      <ManagementSidebar activePage="reports" context={navigationContext} />
      <main className="min-w-0 flex-1 bg-canvas">
        <ManagementTopbar context={navigationContext} />
        <div className="flex min-w-0 flex-col gap-5 p-4 md:p-6">
          <PageHeader
            title="Ringkasan"
            description="Pantau kehadiran dan tindak lanjut di organisasi aktif."
          />
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="rounded-md border border-border bg-surface px-3 py-2 text-label tabular-nums">
              {periodLabel(from)}–{periodLabel(to)}
            </span>
            <span className="text-caption text-muted-foreground">
              {businessUnitId
                ? (options?.business_units.find(
                    (unit) => String(unit.id) === businessUnitId
                  )?.name ?? "Unit bisnis")
                : "Semua unit bisnis"}
            </span>
            <span className="text-caption text-muted-foreground">
              {outletId
                ? (visibleOutlets.find(
                    (outlet) => String(outlet.id) === outletId
                  )?.name ?? "Outlet")
                : "Semua outlet"}
            </span>
          </div>
          <FilterBar className="items-end overflow-visible">
            <div className="flex min-w-0 flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-label" htmlFor="report-from">
                  Dari tanggal kerja
                </label>
                <Input
                  className="min-h-11 w-full sm:w-40"
                  disabled={loading}
                  id="report-from"
                  onChange={(event) => setDateFrom(event.target.value)}
                  type="date"
                  value={dateFrom}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-label" htmlFor="report-to">
                  Sampai tanggal kerja
                </label>
                <Input
                  className="min-h-11 w-full sm:w-40"
                  disabled={loading}
                  id="report-to"
                  onChange={(event) => setDateTo(event.target.value)}
                  type="date"
                  value={dateTo}
                />
              </div>
              <label className="flex min-w-40 flex-col gap-1 text-label">
                Unit bisnis
                <NativeSelect
                  className="w-full"
                  disabled={loading}
                  value={businessUnitId}
                  onChange={(event) => updateBusinessUnit(event.target.value)}
                >
                  <NativeSelectOption value="">
                    Semua unit bisnis
                  </NativeSelectOption>
                  {options?.business_units.map((unit) => (
                    <NativeSelectOption key={unit.id} value={String(unit.id)}>
                      {unit.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
              <label className="flex min-w-40 flex-col gap-1 text-label">
                Outlet
                <NativeSelect
                  className="w-full"
                  disabled={loading}
                  value={outletId}
                  onChange={(event) => {
                    const value = event.target.value
                    setOutletId(value)
                    void refresh({ from, to, businessUnitId, outletId: value })
                  }}
                >
                  <NativeSelectOption value="">Semua Outlet</NativeSelectOption>
                  {visibleOutlets.map((outlet) => (
                    <NativeSelectOption
                      key={outlet.id}
                      value={String(outlet.id)}
                    >
                      {outlet.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
              <Button
                className="min-h-11"
                disabled={loading || invalidDateRange}
                onClick={() => {
                  setFrom(dateFrom)
                  setTo(dateTo)
                  void refresh({
                    from: dateFrom,
                    to: dateTo,
                    businessUnitId,
                    outletId,
                  })
                }}
                type="button"
              >
                Terapkan filter
              </Button>
            </div>
            <p className="basis-full text-caption text-muted-foreground">
              Maksimal {maximumDays} hari. Tanggal kerja mengikuti waktu lokal
              Outlet.
              {invalidDateRange ? " Pilih rentang tanggal yang valid." : ""}
            </p>
          </FilterBar>
          {error ? (
            <EmptyState
              action={
                <Button
                  className="min-h-11"
                  variant="outline"
                  onClick={() => void refresh()}
                >
                  Coba lagi
                </Button>
              }
              description={error}
              icon={CircleAlert}
              title="Ringkasan belum dapat dimuat"
              tone="error"
            />
          ) : null}
          <section
            aria-label={
              loading ? "Memuat ringkasan kehadiran" : "Ringkasan kehadiran"
            }
            aria-busy={loading}
            className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-12"
            role={loading ? "status" : undefined}
          >
            {[
              {
                label: "Tingkat kehadiran",
                value: attendanceRate === null ? "—" : `${attendanceRate}%`,
                hint: !data
                  ? "Menunggu data sumber"
                  : scheduledWorkdays
                    ? `${formatCount(recordedWorkdays)} dari ${formatCount(scheduledWorkdays)} hari kerja tercatat`
                    : "Belum ada hari kerja terjadwal",
              },
              {
                label: "Hari kerja tercatat",
                value: data
                  ? `${formatCount(recordedWorkdays)} / ${formatCount(scheduledWorkdays)}`
                  : "—",
                hint: "Tanggal kerja lokal Outlet",
              },
              {
                label: "Tinjauan tertunda",
                value: data ? formatCount(pendingReviewCount) : "—",
                hint: "Perlu ditinjau di Persetujuan",
              },
              {
                label: "Potensi tidak hadir",
                value: data
                  ? formatCount(metrics.potential_absence_employee_workdays)
                  : "—",
                hint: "Belum ditetapkan",
              },
            ].map((item) =>
              loading ? (
                <Skeleton className="h-32 xl:col-span-3" key={item.label} />
              ) : (
                <StatCard
                  className="xl:col-span-3"
                  key={item.label}
                  label={item.label}
                  value={item.value}
                  hint={item.hint}
                />
              )
            )}
          </section>
          <section
            aria-label="Status kehadiran dan persetujuan"
            aria-busy={loading}
            className="grid min-w-0 items-start gap-4 lg:grid-cols-12"
          >
            <PanelCard
              className="lg:col-span-7"
              title="Status kehadiran"
              description="Sebaran hasil per karyawan dan tanggal kerja."
            >
              {loading ? (
                <Skeleton className="h-56" />
              ) : outcomeData.length === 0 ? (
                <EmptyState
                  className="w-full"
                  description="Pilih periode atau Outlet lain untuk melihat status kehadiran."
                  icon={Inbox}
                  title="Belum ada catatan pada periode ini"
                />
              ) : (
                <ChartContainer
                  className="mx-auto h-64 w-full max-w-xl"
                  config={outcomeChartConfig}
                >
                  <PieChart>
                    <Pie
                      data={outcomeData}
                      dataKey="value"
                      nameKey="status"
                      innerRadius="55%"
                      outerRadius="82%"
                      paddingAngle={2}
                      stroke="var(--chart-track)"
                      strokeWidth={2}
                    >
                      {outcomeData.map((item) => (
                        <Cell fill={item.fill} key={item.status} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={<ChartTooltipContent nameKey="status" />}
                    />
                    <ChartLegend
                      content={<ChartLegendContent nameKey="status" />}
                    />
                  </PieChart>
                </ChartContainer>
              )}
            </PanelCard>
            <PanelCard
              className="lg:col-span-5"
              title="Persetujuan dan tinjauan"
              description={`${formatCount(data?.approval_requests.total_requests)} permintaan dalam periode.`}
              contentClassName="flex flex-col gap-3"
            >
              {loading ? (
                <div
                  className="flex flex-col gap-3"
                  role="status"
                  aria-label="Memuat antrian persetujuan"
                >
                  <Skeleton className="h-10" />
                  <Skeleton className="h-10" />
                  <Skeleton className="h-10" />
                </div>
              ) : data?.approval_requests.by_type_and_status.length ? (
                data.approval_requests.by_type_and_status.map((item) => (
                  <div
                    className="flex min-w-0 items-center justify-between gap-3 border-b border-border pb-3 last:border-0"
                    key={`${item.type}-${item.status}`}
                  >
                    <span className="text-body">
                      {approvalTypeLabel(item.type)}
                    </span>
                    <Badge
                      variant={
                        item.status === "pending" ? "outline" : "secondary"
                      }
                    >
                      {approvalStatusLabel(item.status, item.type)}:{" "}
                      {formatCount(item.requests)}
                    </Badge>
                  </div>
                ))
              ) : (
                <EmptyState
                  className="w-full"
                  description="Tidak ada permintaan yang tercatat pada periode ini."
                  icon={Inbox}
                  title="Antrian kosong"
                />
              )}
              {!loading ? (
                <>
                  <p className="text-caption text-muted-foreground">
                    Sesi aktif:{" "}
                    {formatCount(metrics.active_attendance_sessions)} · sesi
                    selesai:{" "}
                    {formatCount(metrics.completed_attendance_sessions)} ·
                    durasi tercatat:{" "}
                    {formatDuration(metrics.known_actual_duration_seconds)}
                  </p>
                  <Button
                    className="min-h-11 self-start"
                    variant="outline"
                    render={
                      <Link
                        to="/approvals"
                        search={{ status: "pending", from, to }}
                      />
                    }
                  >
                    Buka Persetujuan
                  </Button>
                </>
              ) : null}
            </PanelCard>
          </section>
          <section
            aria-label="Tindak lanjut dan akses langsung"
            className="grid min-w-0 items-start gap-4 lg:grid-cols-12"
          >
            <PanelCard
              className="lg:col-span-5"
              title="Tindak lanjut"
              description="Hal yang perlu diperiksa dari ringkasan periode ini."
              contentClassName="flex flex-col gap-4"
            >
              {[
                {
                  title: "Tinjauan presensi",
                  description: data
                    ? `${formatCount(pendingReviewCount)} kasus menunggu tinjauan`
                    : "Data belum tersedia",
                  link: (
                    <Link
                      to="/approvals"
                      search={{ status: "pending", from, to }}
                    />
                  ),
                  action: "Buka Persetujuan",
                },
                {
                  title: "Potensi tidak hadir",
                  description: data
                    ? `${formatCount(metrics.potential_absence_employee_workdays)} hari kerja karyawan · belum ditetapkan`
                    : "Data belum tersedia",
                  link: (
                    <Link
                      to="/reports/attendance"
                      search={{ from, to, status: "potential_absence" }}
                    />
                  ),
                  action: "Lihat Laporan kehadiran",
                },
                {
                  title: "Pemeriksaan jadwal",
                  description:
                    "Periksa kelengkapan jadwal sebelum menetapkan ketidakhadiran.",
                  link: <a href="/scheduling">Buka Jadwal</a>,
                  action: "Buka Jadwal",
                },
              ].map((item) => (
                <div
                  className="flex flex-col gap-2 border-b border-border pb-4 last:border-0 last:pb-0"
                  key={item.title}
                >
                  <p className="text-label font-semibold">{item.title}</p>
                  <p className="text-body text-muted-foreground">
                    {item.description}
                  </p>
                  <Button
                    className="min-h-11 self-start"
                    variant="outline"
                    render={item.link}
                  >
                    {item.action}
                  </Button>
                </div>
              ))}
            </PanelCard>
            <PanelCard
              className="lg:col-span-7"
              title="Akses langsung"
              contentClassName="grid gap-3 sm:grid-cols-2"
            >
              <Button
                className="min-h-11 justify-start"
                variant="outline"
                render={<a href="/workspace#people-devices" />}
              >
                <Users aria-hidden="true" data-icon="inline-start" />
                Kelola Tim
              </Button>
              <Button
                className="min-h-11 justify-start"
                variant="outline"
                render={<Link to="/reports/attendance" search={{ from, to }} />}
              >
                <FileText aria-hidden="true" data-icon="inline-start" />
                Laporan kehadiran
              </Button>
              <Button
                className="min-h-11 justify-start"
                variant="outline"
                render={<Link to="/reports/audit" search={{ from, to }} />}
              >
                <History aria-hidden="true" data-icon="inline-start" />
                Audit aktivitas
              </Button>
              <Button
                className="min-h-11 justify-start"
                variant="outline"
                render={
                  <a
                    href={
                      navigationSession?.active_membership?.roles.includes(
                        "owner"
                      )
                        ? "/workspace#organization"
                        : "/scheduling#kebijakan"
                    }
                  />
                }
              >
                <Settings2 aria-hidden="true" data-icon="inline-start" />
                Pengaturan dinamis
              </Button>
            </PanelCard>
          </section>
          <details className="rounded-[16px] border border-border bg-surface p-4">
            <summary className="flex min-h-11 cursor-pointer items-center text-label focus-visible:outline-2 focus-visible:outline-primary">
              Rincian metrik dan status
            </summary>
            <div className="mt-4 flex flex-col gap-4">
              <Button
                className="self-start"
                variant="outline"
                disabled={loading}
                onClick={() => void refresh()}
              >
                Perbarui data
              </Button>
              <section
                aria-label="Metrik kehadiran"
                className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 owner-period-metrics"
              >
                {cards.map(([label, value]) => (
                  <Card key={label}>
                    <CardHeader className="pb-2">
                      <CardDescription>{label}</CardDescription>
                      <CardTitle className="text-title">
                        {loading && !data
                          ? "…"
                          : typeof value === "string"
                            ? value
                            : formatCount(value)}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                ))}
              </section>
              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Status kehadiran</CardTitle>
                    <CardDescription>
                      Status dihitung per karyawan dan tanggal kerja dari
                      jadwal, presensi, permintaan, serta penetapan hasil.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap gap-2">
                    {outcomeData.length === 0 ? (
                      <EmptyState
                        className="w-full"
                        description="Pilih periode atau Outlet lain untuk melihat status kehadiran."
                        icon={Inbox}
                        title="Belum ada catatan pada periode ini"
                      />
                    ) : (
                      outcomeData.map((item) => (
                        <Badge key={item.status} variant="secondary">
                          {item.label}: {formatCount(item.value)}
                        </Badge>
                      ))
                    )}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>Persetujuan dan tinjauan</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-2">
                    {data?.approval_requests.by_type_and_status.length ? (
                      data.approval_requests.by_type_and_status.map((item) => (
                        <div
                          key={`${item.type}-${item.status}`}
                          className="flex items-center justify-between border-b py-2 last:border-0"
                        >
                          <span className="text-body">
                            {approvalTypeLabel(item.type)}
                          </span>
                          <Badge
                            variant={
                              item.status === "pending"
                                ? "outline"
                                : "secondary"
                            }
                          >
                            {approvalStatusLabel(item.status, item.type)}:{" "}
                            {formatCount(item.requests)}
                          </Badge>
                        </div>
                      ))
                    ) : (
                      <p className="text-body text-muted-foreground">
                        Belum ada permintaan atau kasus tinjauan.
                      </p>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          </details>
          <p className="text-caption">
            {data
              ? `Diperbarui ${new Date(data.provenance.generated_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB · data yang berlaku saat ini, bukan rekaman historis. ${data.provenance.reporting_semantics}`
              : "Metrik belum tersedia untuk filter ini."}
          </p>
        </div>
      </main>
    </SidebarProvider>
  )
}
