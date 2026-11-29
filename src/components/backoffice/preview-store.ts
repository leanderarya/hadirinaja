export type PreviewCorrectionKind = "close" | "record" | "adjust"
export type PreviewEvidenceType = "check_in" | "check_out"

export type PreviewCorrection = {
  id: string
  employee: string
  employeeId: string
  outletId: string
  outlet: string
  date: string
  sessionDate: string
  correctionKind: PreviewCorrectionKind
  recordedIn: string
  recordedOut: string
  recordedEvidence: PreviewEvidenceType[]
  proposedIn: string
  proposedOut: string
  proposedOutNextDay?: boolean
  reason: string
  requestedBy: "supervisor"
  status: "pending" | "approved" | "rejected"
  finalized: boolean
  decisionNote?: string
  finalizationNote?: string
}

export type PreviewEmailChangeLink = {
  token: string
  employeeId: string
  employeeName: string
  currentEmail: string
  outletId: string
  outletName: string
  expiresAt: string
  status: "active" | "revoked" | "used"
  updatedEmail?: string
  usedAt?: string
}

export type PreviewActivityEventType =
  | "owner-correction"
  | "email-link-created"
  | "email-link-revoked"
  | "employee-email-changed"

export type PreviewActivityEvent = {
  id: string
  type: PreviewActivityEventType
  occurredAt: string
  actorName: string
  employeeId: string
  employeeName: string
  outletId: string
  outletName: string
  reason?: string
  date?: string
  changes?: { field: string; before: string; after: string }[]
}

const CORRECTIONS_STORAGE_KEY = "hadirinaja:backoffice-preview-corrections:v1"
const EMAIL_CHANGE_LINKS_STORAGE_KEY =
  "hadirinaja:backoffice-preview-email-change-links:v1"
const ACTIVITY_STORAGE_KEY = "hadirinaja:backoffice-preview-activity:v1"

function isPreviewCorrection(value: unknown): value is PreviewCorrection {
  if (typeof value !== "object" || value === null) return false
  const correction = value as Partial<PreviewCorrection>
  return (
    typeof correction.id === "string" &&
    typeof correction.employee === "string" &&
    typeof correction.employeeId === "string" &&
    typeof correction.outletId === "string" &&
    typeof correction.outlet === "string" &&
    typeof correction.date === "string" &&
    typeof correction.sessionDate === "string" &&
    ["close", "record", "adjust"].includes(correction.correctionKind ?? "") &&
    typeof correction.recordedIn === "string" &&
    typeof correction.recordedOut === "string" &&
    Array.isArray(correction.recordedEvidence) &&
    correction.recordedEvidence.every((evidence) =>
      ["check_in", "check_out"].includes(evidence)
    ) &&
    typeof correction.proposedIn === "string" &&
    typeof correction.proposedOut === "string" &&
    (correction.proposedOutNextDay === undefined ||
      typeof correction.proposedOutNextDay === "boolean") &&
    typeof correction.reason === "string" &&
    correction.requestedBy === "supervisor" &&
    ["pending", "approved", "rejected"].includes(correction.status ?? "") &&
    typeof correction.finalized === "boolean" &&
    (correction.decisionNote === undefined ||
      typeof correction.decisionNote === "string") &&
    (correction.finalizationNote === undefined ||
      typeof correction.finalizationNote === "string")
  )
}

function isPreviewEmailChangeLink(
  value: unknown
): value is PreviewEmailChangeLink {
  if (typeof value !== "object" || value === null) return false
  const link = value as Partial<PreviewEmailChangeLink>
  return (
    typeof link.token === "string" &&
    /^[a-f0-9]{64}$/.test(link.token) &&
    typeof link.employeeId === "string" &&
    typeof link.employeeName === "string" &&
    typeof link.currentEmail === "string" &&
    typeof link.outletId === "string" &&
    typeof link.outletName === "string" &&
    typeof link.expiresAt === "string" &&
    ["active", "revoked", "used"].includes(link.status ?? "") &&
    (link.updatedEmail === undefined ||
      typeof link.updatedEmail === "string") &&
    (link.status !== "used" || typeof link.updatedEmail === "string") &&
    (link.usedAt === undefined || typeof link.usedAt === "string")
  )
}

function isPreviewActivityEvent(value: unknown): value is PreviewActivityEvent {
  if (typeof value !== "object" || value === null) return false
  const event = value as Partial<PreviewActivityEvent>
  return (
    typeof event.id === "string" &&
    [
      "owner-correction",
      "email-link-created",
      "email-link-revoked",
      "employee-email-changed",
    ].includes(event.type ?? "") &&
    typeof event.occurredAt === "string" &&
    typeof event.actorName === "string" &&
    typeof event.employeeId === "string" &&
    typeof event.employeeName === "string" &&
    typeof event.outletId === "string" &&
    typeof event.outletName === "string" &&
    (event.reason === undefined || typeof event.reason === "string") &&
    (event.date === undefined || typeof event.date === "string") &&
    (event.changes === undefined ||
      (Array.isArray(event.changes) &&
        event.changes.every(
          (change) =>
            typeof change.field === "string" &&
            typeof change.before === "string" &&
            typeof change.after === "string"
        )))
  )
}

function readSnapshot<T>(
  key: string,
  isValue: (value: unknown) => value is T,
  storage: "sessionStorage" | "localStorage" = "sessionStorage"
): readonly T[] {
  if (typeof window === "undefined") return []
  try {
    const saved = window[storage].getItem(key)
    if (!saved) return []
    const parsed: unknown = JSON.parse(saved)
    return Array.isArray(parsed) ? parsed.filter(isValue) : []
  } catch {
    return []
  }
}

let snapshot = readSnapshot(CORRECTIONS_STORAGE_KEY, isPreviewCorrection)
let emailChangeLinks = readSnapshot(
  EMAIL_CHANGE_LINKS_STORAGE_KEY,
  isPreviewEmailChangeLink,
  "localStorage"
)
let activityEvents = readSnapshot(
  ACTIVITY_STORAGE_KEY,
  isPreviewActivityEvent,
  "localStorage"
)
const listeners = new Set<() => void>()

function refreshSharedStorage(event: StorageEvent) {
  if (event.key === EMAIL_CHANGE_LINKS_STORAGE_KEY) {
    emailChangeLinks = readSnapshot(
      EMAIL_CHANGE_LINKS_STORAGE_KEY,
      isPreviewEmailChangeLink,
      "localStorage"
    )
  } else if (event.key === ACTIVITY_STORAGE_KEY) {
    activityEvents = readSnapshot(
      ACTIVITY_STORAGE_KEY,
      isPreviewActivityEvent,
      "localStorage"
    )
  } else {
    return
  }
  for (const listener of listeners) listener()
}

if (typeof window !== "undefined")
  window.addEventListener("storage", refreshSharedStorage)

export function previewCorrectionId(employeeId: string, date: string) {
  return `rekap-${employeeId}-${date}`
}

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getSnapshot(): readonly PreviewCorrection[] {
  return snapshot
}

export function getEmailChangeLinks(): readonly PreviewEmailChangeLink[] {
  return emailChangeLinks
}

export function getEmailChangeLink(token: string) {
  return emailChangeLinks.find((link) => link.token === token)
}

export function getEmployeeEmailChangeLink(employeeId: string) {
  return [...emailChangeLinks]
    .reverse()
    .find((link) => link.employeeId === employeeId)
}

export function getActiveEmailChangeLink(employeeId: string) {
  return [...emailChangeLinks]
    .reverse()
    .find((link) => link.employeeId === employeeId && link.status === "active")
}

export function getPreviewEmployeeEmail(employeeId: string) {
  const link = getEmployeeEmailChangeLink(employeeId)
  if (!link) return undefined
  return link.status === "used"
    ? (link.updatedEmail ?? link.currentEmail)
    : link.currentEmail
}

export function getActivityEvents(): readonly PreviewActivityEvent[] {
  return activityEvents
}

function publish(next: readonly PreviewCorrection[]) {
  snapshot = next
  try {
    if (typeof window !== "undefined")
      window.sessionStorage.setItem(
        CORRECTIONS_STORAGE_KEY,
        JSON.stringify(snapshot)
      )
  } catch {
    // Keep fixture previews usable if session storage is unavailable.
  }
  for (const listener of listeners) listener()
}

function publishEmailChangeLinks(next: readonly PreviewEmailChangeLink[]) {
  emailChangeLinks = next
  try {
    if (typeof window !== "undefined")
      window.localStorage.setItem(
        EMAIL_CHANGE_LINKS_STORAGE_KEY,
        JSON.stringify(emailChangeLinks)
      )
  } catch {
    // Keep fixture previews usable if local storage is unavailable.
  }
  for (const listener of listeners) listener()
}

function publishActivity(next: readonly PreviewActivityEvent[]) {
  activityEvents = next
  try {
    if (typeof window !== "undefined")
      window.localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Keep fixture previews usable if local storage is unavailable.
  }
  for (const listener of listeners) listener()
}

export function upsertPreviewCorrection(correction: PreviewCorrection) {
  publish([...snapshot.filter(({ id }) => id !== correction.id), correction])
}

export function updatePreviewCorrection(
  id: string,
  changes: Partial<PreviewCorrection>
) {
  const current = snapshot.find((correction) => correction.id === id)
  if (!current) return
  publish(
    snapshot.map((correction) =>
      correction.id === id ? { ...correction, ...changes } : correction
    )
  )
}

export function removePreviewCorrection(id: string) {
  const next = snapshot.filter((correction) => correction.id !== id)
  if (next.length !== snapshot.length) publish(next)
}

export function upsertEmailChangeLink(link: PreviewEmailChangeLink) {
  const revoked = emailChangeLinks.filter(
    (existing) =>
      existing.employeeId === link.employeeId &&
      existing.status === "active" &&
      existing.token !== link.token
  )
  const next = emailChangeLinks.map((existing) =>
    revoked.some(({ token }) => token === existing.token)
      ? { ...existing, status: "revoked" as const }
      : existing
  )
  publishEmailChangeLinks([
    ...next.filter((existing) => existing.token !== link.token),
    link,
  ])
  return revoked
}

export function updateEmailChangeLink(
  token: string,
  changes: Partial<PreviewEmailChangeLink>
) {
  const current = emailChangeLinks.find((link) => link.token === token)
  if (!current) return
  publishEmailChangeLinks(
    emailChangeLinks.map((link) =>
      link.token === token ? { ...link, ...changes } : link
    )
  )
}

export function upsertPreviewActivityEvent(event: PreviewActivityEvent) {
  publishActivity([
    ...activityEvents.filter(({ id }) => id !== event.id),
    event,
  ])
}

export function removePreviewActivityEvent(id: string) {
  const next = activityEvents.filter((event) => event.id !== id)
  if (next.length !== activityEvents.length) publishActivity(next)
}
