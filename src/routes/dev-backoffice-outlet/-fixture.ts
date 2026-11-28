import { policyToday } from "@/lib/policy-editor"
import { ORGANIZATION_DEFAULTS } from "../outlet/-rules"
import type {
  Outlet,
  Overrides,
  PolicyChange,
  Rules,
  Scope,
} from "../outlet/-types"

/** Fixed clock for the offline preview: 26 Nov 2026, 10.00 WIB. */
export const NOW = new Date("2026-11-26T10:00:00+07:00")
export const TODAY = "2026-11-26"
export const TOMORROW = "2026-11-27"

/**
 * `usesSchedules=false`: this tenant has no work schedules, so lateness rules
 * are hidden (unused features don't appear).
 */
export const ORGANIZATION = { name: "Organisasi Contoh", usesSchedules: false }
export const CURRENT_ACTOR = "Pemilik Contoh"

export const DEFAULT_RULES: Rules = ORGANIZATION_DEFAULTS

/** Deterministic spread of distances so the consequence preview has texture. */
function spread(count: number, near: number, far: number, seed: number) {
  return Array.from({ length: count }, (_, index) => {
    const t = ((index * 37 + seed * 11) % 100) / 100
    return Math.round(near + (far - near) * t * t)
  })
}

export const OUTLETS: Outlet[] = [
  {
    id: "utara",
    name: "Outlet Utara",
    address: "Jl. Contoh Raya No. 12, Semarang",
    latitude: -6.9667,
    longitude: 110.4167,
    employeeCount: 8,
    checkInDistances: [12, 18, 22, 31, 38, 44, 58, 71],
  },
  {
    id: "selatan",
    name: "Outlet Selatan",
    address: "Jl. Contoh Selatan No. 4, Semarang",
    latitude: -7.0051,
    longitude: 110.4381,
    employeeCount: 6,
    checkInDistances: spread(6, 10, 140, 2),
  },
  {
    id: "timur",
    name: "Outlet Timur",
    address: "Ruko Contoh Blok B-7, Demak",
    latitude: -6.8941,
    longitude: 110.6388,
    employeeCount: 5,
    checkInDistances: spread(5, 15, 120, 5),
  },
  {
    id: "barat",
    name: "Outlet Barat",
    address: "Pasar Contoh Los 3, Kendal",
    latitude: -6.9205,
    longitude: 110.2001,
    employeeCount: 3,
    checkInDistances: spread(3, 20, 90, 7),
  },
]

export const SUPERVISOR_OUTLET_IDS = ["utara"]

export const CHANGES: PolicyChange[] = [
  {
    id: "org-1",
    scope: "org",
    effectiveFrom: "2026-09-01",
    actor: "Pemilik Contoh",
    reason: "Aturan awal organisasi",
    values: {
      radiusMeters: 100,
      photoRequired: true,
      forgotCheckoutHours: 16,
      lateToleranceMinutes: 5,
    },
  },
  {
    id: "utara-1",
    scope: "utara",
    effectiveFrom: "2026-10-01",
    actor: "Pemilik Contoh",
    reason: "Outlet di dalam mal, sinyal GPS akurat",
    values: { radiusMeters: 50 },
  },
  {
    id: "timur-2",
    scope: "timur",
    effectiveFrom: "2026-11-02",
    actor: "Pemilik Contoh",
    reason: "Shift malam sampai pagi",
    values: { forgotCheckoutHours: 12 },
  },
]

export function outletName(id: Scope, outlets: Outlet[] = OUTLETS) {
  return id === "org"
    ? "Aturan organisasi"
    : (outlets.find((outlet) => outlet.id === id)?.name ?? id)
}

/** The preview's fixed "today"; the production page uses `policyToday()`. */
export function previewToday() {
  return policyToday(NOW)
}

export type PreviewDraft = Overrides

export {
  clampRadius,
  effectiveRules,
  formatDate,
  formatShortDate,
  orgRules,
  outsideCount,
  overridesOn,
  ruleSummary,
  scheduledChange,
  whenLabel,
} from "../outlet/-rules"
