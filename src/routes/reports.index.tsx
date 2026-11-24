import { createFileRoute } from "@tanstack/react-router"
import {
  CalendarCheck,
  ChartColumn,
  ClipboardCheck,
  ClipboardList,
  FileText,
  History,
  Settings2,
  Users,
  UserX,
  Zap,
} from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { AttendanceOutcomeChart } from "@/components/attendance-outcome-chart"
import { PanelCard } from "@/components/backoffice-blocks"
import {
  ManagementSidebar,
  ManagementTopbar,
} from "@/components/management-sidebar"
import {
  ContextFilterBar,
  LabeledControl,
  OperationalMetric,
} from "@/components/r2c/components"
import {
  FollowupCard,
  PageHeading,
  WorkDateRangeControl,
} from "@/components/r2c/screen-blocks"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { SidebarProvider } from "@/components/ui/sidebar"
import { ApiError, type AuthSession, apiRequest } from "@/lib/api"
import { cn } from "@/lib/utils"

export const Route = createFileRoute("/reports/")({ component: ReportsPage })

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
  const [businessUnitId, setBusinessUnitId] = useState("")
  const [outletId, setOutletId] = useState("")
  const [loading, setLoading] = useState(true)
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
        const query = queryFor({
          from: selected.from,
          to: selected.to,
          business_unit_id: selected.businessUnitId,
          outlet_ids: selected.outletId ? [selected.outletId] : [],
        })
        const dashboardRequest = apiRequest<DashboardData>(
          `/management/reports/dashboard?${query}`
        )
        let dashboard: DashboardData
        if (options) {
          dashboard = await dashboardRequest
        } else {
          const [optionsResult, dashboardResult] = await Promise.allSettled([
            apiRequest<ReportingOptions>("/management/reports/filters"),
            dashboardRequest,
          ])
          if (optionsResult.status === "fulfilled")
            setOptions(optionsResult.value)
          if (
            dashboardResult.status === "rejected" &&
            dashboardResult.reason instanceof ApiError &&
            (dashboardResult.reason.status === 401 ||
              dashboardResult.reason.status === 419)
          )
            throw dashboardResult.reason
          if (optionsResult.status === "rejected") throw optionsResult.reason
          if (dashboardResult.status === "rejected")
            throw dashboardResult.reason
          dashboard = dashboardResult.value
        }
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
        toast.error(
          caught instanceof ApiError
            ? caught.message
            : "Ringkasan laporan belum dapat dimuat.",
          {
            action: { label: "Coba lagi", onClick: () => void refresh() },
            duration: Number.POSITIVE_INFINITY,
          }
        )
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
    : 0
  const pendingReviewCount = metrics.pending_review_requests ?? 0
  const approvalRows = data?.approval_requests.by_type_and_status ?? []
  const totalRequests = data?.approval_requests.total_requests ?? 0
  const potentialAbsenceWorkdays =
    metrics.potential_absence_employee_workdays ?? 0
  const potentialAbsenceShare = scheduledWorkdays
    ? (potentialAbsenceWorkdays / scheduledWorkdays) * 100
    : 0
  const maximumDays = options?.maximum_days ?? 31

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
      }
    : null

  return (
    <SidebarProvider className="pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-0">
      <ManagementSidebar activePage="reports" context={navigationContext} />
      <main className="min-w-0 flex-1 bg-canvas">
        <ManagementTopbar context={navigationContext} />
        <div
          className="flex min-w-0 flex-col gap-6 p-6"
          data-r2c-screen="overview"
          data-dashboard3-content
        >
          <PageHeading
            title="Ringkasan"
            role={
              navigationSession?.active_membership?.roles.includes("owner")
                ? "Owner"
                : "Supervisor"
            }
            description="Pantau kehadiran dan tindak lanjut di organisasi aktif."
            actions={
              <ContextFilterBar className="overflow-visible">
                <WorkDateRangeControl
                  from={from}
                  to={to}
                  maximumDays={maximumDays}
                  disabled={loading}
                  onApply={(range) => {
                    setFrom(range.from)
                    setTo(range.to)
                    void refresh({ ...range, businessUnitId, outletId })
                  }}
                />
                <LabeledControl
                  label="Unit bisnis"
                  control={
                    <NativeSelect
                      id="report-unit"
                      className="w-full"
                      value={businessUnitId}
                      onChange={(event) =>
                        updateBusinessUnit(event.target.value)
                      }
                    >
                      <NativeSelectOption value="">
                        Semua unit bisnis
                      </NativeSelectOption>
                      {options?.business_units.map((unit) => (
                        <NativeSelectOption
                          key={unit.id}
                          value={String(unit.id)}
                        >
                          {unit.name}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  }
                />
                <LabeledControl
                  label="Outlet"
                  control={
                    <NativeSelect
                      id="report-outlet"
                      className="w-full"
                      value={outletId}
                      onChange={(event) => {
                        const value = event.target.value
                        setOutletId(value)
                        void refresh({
                          from,
                          to,
                          businessUnitId,
                          outletId: value,
                        })
                      }}
                    >
                      <NativeSelectOption value="">
                        Semua Outlet
                      </NativeSelectOption>
                      {visibleOutlets.map((outlet) => (
                        <NativeSelectOption
                          key={outlet.id}
                          value={String(outlet.id)}
                        >
                          {outlet.name}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  }
                />
              </ContextFilterBar>
            }
          />
          {loading ? (
            <p className="sr-only" role="status">
              {data ? "Memperbarui ringkasan…" : "Memuat data organisasi…"}
            </p>
          ) : null}
          <section
            aria-label="Ringkasan kehadiran"
            aria-busy={loading}
            className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 xl:grid-cols-4"
            data-dashboard3-summary
          >
            {/* Without data (loading or failed) values read "—", never a false 0. */}
            <OperationalMetric
              icon={CalendarCheck}
              label="Tingkat kehadiran"
              progress={data ? attendanceRate : null}
              value={data ? `${attendanceRate}%` : "—"}
              context={
                data
                  ? `${formatCount(recordedWorkdays)} dari ${formatCount(scheduledWorkdays)} hari kerja tercatat`
                  : "Data belum tersedia"
              }
            />
            <OperationalMetric
              icon={ClipboardCheck}
              label="Hari kerja tercatat"
              value={
                data
                  ? `${formatCount(recordedWorkdays)} / ${formatCount(scheduledWorkdays)}`
                  : "—"
              }
              context="Tanggal kerja lokal Outlet"
            />
            <OperationalMetric
              icon={ClipboardList}
              label="Tinjauan tertunda"
              value={data ? formatCount(pendingReviewCount) : "—"}
              context="Perlu ditinjau di Persetujuan"
            />
            <OperationalMetric
              icon={UserX}
              label="Potensi tidak hadir"
              progress={data ? potentialAbsenceShare : null}
              value={data ? formatCount(potentialAbsenceWorkdays) : "—"}
              context={
                data
                  ? `${formatCount(potentialAbsenceWorkdays)} dari ${formatCount(scheduledWorkdays)} hari kerja terjadwal`
                  : "Data belum tersedia"
              }
            />
          </section>
          <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
            <PanelCard
              className="lg:col-span-7"
              description="Dihitung per karyawan dan tanggal kerja dari jadwal, presensi, permintaan, serta penetapan hasil."
              icon={ChartColumn}
              title="Status kehadiran"
            >
              <AttendanceOutcomeChart outcomes={data?.outcomes ?? {}} />
            </PanelCard>
            <PanelCard
              actions={
                <Button
                  size="sm"
                  variant="link"
                  className="no-underline nexus:px-0 nexus:font-semibold nexus:text-primary nexus:hover:text-primary-hover"
                  render={<a href="/approvals" />}
                >
                  Buka Persetujuan
                </Button>
              }
              className="lg:col-span-5"
              contentClassName="flex flex-col"
              description={
                data
                  ? `${formatCount(totalRequests)} permintaan dalam periode.`
                  : "Data belum tersedia."
              }
              icon={ClipboardList}
              title="Persetujuan dan tinjauan"
            >
              {approvalRows.length ? (
                approvalRows.map((item) => (
                  <div
                    className="flex min-h-12 flex-wrap items-center gap-3 border-b border-border py-2.5 last:border-0"
                    key={`${item.type}-${item.status}`}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        item.status === "pending"
                          ? "bg-warning"
                          : item.status === "approved"
                            ? "bg-success"
                            : "bg-muted-foreground"
                      )}
                    />
                    <span className="min-w-0 flex-1 text-[13px] font-medium">
                      {approvalTypeLabel(item.type)}
                    </span>
                    <span className="shrink-0 text-[13px] font-semibold tabular-nums">
                      {formatCount(item.requests)}
                    </span>
                    <Badge
                      variant={
                        item.status === "pending"
                          ? "warning"
                          : item.status === "approved"
                            ? "success"
                            : "neutral"
                      }
                    >
                      {approvalStatusLabel(item.status, item.type)}
                    </Badge>
                  </div>
                ))
              ) : (
                <p className="text-body text-muted-foreground">
                  Belum ada permintaan atau kasus tinjauan.
                </p>
              )}
            </PanelCard>
          </div>
          <div className="grid min-w-0 grid-cols-1 items-stretch gap-4 sm:gap-5 lg:grid-cols-12">
            <FollowupCard
              className="lg:col-span-7"
              items={[
                {
                  title: "Potensi tidak hadir",
                  description: data
                    ? `${formatCount(metrics.potential_absence_employee_workdays)} hari kerja karyawan · belum ditetapkan`
                    : "Data belum tersedia",
                  href: "/reports/attendance",
                  action: "Lihat Laporan",
                },
                {
                  title: "Pemeriksaan jadwal",
                  description:
                    "Periksa kelengkapan jadwal sebelum menetapkan ketidakhadiran.",
                  href: "/scheduling",
                  action: "Buka Jadwal",
                },
              ]}
            />
            <PanelCard
              className="lg:col-span-5"
              icon={Zap}
              title="Akses langsung"
            >
              <ul className="grid grid-cols-2 gap-2.5">
                {[
                  {
                    href: "/workspace#people-devices",
                    label: "Kelola tim",
                    icon: Users,
                  },
                  {
                    href: "/reports/attendance",
                    label: "Laporan kehadiran",
                    icon: FileText,
                  },
                  {
                    href: "/reports/audit",
                    label: "Audit aktivitas",
                    icon: History,
                  },
                  {
                    href: navigationSession?.active_membership?.roles.includes(
                      "owner"
                    )
                      ? "/workspace#organization"
                      : "/scheduling#kebijakan",
                    label: "Pengaturan",
                    icon: Settings2,
                  },
                ].map((link) => {
                  const Icon = link.icon
                  return (
                    <li className="min-w-0" key={link.label}>
                      <a
                        className="flex h-full min-h-12 items-center gap-2.5 rounded-lg border border-border p-2.5 transition-colors duration-150 ease-out hover:border-border-hover hover:bg-surface-wash focus-visible:outline-2 focus-visible:outline-primary"
                        href={link.href}
                      >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-secondary text-primary">
                          <Icon aria-hidden="true" size={16} />
                        </span>
                        <span className="min-w-0 text-[13px] font-medium leading-tight">
                          {link.label}
                        </span>
                      </a>
                    </li>
                  )
                })}
              </ul>
            </PanelCard>
          </div>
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
