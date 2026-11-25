import {
  AlertTriangle,
  CalendarDays,
  Clock3,
  FileBarChart,
  Menu,
  Settings2,
  Store,
  Users,
  X,
} from "lucide-react"
import { type ReactNode, useState } from "react"

type RouteKey = "hari-ini" | "perlu-ditindak" | "rekap"

type NavItem = {
  label: string
  route: RouteKey | null
  href?: string
  icon: typeof Clock3
  enabled: boolean
  badge?: number
}

const NAV_SECTIONS: { label?: string; items: NavItem[] }[] = [
  {
    items: [
      { label: "Ringkasan", route: null, icon: FileBarChart, enabled: false },
    ],
  },
  {
    label: "ABSENSI",
    items: [
      {
        label: "Hari ini",
        route: "hari-ini",
        href: "/dev-backoffice-hari-ini",
        icon: Clock3,
        enabled: true,
      },
      {
        label: "Perlu ditindak",
        route: "perlu-ditindak",
        href: "/dev-backoffice-perlu-ditindak",
        icon: AlertTriangle,
        enabled: true,
      },
      {
        label: "Rekap",
        route: "rekap",
        href: "/dev-backoffice-rekap",
        icon: FileBarChart,
        enabled: true,
      },
    ],
  },
  {
    label: "ORGANISASI",
    items: [
      { label: "Karyawan", route: null, icon: Users, enabled: false },
      { label: "Outlet", route: null, icon: Store, enabled: false },
      {
        label: "Jadwal",
        route: null,
        href: "/dev-backoffice-jadwal",
        icon: CalendarDays,
        enabled: true,
      },
    ],
  },
  {
    items: [
      { label: "Pengaturan", route: null, icon: Settings2, enabled: false },
    ],
  },
]

export function BackofficePreviewShell({
  activeRoute,
  popover,
  children,
  decisionCount = 0,
}: {
  activeRoute: RouteKey
  popover?: ReactNode
  children: ReactNode
  decisionCount?: number
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false)

  return (
    <div className="flex min-h-screen overflow-x-hidden bg-[#F4F5F8] text-[#111827] lg:h-dvh lg:min-h-0 lg:overflow-hidden">
      {sidebarOpen ? (
        <button
          aria-label="Tutup navigasi"
          className="fixed inset-0 z-30 bg-gray-900/30 backdrop-blur-[1px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
          type="button"
        />
      ) : null}
      <aside
        aria-label="Navigasi utama"
        className={`fixed inset-y-0 left-0 z-40 flex w-[240px] shrink-0 flex-col border-r border-[#E6E8EE] bg-white p-4 transition-none lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex items-center justify-between px-2 pt-1 pb-6">
          <a
            className="text-[19px] font-bold tracking-tight text-[#111827] focus-visible:outline-2 focus-visible:outline-[#5347CE]"
            href="/dev-backoffice-hari-ini"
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
        <nav aria-label="Navigasi Backoffice" className="flex flex-col gap-4">
          {NAV_SECTIONS.map((section, index) => (
            <div key={section.label ?? `section-${index}`}>
              {section.label ? (
                <p className="mb-1 px-2.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6B7280]">
                  {section.label}
                </p>
              ) : null}
              <div className="flex flex-col gap-1">
                {section.items.map((item) => {
                  const Icon = item.icon
                  const current = item.route === activeRoute
                  const className = `flex min-h-10 items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#5347CE] ${current ? "bg-[#F4F5F8] text-[#111827]" : item.enabled ? "text-[#6B7280] hover:bg-[#F4F5F8] hover:text-[#111827]" : "cursor-not-allowed text-[#9CA3AF]"}`
                  const content = (
                    <>
                      <Icon
                        aria-hidden="true"
                        className={`size-4 shrink-0 ${current ? "text-[#5347CE]" : ""}`}
                      />
                      <span className="flex-1">{item.label}</span>
                      {item.route === "perlu-ditindak" && decisionCount > 0 ? (
                        <span className="rounded-full bg-[#EEEAFE] px-1.5 text-[11px] leading-5 text-[#5347CE]">
                          {decisionCount}
                        </span>
                      ) : null}
                      {!item.enabled ? (
                        <span className="text-[10px] font-normal">Segera</span>
                      ) : null}
                    </>
                  )
                  return item.enabled && item.href ? (
                    <a
                      key={item.label}
                      aria-current={current ? "page" : undefined}
                      className={className}
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                    >
                      {content}
                    </a>
                  ) : (
                    <span
                      aria-disabled="true"
                      className={className}
                      key={item.label}
                    >
                      {content}
                    </span>
                  )
                })}
              </div>
            </div>
          ))}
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
          <p className="truncate text-[13px] font-semibold text-[#111827] lg:hidden">
            HadirinAja
          </p>
          <details className="relative">
            <summary className="list-none cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-[#5347CE]">
              <span className="rounded-full border border-[#E6E8EE] px-2.5 py-1 text-[12px] font-medium text-[#5347CE]">
                Pratinjau DEV
              </span>
            </summary>
            {popover ? (
              <div className="absolute top-9 right-0 z-30 flex min-w-48 items-center gap-2 rounded-[8px] border border-[#E6E8EE] bg-white p-3 shadow-sm">
                {popover}
              </div>
            ) : null}
          </details>
        </header>
        {children}
      </div>
    </div>
  )
}
