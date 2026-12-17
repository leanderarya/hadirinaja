import { useLayoutEffect, useSyncExternalStore } from "react"

/**
 * The Nexus theme (DESIGN.md) applies to management surfaces only. Employee,
 * kiosk, sign-in and public pages keep the default :root tokens.
 */
export const BACKOFFICE_THEME = "nexus"

const BACKOFFICE_PREFIXES = [
  "/hari-ini",
  "/jadwal",
  "/perlu-ditindak",
  "/rekap",
  "/karyawan",
  "/outlet",
  "/lainnya",
  "/reports",
  "/scheduling",
  "/approvals",
  "/access",
  "/settings",
  "/workspace",
  "/ui-kit",
  "/dev-scheduling-preview",
] as const

/** Every DEV backoffice preview route (`/dev-backoffice-<module>`) is Nexus. */
const DEV_BACKOFFICE_ROUTE_PREFIX = "/dev-backoffice-"

export function isBackofficePath(pathname: string): boolean {
  if (
    pathname.startsWith(DEV_BACKOFFICE_ROUTE_PREFIX) &&
    pathname.length > DEV_BACKOFFICE_ROUTE_PREFIX.length
  ) {
    return true
  }
  return BACKOFFICE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  )
}

export function themeForPath(
  pathname: string
): typeof BACKOFFICE_THEME | undefined {
  return isBackofficePath(pathname) ? BACKOFFICE_THEME : undefined
}

/** The UI kit can preview the default (employee) theme with `?theme=default`. */
export const UI_KIT_DEFAULT_THEME = "default"

export function themeForLocation(
  pathname: string,
  requestedTheme: unknown
): typeof BACKOFFICE_THEME | undefined {
  if (pathname === "/ui-kit" && requestedTheme === UI_KIT_DEFAULT_THEME) {
    return undefined
  }
  return themeForPath(pathname)
}

/*
 * Some paths are shared: employees open /scheduling inside EmployeeShell. The
 * employee shell claims the default theme while mounted, and the root route
 * honours the claim over the path.
 */
let defaultThemeClaims = 0
const claimListeners = new Set<() => void>()

function emitClaimChange() {
  for (const listener of claimListeners) listener()
}

export function claimDefaultTheme(): () => void {
  defaultThemeClaims += 1
  emitClaimChange()
  let released = false
  return () => {
    if (released) return
    released = true
    defaultThemeClaims -= 1
    emitClaimChange()
  }
}

export function isDefaultThemeClaimed(): boolean {
  return defaultThemeClaims > 0
}

function subscribeToClaims(listener: () => void) {
  claimListeners.add(listener)
  return () => {
    claimListeners.delete(listener)
  }
}

export function useDefaultThemeClaimed(): boolean {
  return useSyncExternalStore(
    subscribeToClaims,
    isDefaultThemeClaimed,
    () => false
  )
}

/** Keeps the employee (default) theme while the calling shell is mounted. */
export function useEmployeeThemeScope(enabled = true) {
  // Layout effect so the switch happens before paint, without a Nexus flash.
  useLayoutEffect(() => (enabled ? claimDefaultTheme() : undefined), [enabled])
}
