import type { CaseType, Stage } from "./-types"

export const STAGES: { id: Stage; label: string }[] = [
  { id: "decision", label: "Perlu keputusan" },
  { id: "finalization", label: "Menunggu penetapan" },
  { id: "history", label: "Riwayat" },
]

export const CASE_TYPES: CaseType[] = [
  "correction",
  "leave",
  "missing",
  "conflict",
  "overtime",
]

export type UrlState = {
  stage: Stage
  type: CaseType | "all"
  outlet: string
  q: string
  caseId: string
}

const DEFAULTS: UrlState = {
  stage: "decision",
  type: "all",
  outlet: "all",
  q: "",
  caseId: "",
}

export function readUrlState(): UrlState {
  if (typeof window === "undefined") return DEFAULTS
  const params = new URLSearchParams(window.location.search)
  const stageValue = params.get("stage")
  const typeValue = params.get("type")
  return {
    stage: STAGES.some(({ id }) => id === stageValue)
      ? (stageValue as Stage)
      : DEFAULTS.stage,
    type: CASE_TYPES.includes(typeValue as CaseType)
      ? (typeValue as CaseType)
      : "all",
    outlet: params.get("outlet") ?? DEFAULTS.outlet,
    q: params.get("q") ?? DEFAULTS.q,
    caseId: params.get("case") ?? DEFAULTS.caseId,
  }
}

const SEARCH_KEYS = [
  ["stage", "stage"],
  ["type", "type"],
  ["outlet", "outlet"],
  ["q", "q"],
  ["case", "caseId"],
] as const

export function writeUrlState(state: UrlState, replace = false) {
  const url = new URL(window.location.href)
  for (const [key, stateKey] of SEARCH_KEYS) {
    const value = state[stateKey]
    const defaultValue = key === "stage" ? "decision" : "all"
    if (value && value !== defaultValue) url.searchParams.set(key, value)
    else url.searchParams.delete(key)
  }
  window.history[replace ? "replaceState" : "pushState"]({}, "", url)
}
