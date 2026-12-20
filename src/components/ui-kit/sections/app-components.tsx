"use client"

import { useState } from "react"
import { AppInstallOptionView } from "@/components/app-install-option"
import { AppUpdateBarView } from "@/components/app-update-bar"
import { CorrectionEvidencePanel } from "@/components/correction-evidence-panel"
import { EmployeeAttendanceHistory } from "@/components/employee-attendance-history"
import { EmployeeAttendanceHomeCard } from "@/components/employee-attendance-home-card"
import { EmployeeAttendanceVerificationHeader } from "@/components/employee-attendance-verification-header"
import { EmployeeNavigation, EmployeeTopbar } from "@/components/employee-shell"
import { BrandLockup, Logo } from "@/components/logo"
import {
  ManagementSidebar,
  ManagementTopbar,
  OrganizationSwitcher,
} from "@/components/management-sidebar"
import { OutletGeofenceMap } from "@/components/outlet-geofence-map"
import { RouteErrorView } from "@/components/route-error"
import { SidebarProvider } from "@/components/ui/sidebar"
import { UiKitSection } from "@/components/ui-kit/ui-kit-section"

export function AppComponentsSection() {
  const [mapPoint, setMapPoint] = useState({
    latitude: -6.2,
    longitude: 106.816666,
  })
  const [demoOutletId, setDemoOutletId] = useState<number | null>(null)

  return (
    <div className="flex flex-col gap-6">
      <UiKitSection
        id="outlet-geofence-map"
        importPath="@/components/outlet-geofence-map"
        title="Outlet Geofence Map"
      >
        <p className="text-body">
          Demo lokasi sintetis, tanpa penyimpanan API. Kontrol zoom memiliki
          target 44 × 44 px dan dapat digunakan dengan keyboard.
        </p>
        <OutletGeofenceMap
          {...mapPoint}
          radiusMeters={100}
          outletName="Outlet contoh"
          onChange={setMapPoint}
        />
      </UiKitSection>
      <UiKitSection
        id="management-topbar"
        title="Management Topbar · R2C"
        importPath="@/components/management-sidebar"
      >
        <SidebarProvider className="min-h-0">
          <div className="w-full">
            <ManagementTopbar
              context={{ tenantName: "Uji HadirinAja", roles: ["owner"] }}
              onLogout={() => undefined}
            />
          </div>
        </SidebarProvider>
      </UiKitSection>
      <UiKitSection
        id="organization-switcher"
        title="Organization Switcher · R2C"
        importPath="@/components/management-sidebar"
      >
        <div className="max-w-[248px]">
          <OrganizationSwitcher tenantName="Uji HadirinAja" />
        </div>
      </UiKitSection>
      <UiKitSection
        id="employee-navigation"
        importPath="@/components/employee-shell"
        title="Employee Navigation"
      >
        <div className="employee-navigation employee-navigation-demo">
          <EmployeeNavigation active="profile" />
        </div>
      </UiKitSection>
      <UiKitSection
        id="employee-topbar"
        importPath="@/components/employee-shell"
        title="Employee Top Bar"
      >
        <EmployeeTopbar
          accountName="Rani Karyawan"
          outletContext={{
            outlets: [{ id: 1, name: "Outlet Menteng" }],
            selectedOutletId: 1,
          }}
        />
        <EmployeeTopbar
          accountName="Rani Karyawan"
          outletContext={{
            outlets: [
              { id: 1, name: "Outlet Menteng" },
              { id: 2, name: "Outlet Kemang" },
            ],
            selectedOutletId: demoOutletId,
            onChange: setDemoOutletId,
          }}
        />
      </UiKitSection>
      <UiKitSection
        id="correction-evidence-panel"
        title="Correction Evidence"
        importPath="@/components/correction-evidence-panel"
      >
        <p className="text-body">
          Lampiran tetap opsional. Pada permintaan yang dapat diakses, tindakan
          bukti dan pembuka permintaan bukti tambahan memiliki target minimal 44
          × 44 px.
        </p>
        <CorrectionEvidencePanel
          preview={{
            files: [
              {
                id: 1,
                mime_type: "application/pdf",
                size_bytes: 4096,
                available: true,
                hold_state: "held",
                expires_at: "2027-01-01",
                decision_id: null,
              },
            ],
            supplement: {
              reason: "Lampirkan catatan waktu kerja.",
              satisfied: false,
            },
          }}
        />
      </UiKitSection>
      <UiKitSection
        id="employee-attendance-home-card"
        importPath="@/components/employee-attendance-home-card"
        title="Employee Attendance Home Card"
      >
        <EmployeeAttendanceHomeCard
          state="working"
          greeting="Selamat pagi, Rani"
          duration="5 j 23 m"
          checkInTime="08.05"
          timeRange={null}
          canCheckIn={false}
          canCheckOut
          onCheckIn={() => undefined}
          onCheckOut={() => undefined}
        />
      </UiKitSection>
      <UiKitSection
        id="employee-attendance-verification-header"
        importPath="@/components/employee-attendance-verification-header"
        title="Employee Attendance Verification Header"
      >
        <EmployeeAttendanceVerificationHeader
          title="Absen masuk"
          onBack={() => undefined}
        />
      </UiKitSection>
      <UiKitSection
        id="employee-attendance-history"
        importPath="@/components/employee-attendance-history"
        title="Employee Attendance History"
      >
        <p className="text-body">
          Contoh sintetis dua sesi dalam urutan waktu pada satu Work Date.
        </p>
        <EmployeeAttendanceHistory
          id="history-demo"
          days={[
            {
              work_date: "2026-11-05",
              outcome: "present",
              sessions: [
                {
                  id: 1,
                  recording_status: "closed",
                  outlet: { id: 1, name: "Outlet contoh" },
                  original: {
                    work_date: "2026-11-05",
                    check_in_at: "2026-11-05T01:00:00Z",
                    check_out_at: "2026-11-05T05:00:00Z",
                  },
                  effective: {
                    work_date: "2026-11-05",
                    check_in_at: "2026-11-05T01:00:00Z",
                    check_out_at: "2026-11-05T05:00:00Z",
                  },
                  schedule_snapshot: { timezone: "Asia/Jakarta" },
                  review_indicators: [],
                  correction: null,
                  checkout_destination: {
                    id: 1,
                    name: "Outlet contoh",
                    timezone: "Asia/Jakarta",
                  },
                  evidence: [
                    {
                      event_id: 1,
                      type: "check_in",
                      available: false,
                      expires_at: "2026-11-05T12:00:00Z",
                    },
                  ],
                },
                {
                  id: 2,
                  recording_status: "closed",
                  outlet: { id: 2, name: "Outlet tujuan contoh" },
                  original: {
                    outlet_id: 2,
                    outlet: { id: 2, name: "Outlet tujuan contoh" },
                    work_date: "2026-11-05",
                    check_in_at: "2026-11-05T06:00:00Z",
                    check_out_at: "2026-11-05T09:00:00Z",
                  },
                  effective: {
                    work_date: "2026-11-05",
                    check_in_at: "2026-11-05T06:00:00Z",
                    check_out_at: "2026-11-05T09:00:00Z",
                  },
                  schedule_snapshot: { timezone: "Asia/Makassar" },
                  review_indicators: [],
                  correction: null,
                  checkout_destination: {
                    id: 2,
                    name: "Outlet tujuan contoh",
                    timezone: "Asia/Makassar",
                  },
                  evidence: [
                    {
                      event_id: 2,
                      type: "check_in",
                      available: false,
                      expires_at: "2026-11-05T12:00:00Z",
                    },
                  ],
                },
              ],
              review: { status: "none", indicators: [] },
              unresolved_conflicts: [],
              is_finalized: false,
            },
          ]}
          currentWorkDate="2026-11-05"
        />
      </UiKitSection>
      <UiKitSection id="logo" importPath="@/components/logo" title="Logo">
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface px-6 py-4">
              <Logo className="h-10 w-auto" />
              <p className="text-muted-foreground text-xs">Terang</p>
            </div>
            <div className="flex flex-col items-center gap-2 rounded-lg bg-[#202124] px-6 py-4">
              <Logo className="h-10 w-auto" />
              <p className="text-white/80 text-xs">Gelap</p>
            </div>
            <div className="flex flex-col items-center gap-2 rounded-lg bg-(--logo-mark) px-6 py-4">
              <Logo className="h-10 w-auto" />
              <p className="text-white/90 text-xs">Violet brand</p>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <BrandLockup />
            <p className="text-muted-foreground text-xs">BrandLockup</p>
          </div>
        </div>
      </UiKitSection>

      <UiKitSection
        id="management-topbar-compact"
        title="Management topbar · Settings return"
        importPath="@/components/management-sidebar"
      >
        <SidebarProvider className="min-h-0">
          <div className="min-w-0 w-full">
            <ManagementTopbar
              settingsBack
              context={{ tenantName: "Organisasi Contoh", roles: ["owner"] }}
            />
          </div>
        </SidebarProvider>
      </UiKitSection>

      <UiKitSection
        id="app-update-bar"
        importPath="@/components/app-update-bar"
        title="App Update Bar"
        description="Satu baris ringkas tanpa kartu atau tombol tutup; tombol Perbarui minimal 44 px pada tema default dan nexus."
      >
        <div className="flex flex-col gap-4">
          <AppUpdateBarView onApply={() => undefined} />
          <AppUpdateBarView applying onApply={() => undefined} />
        </div>
      </UiKitSection>

      <UiKitSection
        id="app-install-option"
        importPath="@/components/app-install-option"
        title="App Install Option"
        description="Tombol pasang aplikasi untuk Profil (baris Akun) dan Lainnya (kartu Aplikasi); disembunyikan saat sudah terpasang atau tidak tersedia."
      >
        <div className="flex flex-col gap-6">
          <div className="flex max-w-md flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            <AppInstallOptionView
              installState="promptable"
              onInstall={() => undefined}
              variant="profile"
            />
            <AppInstallOptionView
              defaultIosHintOpen
              installState="ios"
              onInstall={() => undefined}
              variant="profile"
            />
          </div>
          <ul className="grid max-w-sm grid-cols-1 gap-3">
            <AppInstallOptionView
              installState="promptable"
              onInstall={() => undefined}
              variant="lainnya"
            />
          </ul>
        </div>
      </UiKitSection>

      <UiKitSection
        id="route-error"
        importPath="@/components/route-error"
        title="Route Error"
        description="Layar error route default untuk koneksi/chunk gagal dan kendala umum; tanpa detail teknis, tombol Coba lagi minimal 44 px pada tema default dan nexus."
      >
        <div className="flex flex-col gap-6 divide-y divide-border">
          <RouteErrorView
            className="min-h-0 py-6"
            kind="connection"
            onRetry={() => undefined}
          />
          <RouteErrorView
            className="min-h-0 py-6"
            kind="generic"
            onRetry={() => undefined}
          />
        </div>
      </UiKitSection>

      <UiKitSection
        id="management-sidebar"
        importPath="@/components/management-sidebar"
        title="Management Sidebar"
        description="Logo dan akun tetap terlihat saat daftar menu digulir."
      >
        <SidebarProvider>
          <div className="flex min-h-[320px] w-full overflow-hidden rounded-xl border">
            <ManagementSidebar
              activePage="reports"
              preview
              context={{
                tenantName: "Uji HadirinAja",
                userName: "Akun contoh",
                roles: ["owner"],
              }}
            />
            <div className="flex flex-1 items-center justify-center p-4 text-body text-muted-foreground">
              Area konten portal
            </div>
          </div>
        </SidebarProvider>
      </UiKitSection>
    </div>
  )
}
