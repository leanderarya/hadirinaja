import { KPI_TABS, ROLE_LABELS } from "./-fixture"
import type { ListFilters } from "./-list"
import type { KpiTab, Role } from "./-types"

export type UrlState = ListFilters & { tab: KpiTab; id: string }

export const DEFAULT_URL: UrlState = {
  tab: "active",
  q: "",
  outlet: "all",
  role: "all",
  id: "",
}

export function readUrlState(): UrlState {
  if (typeof window === "undefined") return DEFAULT_URL
  const params = new URLSearchParams(window.location.search)
  const tab = params.get("tab")
  const role = params.get("role")
  return {
    tab: KPI_TABS.some(({ id }) => id === tab) ? (tab as KpiTab) : "active",
    q: params.get("q") ?? "",
    outlet: params.get("outlet") ?? "all",
    role: role && role in ROLE_LABELS ? (role as Role) : "all",
    id: params.get("id") ?? "",
  }
}

export function writeUrlState(state: UrlState, replace: boolean) {
  const url = new URL(window.location.href)
  for (const key of Object.keys(DEFAULT_URL) as (keyof UrlState)[]) {
    const value = state[key]
    if (value && value !== DEFAULT_URL[key]) url.searchParams.set(key, value)
    else url.searchParams.delete(key)
  }
  window.history[replace ? "replaceState" : "pushState"]({}, "", url)
}
