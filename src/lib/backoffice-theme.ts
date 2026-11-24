/**
 * The Nexus theme (DESIGN.md) applies to management surfaces only. Employee,
 * kiosk, sign-in and public pages keep the default :root tokens.
 */
export const BACKOFFICE_THEME = "nexus"

const BACKOFFICE_PREFIXES = [
  "/reports",
  "/scheduling",
  "/approvals",
  "/access",
  "/settings",
  "/workspace",
  "/ui-kit",
  "/dev-backoffice-preview",
  "/dev-backoffice-jadwal",
  "/dev-scheduling-preview",
] as const

export function isBackofficePath(pathname: string): boolean {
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
