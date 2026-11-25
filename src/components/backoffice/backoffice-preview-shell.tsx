import {
  AlertTriangle,
  CalendarRange,
  Clock3,
  LayoutGrid,
  MapPin,
  Menu,
  Users,
  X,
} from "lucide-react"
import { type ReactNode, useState } from "react"

/** Every DEV backoffice preview module the shell can mark as current. */
export type BackofficeRoute =
  | "hari-ini"
  | "perlu-ditindak"
  | "rekap"
  | "karyawan"
  | "outlet"
  | "lainnya"

type NavItem = {
  label: string
  route: BackofficeRoute
  href: string
  icon: typeof Clock3
  /** Planned modules render as a disabled "Segera" item. */
  enabled: boolean
}

type NavSection = { label?: string; items: NavItem[] }

/** Final menu (ia-proposal.md §1): Presensi · Organisasi · Lainnya. */
export const BACKOFFICE_NAV_SECTIONS: NavSection[] = [
  {
    label: "Presensi",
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
        icon: CalendarRange,
        enabled: false,
      },
    ],
  },
  {
    label: "Organisasi",
    items: [
      {
        label: "Karyawan",
        route: "karyawan",
        href: "/dev-backoffice-karyawan",
        icon: Users,
        enabled: true,
      },
      {
        label: "Outlet",
        route: "outlet",
        href: "/dev-backoffice-outlet",
        icon: MapPin,
        enabled: true,
      },
    ],
  },
  {
    items: [
      {
        label: "Lainnya",
        route: "lainnya",
        href: "/dev-backoffice-lainnya",
        icon: LayoutGrid,
        enabled: true,
      },
    ],
  },
]

const focusRing = "focus-visible:outline-2 focus-visible:outline-primary"

export function BackofficePreviewShell({
  activeRoute,
  children,
  counts,
  devControls,
  organization = "Organisasi Contoh",
  popover,
}: {
  activeRoute: BackofficeRoute
  children: ReactNode
  /** Badge counts per nav item, e.g. `{ "perlu-ditindak": 4 }`. */
  counts?: Partial<Record<BackofficeRoute, number>>
  /** Header DEV controls that bring their own trigger (e.g. a Popover). */
  devControls?: ReactNode
  organization?: string
  /** Legacy content for the built-in "Pratinjau DEV" disclosure. */
  popover?: ReactNode
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false)

  return (
    <div className="flex min-h-screen overflow-x-hidden bg-canvas text-foreground lg:h-dvh lg:min-h-0 lg:overflow-hidden">
      {sidebarOpen ? (
        <button
          aria-label="Tutup navigasi"
          className="fixed inset-0 z-30 bg-foreground/30 backdrop-blur-[1px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
          type="button"
        />
      ) : null}
      <aside
        aria-label="Navigasi utama"
        className={`fixed inset-y-0 left-0 z-40 flex w-[240px] shrink-0 flex-col border-r border-border bg-card p-4 transition-none lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex items-center justify-between px-2 pt-1 pb-6">
          <a
            className={`text-[19px] font-bold tracking-tight text-foreground ${focusRing}`}
            href="/dev-backoffice-hari-ini"
          >
            HadirinAja
          </a>
          <button
            aria-label="Tutup navigasi"
            className={`grid size-11 place-items-center rounded-[7px] border border-border text-muted-foreground hover:bg-accent lg:hidden ${focusRing}`}
            onClick={() => setSidebarOpen(false)}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
        <nav aria-label="Navigasi Backoffice" className="flex flex-col gap-5">
          {BACKOFFICE_NAV_SECTIONS.map((section) => (
            <div key={section.label ?? section.items[0]?.route}>
              {section.label ? (
                <p className="mb-2 px-2.5 text-overline">{section.label}</p>
              ) : null}
              <div className="flex flex-col gap-1">
                {section.items.map((item) => {
                  const Icon = item.icon
                  const current = item.route === activeRoute
                  const count = counts?.[item.route] ?? 0
                  const className = `flex min-h-10 items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-[13px] font-medium transition-colors duration-150 ${focusRing} ${current ? "bg-muted text-foreground" : item.enabled ? "text-muted-foreground hover:bg-muted hover:text-foreground" : "cursor-not-allowed text-muted-foreground/70"}`
                  const content = (
                    <>
                      <Icon
                        aria-hidden="true"
                        className={`size-4 shrink-0 ${current ? "text-primary" : ""}`}
                      />
                      <span className="flex-1">{item.label}</span>{" "}
                      {item.enabled && count > 0 ? (
                        <span className="rounded-full bg-secondary px-1.5 text-[11px] leading-5 text-primary">
                          {count}
                        </span>
                      ) : null}
                      {item.enabled ? null : (
                        <span className="text-caption">Segera</span>
                      )}
                    </>
                  )
                  return item.enabled ? (
                    <a
                      aria-current={current ? "page" : undefined}
                      className={className}
                      href={item.href}
                      key={item.route}
                      onClick={() => setSidebarOpen(false)}
                    >
                      {content}
                    </a>
                  ) : (
                    <span
                      aria-disabled="true"
                      className={className}
                      key={item.route}
                    >
                      {content}
                    </span>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>
        <p className="mt-auto border-t border-border pt-4 text-caption">
          {organization}
        </p>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col lg:min-h-0 lg:overflow-y-auto">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-4 sm:px-6">
          <button
            aria-expanded={sidebarOpen}
            aria-label="Buka navigasi"
            className={`grid size-11 place-items-center rounded-[8px] border border-border text-muted-foreground hover:bg-muted lg:hidden ${focusRing}`}
            onClick={() => setSidebarOpen(true)}
            type="button"
          >
            <Menu aria-hidden="true" className="size-4" />
          </button>
          <p className="hidden flex-1 text-[13px] font-medium text-muted-foreground lg:block">
            {organization}
          </p>
          <p className="truncate text-[13px] font-semibold text-foreground lg:hidden">
            HadirinAja
          </p>
          {devControls ?? (
            <details className="relative">
              <summary
                className={`list-none cursor-pointer rounded ${focusRing}`}
              >
                <span className="rounded-full border border-border px-2.5 py-1 text-[12px] font-medium text-primary">
                  Pratinjau DEV
                </span>
              </summary>
              {popover ? (
                <div className="absolute top-9 right-0 z-30 flex min-w-48 items-center gap-2 rounded-[8px] border border-border bg-card p-3 shadow-sm">
                  {popover}
                </div>
              ) : null}
            </details>
          )}
        </header>
        {children}
      </div>
    </div>
  )
}
