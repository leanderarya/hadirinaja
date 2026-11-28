import { Dialog } from "@base-ui/react/dialog"
import { Link } from "@tanstack/react-router"
import {
  ArrowLeft,
  Building2,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  LogOut,
  Menu,
  X,
} from "lucide-react"
import { useEffect, useState } from "react"
import { LogoIcon } from "@/components/logo"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import { useSidebar } from "@/components/ui/sidebar"
import { apiRequest } from "@/lib/api"
import { getAuthRecoveryPath } from "@/lib/auth-navigation"
import {
  getActiveManagementDestination,
  getManagementNavigation,
  type ManagementNavigationContext,
  type ManagementNavigationItem,
  type ManagementPage,
} from "@/lib/management-navigation"
import { cn } from "@/lib/utils"

export type OwnerMobilePage =
  | "overview"
  | "team"
  | "schedule"
  | "requests"
  | "attendance"
  | "employees"
  | "outlet"
  | "settings"
// Nexus nav item (DESIGN.md §5): 36px, 13px medium, 8px radius.
const navLink =
  "flex min-h-9 w-full min-w-0 items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium leading-tight text-muted-foreground transition-colors duration-150 ease-out hover:bg-surface-wash hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&_svg]:size-4 [&_svg]:shrink-0"
const navLinkActive =
  "bg-canvas text-foreground hover:bg-canvas [&>svg:first-child]:text-primary"

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return (
    parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  )
}

function useLogout() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function logout() {
    if (busy) return
    setBusy(true)
    setError("")
    try {
      await apiRequest("/auth/logout", { method: "POST" })
      window.location.assign("/login")
    } catch (caught) {
      const recovery = getAuthRecoveryPath(caught)
      if (recovery) window.location.assign(recovery)
      else
        setError(
          "Belum berhasil keluar dari akun. Periksa koneksi, lalu coba lagi."
        )
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, logout }
}

function roleLabel(roles: readonly string[]) {
  const labels: Record<string, string> = {
    owner: "Owner",
    supervisor: "Supervisor",
    employee: "Karyawan",
  }
  return roles.map((role) => labels[role] ?? role).join(" · ")
}

function NavigationBrand() {
  return (
    <div className="flex items-center gap-2.5 px-2 pt-1 pb-2">
      <LogoIcon className="size-[26px] shrink-0 rounded-[7px]" />
      <p className="text-[19px] font-bold leading-none tracking-tight text-foreground">
        HadirinAja
      </p>
    </div>
  )
}

export function OrganizationSwitcher({ tenantName }: { tenantName: string }) {
  return (
    <a
      href="/select-tenant"
      aria-label={`Organisasi aktif: ${tenantName}. Ganti organisasi`}
      className="flex min-w-0 items-center justify-between gap-2.5 rounded-[10px] bg-canvas p-2 transition-colors duration-150 ease-out hover:bg-[#eceef3] focus-visible:outline-2 focus-visible:outline-primary"
      data-pen-origin="Dl2p0"
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-chart-4 text-white">
          <Building2 aria-hidden="true" className="size-4" />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-[10px] font-medium leading-tight text-muted-foreground">
            Organisasi aktif
          </span>
          <span className="truncate text-[13px] font-semibold leading-tight text-foreground">
            {tenantName}
          </span>
        </span>
      </span>
      <ChevronsUpDown
        aria-hidden="true"
        className="size-3.5 shrink-0 text-muted-foreground"
      />
    </a>
  )
}

function NavigationLinks({
  activePage,
  activeDestination,
  currentHash,
  context,
  onNavigate,
  initialSection,
  preview = false,
}: {
  activePage: ManagementPage
  activeDestination: string
  currentHash: string
  context: ManagementNavigationContext
  onNavigate?: () => void
  initialSection?: string
  preview?: boolean
}) {
  const [expanded, setExpanded] = useState<string | null>(
    initialSection ??
      (["reporting", "settings"].includes(activeDestination)
        ? activeDestination === "settings"
          ? null
          : activeDestination
        : null)
  )
  const { busy, error, logout } = useLogout()
  const items = getManagementNavigation(context.roles, context.kioskEnabled)
  const groups = context.roles.includes("owner")
    ? [
        { label: "Pantau", items: items.slice(0, 1) },
        { label: "Operasional", items: items.slice(1, 5) },
        { label: "Organisasi dan sistem", items: items.slice(5) },
      ]
    : [
        { label: "Pantau", items: items.slice(0, 1) },
        { label: "Operasional", items: items.slice(1, 4) },
        { label: "Data dan sistem", items: items.slice(4) },
      ]
  useEffect(() => {
    if (initialSection) setExpanded(initialSection)
    else if (activeDestination === "reporting") setExpanded(activeDestination)
  }, [initialSection, activeDestination])

  const renderItem = (item: ManagementNavigationItem, child = false) => {
    const Icon = item.icon
    const selected = child
      ? activePage === item.id ||
        (currentHash === `#${item.id}` && activeDestination === "settings")
      : activeDestination === item.id
    const content = (
      <>
        <Icon aria-hidden="true" />
        <span className="min-w-0 flex-1 break-words text-start">
          {item.label}
        </span>
      </>
    )
    if (item.children) {
      const open = expanded === item.id
      return (
        <div key={item.id}>
          {item.href ? (
            <div className="flex min-w-0 items-center">
              <a
                href={item.href}
                onClick={onNavigate}
                aria-current={selected ? "page" : undefined}
                className={cn(navLink, selected && navLinkActive)}
              >
                {content}
              </a>
              <button
                type="button"
                aria-label={`Submenu ${item.label}`}
                aria-expanded={open}
                onClick={() => setExpanded(open ? null : item.id)}
                className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 ease-out hover:bg-surface-wash hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
              >
                {open ? (
                  <ChevronDown aria-hidden="true" size={14} />
                ) : (
                  <ChevronRight aria-hidden="true" size={14} />
                )}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={cn(navLink, selected && navLinkActive)}
              aria-expanded={open}
              onClick={() => setExpanded(open ? null : item.id)}
            >
              {content}
              {open ? (
                <ChevronDown aria-hidden="true" />
              ) : (
                <ChevronRight aria-hidden="true" />
              )}
            </button>
          )}
          {open ? (
            <div className="ms-[18px] flex flex-col gap-0.5 border-s border-border ps-2 pt-0.5">
              {item.children.map((entry) => renderItem(entry, true))}
            </div>
          ) : null}
        </div>
      )
    }
    return (
      <a
        key={item.id}
        href={item.href}
        onClick={onNavigate}
        aria-current={selected ? "page" : undefined}
        className={cn(navLink, selected && navLinkActive)}
      >
        {content}
      </a>
    )
  }
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-4">
        <NavigationBrand />
        <nav aria-label="Navigasi manajemen" className="flex flex-col gap-5">
          {groups.map((group) => (
            <div key={group.label} className="flex flex-col gap-1">
              <p className="mb-1 px-2.5 text-[10px] font-semibold uppercase leading-tight tracking-[0.06em] text-muted-foreground">
                {group.label}
              </p>
              {group.items.map((item) => renderItem(item))}
            </div>
          ))}
        </nav>
      </div>
      <div className="flex shrink-0 flex-col gap-2.5 border-t border-border bg-surface p-4">
        <OrganizationSwitcher tenantName={context.tenantName} />
        <div className="flex min-w-0 items-center gap-2.5 px-1">
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-chart-1 to-chart-2 text-[12px] font-semibold text-white"
          >
            {initials(context.userName ?? roleLabel(context.roles))}
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            {context.userName ? (
              <p className="truncate text-[13px] font-semibold leading-tight text-foreground">
                {context.userName}
              </p>
            ) : null}
            <p className="truncate text-[11px] leading-tight text-muted-foreground">
              {roleLabel(context.roles)}
            </p>
          </div>
        </div>
        <Button
          className="w-full"
          disabled={busy}
          onClick={() => {
            if (!preview) void logout()
          }}
          variant="outline"
        >
          <LogOut aria-hidden="true" data-icon="inline-start" />
          {busy ? "Keluar dari akun…" : "Keluar dari akun"}
        </Button>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </div>
  )
}

export function OwnerMobileNavigation({
  active,
  roles = ["owner"],
  preview = false,
}: {
  active: OwnerMobilePage | null
  roles?: readonly string[]
  preview?: boolean
}) {
  return (
    <nav
      aria-label="Shortcut manajemen"
      data-dashboard3-management-shell
      data-pen-origin="F93YV"
      data-r2c-owner-dock={!preview || undefined}
      className={cn(
        "flex h-20 w-full items-center rounded-t-xl border border-border bg-surface p-2",
        preview
          ? "relative"
          : "fixed inset-x-0 bottom-0 z-40 h-[calc(80px+env(safe-area-inset-bottom))] pb-[calc(8px+env(safe-area-inset-bottom))] md:hidden"
      )}
    >
      {getManagementNavigation(roles)
        .slice(0, roles.includes("owner") ? 6 : 4)
        .map((item) => {
          const Icon = item.icon
          const selected = active === item.id
          return (
            <a
              href={item.href}
              key={item.id}
              aria-current={selected ? "page" : undefined}
              className="flex h-[60px] min-w-0 flex-1 flex-col items-center justify-start gap-1 rounded-md focus-visible:outline-2 focus-visible:outline-primary"
            >
              <span
                className={cn(
                  "flex h-[30px] w-[34px] items-center justify-center rounded-md",
                  selected ? "bg-canvas text-primary" : "text-muted-foreground"
                )}
              >
                <Icon aria-hidden="true" size={18} />
              </span>
              <span
                className={cn(
                  "break-words text-center text-[10px] font-medium leading-tight text-muted-foreground",
                  selected && "font-semibold text-foreground"
                )}
              >
                {item.label}
              </span>
            </a>
          )
        })}
    </nav>
  )
}

export function ManagementTopbar({
  context,
  onLogout,
  busy: externalBusy = false,
  settingsBack = false,
}: {
  context?: ManagementNavigationContext | null
  onLogout?: () => void
  busy?: boolean
  settingsBack?: boolean
}) {
  const { openMobile, setOpenMobile } = useSidebar()
  const { busy, error, logout } = useLogout()
  const manager = Boolean(
    context?.roles.some((role) => role === "owner" || role === "supervisor")
  )
  const userName = context?.userName
  return (
    <header
      data-pen-origin="wJiZF"
      data-dashboard3-management-shell
      className="r2c-management-topbar sticky top-0 z-30 flex h-16 min-w-0 shrink-0 flex-nowrap items-center justify-between gap-4 border-b border-border bg-surface px-4 sm:px-6"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Button
          variant="outline"
          size="icon"
          className="hidden md:inline-flex xl:hidden"
          aria-label="Buka menu lengkap"
          aria-haspopup="dialog"
          aria-expanded={openMobile}
          disabled={!manager}
          onClick={() => setOpenMobile(true)}
        >
          <Menu aria-hidden="true" />
        </Button>
        {settingsBack ? (
          <Link
            to="/settings"
            aria-label="Kembali ke Pengaturan"
            title="Kembali ke Pengaturan"
            className={buttonVariants({ variant: "ghost", size: "icon" })}
          >
            <ArrowLeft aria-hidden="true" />
          </Link>
        ) : null}
        <span className="min-w-0 truncate text-[15px] font-bold tracking-tight text-foreground xl:hidden">
          HadirinAja
        </span>
        {context?.tenantName ? (
          <span className="hidden min-w-0 items-center gap-2 text-[13px] text-muted-foreground xl:flex">
            <Building2 aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{context.tenantName}</span>
          </span>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <Button
          variant="outline"
          className="md:hidden"
          disabled={!manager}
          aria-haspopup="dialog"
          aria-expanded={openMobile}
          onClick={() => setOpenMobile(true)}
        >
          <Menu aria-hidden="true" data-icon="inline-start" />
          Menu
        </Button>
        {/* From xl the sidebar carries the organization switch and logout. */}
        <Button
          variant="ghost"
          className="hidden md:inline-flex xl:hidden"
          render={<a href="/select-tenant" />}
        >
          Ganti organisasi
          <ChevronDown aria-hidden="true" data-icon="inline-end" />
        </Button>
        <Button
          variant="ghost"
          className="hidden md:inline-flex xl:hidden"
          disabled={busy || externalBusy}
          onClick={onLogout ?? (() => void logout())}
        >
          Keluar dari akun
        </Button>
        {userName ? (
          <>
            <div
              aria-hidden="true"
              className="mx-1 hidden h-5 w-px bg-border md:block xl:hidden"
            />
            <div className="hidden items-center gap-2.5 md:flex">
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-chart-1 to-chart-2 text-[12px] font-semibold text-white"
              >
                {initials(userName)}
              </span>
              <div className="hidden min-w-0 flex-col lg:flex">
                <p className="truncate text-[13px] font-semibold leading-tight text-foreground">
                  {userName}
                </p>
                <p className="truncate text-[11px] leading-tight text-muted-foreground">
                  {roleLabel(context?.roles ?? [])}
                </p>
              </div>
            </div>
          </>
        ) : null}
      </div>
      {error ? (
        <span role="alert" className="text-caption text-danger-strong">
          {error}
        </span>
      ) : null}
    </header>
  )
}

export function ManagementSidebar({
  activePage,
  context,
  preview = false,
}: {
  activePage: ManagementPage
  context?: ManagementNavigationContext | null
  preview?: boolean
}) {
  const { openMobile, setOpenMobile } = useSidebar()
  const [hash, setHash] = useState("")
  const [menuSection, setMenuSection] = useState<string>()
  useEffect(() => {
    const update = () => setHash(window.location.hash)
    update()
    window.addEventListener("hashchange", update)
    return () => window.removeEventListener("hashchange", update)
  }, [])
  if (!context || !getManagementNavigation(context.roles).length) return null
  const active = getActiveManagementDestination(activePage, hash, context.roles)
  const body = (onNavigate?: () => void) => (
    <NavigationLinks
      activePage={activePage}
      activeDestination={active}
      currentHash={hash}
      context={context}
      initialSection={menuSection}
      preview={preview}
      onNavigate={onNavigate}
    />
  )
  if (preview)
    return (
      <aside
        data-dashboard3-management-shell
        className="h-[min(720px,calc(100vh-8rem))] min-h-0 w-[240px] border-e border-border bg-surface"
      >
        {body()}
      </aside>
    )
  return (
    <>
      <div
        className="hidden w-[100px] shrink-0 lg:block xl:w-[240px]"
        aria-hidden="true"
      />
      <aside
        data-r2c-sidebar
        data-dashboard3-management-shell
        data-pen-origin="KPrbP"
        className="fixed inset-y-0 start-0 z-40 hidden w-[240px] flex-col overflow-hidden border-e border-border bg-surface xl:flex"
      >
        <div className="min-h-0 flex-1">{body()}</div>
      </aside>
      <nav
        data-r2c-rail
        data-pen-origin="u2s8MD"
        aria-label="Navigasi manajemen ringkas"
        className="fixed inset-y-0 start-0 z-40 hidden w-[100px] flex-col items-center gap-1 overflow-y-auto border-e border-border bg-surface px-2 py-4 lg:flex xl:hidden"
      >
        <LogoIcon className="mb-3 size-[26px] shrink-0 rounded-[7px]" />
        {getManagementNavigation(context.roles, context.kioskEnabled).map(
          (item) => {
            const Icon = item.icon
            const classes = cn(
              "flex min-h-14 w-full shrink-0 flex-col items-center gap-1 rounded-md px-0 py-2 text-muted-foreground transition-colors duration-150 ease-out hover:bg-surface-wash hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary",
              active === item.id &&
                "bg-canvas text-foreground [&>svg]:text-primary"
            )
            const content = (
              <>
                <Icon aria-hidden="true" size={16} />
                <span className="text-[10px] font-medium leading-tight text-inherit">
                  {item.label}
                </span>
              </>
            )
            return item.href ? (
              <a
                key={item.id}
                href={item.href}
                className={classes}
                aria-current={active === item.id ? "page" : undefined}
              >
                {content}
              </a>
            ) : (
              <button
                key={item.id}
                type="button"
                className={classes}
                aria-haspopup="dialog"
                onClick={() => {
                  setMenuSection(item.id)
                  setOpenMobile(true)
                }}
              >
                {content}
              </button>
            )
          }
        )}
        <button
          type="button"
          className="flex min-h-14 w-full shrink-0 flex-col items-center gap-1 rounded-md py-2 text-muted-foreground transition-colors duration-150 ease-out hover:bg-surface-wash hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
          aria-haspopup="dialog"
          onClick={() => {
            setMenuSection(undefined)
            setOpenMobile(true)
          }}
        >
          <Menu aria-hidden="true" size={16} />
          <span className="text-[10px] font-medium leading-tight">
            Menu lengkap
          </span>
        </button>
      </nav>
      <Dialog.Root open={openMobile} onOpenChange={setOpenMobile}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-[var(--owner-drawer-scrim)]" />
          <Dialog.Popup
            data-pen-origin="YI0zC"
            className="fixed inset-y-0 start-0 z-50 flex w-full max-w-[320px] flex-col overflow-hidden border-e border-border bg-surface text-foreground shadow-[var(--shadow-overlay)] outline-none"
          >
            <div className="flex h-16 shrink-0 items-center gap-3 border-b border-border px-4">
              <Dialog.Title className="flex-1 text-lead">
                Menu lengkap
              </Dialog.Title>
              <Dialog.Close render={<Button size="sm" variant="outline" />}>
                <X aria-hidden="true" data-icon="inline-start" />
                Tutup
              </Dialog.Close>
              <Dialog.Description className="sr-only">
                Navigasi dan tindakan mengikuti hak akses organisasi aktif.
              </Dialog.Description>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
              {body(() => setOpenMobile(false))}
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
      <OwnerMobileNavigation
        active={active as OwnerMobilePage}
        roles={context.roles}
      />
    </>
  )
}
