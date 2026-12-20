import {
  AlertTriangle,
  CalendarDays,
  CalendarRange,
  Clock3,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  Users,
  X,
} from "lucide-react"
import { type ReactNode, useEffect, useRef, useState } from "react"

import { Logo } from "@/components/logo"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { BackofficeReducedMotion } from "./reduced-motion"

/** Every backoffice module the shell can mark as current. */
export type BackofficeRoute =
  | "hari-ini"
  | "jadwal"
  | "perlu-ditindak"
  | "rekap"
  | "karyawan"
  | "outlet"
  | "lainnya"

/** The production URL for each module. */
export const BACKOFFICE_ROUTE_HREF: Record<BackofficeRoute, string> = {
  "hari-ini": "/hari-ini",
  jadwal: "/jadwal",
  "perlu-ditindak": "/perlu-ditindak",
  rekap: "/rekap",
  karyawan: "/karyawan",
  outlet: "/outlet",
  lainnya: "/lainnya",
}

export type BackofficeNavItem = {
  label: string
  route: BackofficeRoute
  href: string
  icon: typeof Clock3
  enabled: boolean
}

export type BackofficeNavSection = {
  label?: string
  items: BackofficeNavItem[]
}

/**
 * The final menu (Owner decision): Presensi · Organisasi · Lainnya. There is
 * no Ringkasan; Hari ini is the landing page. `hrefFor` lets the DEV preview
 * shell reuse the exact same structure with `/dev-backoffice-*` links.
 */
export function backofficeNavSections(
  hrefFor: (route: BackofficeRoute) => string = (route) =>
    BACKOFFICE_ROUTE_HREF[route]
): BackofficeNavSection[] {
  return [
    {
      label: "Absen",
      items: [
        {
          label: "Hari ini",
          route: "hari-ini",
          href: hrefFor("hari-ini"),
          icon: Clock3,
          enabled: true,
        },
        {
          label: "Jadwal",
          route: "jadwal",
          href: hrefFor("jadwal"),
          icon: CalendarDays,
          enabled: true,
        },
        {
          label: "Perlu ditindak",
          route: "perlu-ditindak",
          href: hrefFor("perlu-ditindak"),
          icon: AlertTriangle,
          enabled: true,
        },
        {
          label: "Rekap",
          route: "rekap",
          href: hrefFor("rekap"),
          icon: CalendarRange,
          enabled: true,
        },
      ],
    },
    {
      label: "Organisasi",
      items: [
        {
          label: "Karyawan",
          route: "karyawan",
          href: hrefFor("karyawan"),
          icon: Users,
          enabled: true,
        },
        {
          label: "Outlet",
          route: "outlet",
          href: hrefFor("outlet"),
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
          href: hrefFor("lainnya"),
          icon: LayoutGrid,
          enabled: true,
        },
      ],
    },
  ]
}

/** The real signed-in session the shell renders. */
export type BackofficeShellSession = {
  tenantName: string
  userName: string
  roles: readonly string[]
  kioskEnabled: boolean
}

const focusRing = "focus-visible:outline-2 focus-visible:outline-primary"

/** The drawer id, so the trigger can point at it with `aria-controls`. */
const DRAWER_ID = "backoffice-navigation"

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",")

function focusableWithin(container: HTMLElement) {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter(
    (element) =>
      !element.hasAttribute("hidden") &&
      element.getAttribute("aria-hidden") !== "true"
  )
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return (
    parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  )
}

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner",
  supervisor: "Supervisor",
  employee: "Karyawan",
}

function roleLabel(roles: readonly string[]) {
  return roles.map((role) => ROLE_LABELS[role] ?? role).join(" · ")
}

export function BackofficeShell({
  activeRoute,
  children,
  counts,
  headerControls,
  organization,
  session,
  onLogout,
  logoutBusy = false,
  logoutError,
  homeHref = "/hari-ini",
  hrefFor = (route) => BACKOFFICE_ROUTE_HREF[route],
  onNavigate,
  onPrefetch,
  onOrganizationSwitch,
}: {
  activeRoute: BackofficeRoute
  children: ReactNode
  /** Badge counts per nav item, e.g. `{ "perlu-ditindak": 4 }`. */
  counts?: Partial<Record<BackofficeRoute, number>>
  /** Header actions (production pages pass nothing yet). */
  headerControls?: ReactNode
  /** Shown when there is no session, and as a fallback tenant name. */
  organization?: string
  /** The signed-in session; the account footer only renders when present. */
  session?: BackofficeShellSession | null
  onLogout?: () => void
  logoutBusy?: boolean
  logoutError?: string
  homeHref?: string
  hrefFor?: (route: BackofficeRoute) => string
  /**
   * Client-side navigation for a nav item. Returning `true` (or a promise of
   * it) means the click was handled and the anchor's default (a full document
   * reload) is prevented. `undefined` keeps the plain link, so tests and the
   * DEV preview render exactly as before.
   */
  onNavigate?: (route: BackofficeRoute) => boolean | Promise<boolean> | void
  /** Warm the target route's data on hover/focus. */
  onPrefetch?: (route: BackofficeRoute) => void
  onOrganizationSwitch?: () => void
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const navSections = backofficeNavSections(hrefFor)
  const tenantName = session?.tenantName ?? organization ?? "Organisasi"

  const triggerRef = useRef<HTMLButtonElement>(null)
  const drawerRef = useRef<HTMLElement>(null)
  // Only the drawer below `lg` is modal; on desktop the same aside is the
  // always-visible sidebar and must not trap focus or hide the page.
  const [drawerModal, setDrawerModal] = useState(false)

  useEffect(() => {
    const media = window.matchMedia?.("(max-width: 1023px)")
    if (!media) {
      setDrawerModal(true)
      return
    }
    const sync = () => setDrawerModal(media.matches)
    sync()
    media.addEventListener("change", sync)
    return () => media.removeEventListener("change", sync)
  }, [])

  const drawerActive = sidebarOpen && drawerModal
  const restoreFocusRef = useRef(false)

  useEffect(() => {
    if (!drawerActive) return
    const drawer = drawerRef.current
    if (!drawer) return
    const focusables = focusableWithin(drawer)
    ;(focusables[0] ?? drawer).focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault()
        restoreFocusRef.current = true
        setSidebarOpen(false)
        return
      }
      if (event.key !== "Tab") return
      const items = focusableWithin(drawer as HTMLElement)
      if (!items.length) {
        event.preventDefault()
        drawer?.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || !drawer?.contains(active))) {
        event.preventDefault()
        last.focus()
      } else if (
        !event.shiftKey &&
        (active === last || !drawer?.contains(active))
      ) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [drawerActive])

  useEffect(() => {
    if (drawerActive || !restoreFocusRef.current) return
    restoreFocusRef.current = false
    triggerRef.current?.focus()
  }, [drawerActive])

  function closeDrawer() {
    if (drawerModal) restoreFocusRef.current = true
    setSidebarOpen(false)
  }

  return (
    <div className="flex min-h-screen overflow-x-hidden bg-canvas text-foreground lg:h-dvh lg:min-h-0 lg:overflow-hidden">
      <BackofficeReducedMotion />
      {sidebarOpen ? (
        <button
          aria-label="Tutup navigasi"
          className="fixed inset-0 z-30 bg-foreground/30 backdrop-blur-[1px] lg:hidden"
          onClick={closeDrawer}
          tabIndex={-1}
          type="button"
        />
      ) : null}
      {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: the drawer becomes role="dialog" while open on mobile; aria-modal only applies then. */}
      <aside
        aria-label="Navigasi utama"
        aria-modal={drawerActive ? true : undefined}
        className={`fixed inset-y-0 left-0 z-40 flex w-[240px] shrink-0 flex-col border-r border-border bg-card p-4 transition-none lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}
        id={DRAWER_ID}
        inert={drawerModal && !sidebarOpen ? true : undefined}
        ref={drawerRef}
        role={drawerActive ? "dialog" : undefined}
        tabIndex={drawerActive ? -1 : undefined}
      >
        <div className="flex items-center justify-between px-2 pt-1 pb-6">
          <a
            className={`inline-flex items-center gap-2 text-[19px] font-bold tracking-tight text-foreground ${focusRing}`}
            href={homeHref}
          >
            <Logo className="h-6 w-auto shrink-0" />
            HadirinAja
          </a>
          <button
            aria-label="Tutup navigasi"
            className={`grid size-11 place-items-center rounded-[7px] border border-border text-muted-foreground hover:bg-accent lg:hidden ${focusRing}`}
            onClick={closeDrawer}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
        <nav aria-label="Navigasi Backoffice" className="flex flex-col gap-5">
          {navSections.map((section) => (
            <div key={section.label ?? section.items[0]?.route}>
              {section.label ? (
                <p className="mb-2 px-2.5 text-overline">{section.label}</p>
              ) : null}
              <div className="flex flex-col gap-1">
                {section.items.map((item) => {
                  const Icon = item.icon
                  const current = item.route === activeRoute
                  const count = counts?.[item.route]
                  const showCount =
                    item.enabled && typeof count === "number" && count > 0
                  const className = `flex min-h-10 items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-[13px] font-medium transition-colors duration-150 ${focusRing} ${current ? "bg-muted text-foreground" : item.enabled ? "text-muted-foreground hover:bg-muted hover:text-foreground" : "cursor-not-allowed text-muted-foreground/70"}`
                  const content = (
                    <>
                      <Icon
                        aria-hidden="true"
                        className={`size-4 shrink-0 ${current ? "text-primary" : ""}`}
                      />
                      <span className="flex-1">{item.label}</span>{" "}
                      {showCount ? (
                        <span className="rounded-full bg-secondary px-1.5 text-[11px] leading-5 text-primary">
                          {count}
                        </span>
                      ) : null}
                      {item.enabled ? null : (
                        <span className="text-caption">Segera</span>
                      )}
                    </>
                  )
                  const handleClick = (event: React.MouseEvent) => {
                    closeDrawer()
                    // Let the browser handle modified clicks and new tabs.
                    if (
                      !onNavigate ||
                      event.metaKey ||
                      event.altKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.button !== 0
                    )
                      return
                    event.preventDefault()
                    void onNavigate(item.route)
                  }
                  return item.enabled ? (
                    <a
                      aria-current={current ? "page" : undefined}
                      className={className}
                      href={item.href}
                      key={item.route}
                      onClick={handleClick}
                      onFocus={() => onPrefetch?.(item.route)}
                      onMouseEnter={() => onPrefetch?.(item.route)}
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
        {session ? (
          <AccountFooter
            busy={logoutBusy}
            error={logoutError}
            onLogout={onLogout}
            onOrganizationSwitch={
              onOrganizationSwitch
                ? () => {
                    closeDrawer()
                    onOrganizationSwitch()
                  }
                : undefined
            }
            session={session}
          />
        ) : (
          <p className="mt-auto border-t border-border pt-4 text-caption">
            {tenantName}
          </p>
        )}
      </aside>
      <div
        className="flex min-w-0 flex-1 flex-col lg:min-h-0 lg:overflow-y-auto"
        inert={drawerActive ? true : undefined}
      >
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-4 sm:px-6">
          <button
            aria-controls={DRAWER_ID}
            aria-expanded={sidebarOpen}
            aria-label="Buka navigasi"
            className={`grid size-11 place-items-center rounded-[8px] border border-border text-muted-foreground hover:bg-muted lg:hidden ${focusRing}`}
            onClick={() => setSidebarOpen(true)}
            ref={triggerRef}
            type="button"
          >
            <Menu aria-hidden="true" className="size-4" />
          </button>
          <p className="hidden flex-1 text-[13px] font-medium text-muted-foreground lg:block">
            {tenantName}
          </p>
          <p className="truncate text-[13px] font-semibold text-foreground lg:hidden">
            HadirinAja
          </p>
          {headerControls}
        </header>
        {children}
      </div>
    </div>
  )
}

function AccountFooter({
  busy,
  error,
  onLogout,
  onOrganizationSwitch,
  session,
}: {
  busy: boolean
  error?: string
  onLogout?: () => void
  onOrganizationSwitch?: () => void
  session: BackofficeShellSession
}) {
  const roles = session.roles
  return (
    <div className="mt-auto flex flex-col gap-2.5 border-t border-border pt-4">
      <a
        aria-label={`Organisasi aktif: ${session.tenantName}. Ganti organisasi`}
        className={`flex min-w-0 items-center justify-between gap-2 rounded-[8px] bg-canvas px-2.5 py-2 text-[13px] ${focusRing}`}
        href="/hari-ini?organisasi=pilih"
        onClick={(event) => {
          if (
            !onOrganizationSwitch ||
            event.metaKey ||
            event.altKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.button !== 0
          )
            return
          event.preventDefault()
          onOrganizationSwitch()
        }}
      >
        <span className="flex min-w-0 flex-col">
          <span className="text-[10px] font-medium leading-tight text-muted-foreground">
            Organisasi aktif
          </span>
          <span className="truncate font-semibold leading-tight text-foreground">
            {session.tenantName}
          </span>
        </span>
        <span className="shrink-0 text-[11px] text-primary">Ganti</span>
      </a>
      <div className="flex min-w-0 items-center gap-2.5 px-1">
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-chart-1 to-chart-2 text-[12px] font-semibold text-white"
        >
          {initials(session.userName || roleLabel(roles))}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="truncate text-[13px] font-semibold leading-tight text-foreground">
            {session.userName}
          </p>
          <p className="truncate text-[11px] leading-tight text-muted-foreground">
            {roleLabel(roles)}
          </p>
        </div>
      </div>
      <Button
        className={cn("w-full justify-start")}
        disabled={busy || !onLogout}
        onClick={onLogout}
        variant="outline"
      >
        <LogOut aria-hidden="true" data-icon="inline-start" />
        {busy ? "Keluar dari akun…" : "Keluar dari akun"}
      </Button>
      {error ? (
        <p className="text-caption text-danger-strong" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
