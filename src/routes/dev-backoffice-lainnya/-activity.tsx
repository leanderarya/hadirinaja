import { RefreshCw } from "lucide-react"
import { useState } from "react"
import { DetailSection } from "@/components/backoffice/detail-section"
import { SelectableRow } from "@/components/backoffice/selectable-row"
import { StatusBadge } from "@/components/backoffice/status-badge"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import {
  detailFieldLabel,
  detailValueLabel,
  labelDate,
} from "@/lib/backoffice/activity-labels"
import { dayHeading, formatTime, KIND_LABEL, localDate } from "./-fixture"
import { PanelFrame, PanelMessage } from "./-panel"
import type {
  ActivityDetailEntry,
  ActivityKind,
  AuditEntry,
  Simulation,
} from "./-types"

const ROW =
  "flex items-center gap-3 border-b border-b-border py-3 pr-5 pl-[17px]"

export function filterActivity(
  entries: AuditEntry[],
  kind: ActivityKind | "",
  actor: string
) {
  return entries.filter(
    (entry) =>
      (!kind || entry.kind === kind) && (!actor || entry.actor_name === actor)
  )
}

/** Kinds present in the data, in the stable KIND_LABEL order. */
export function presentKinds(entries: AuditEntry[]): ActivityKind[] {
  const present = new Set(entries.map((entry) => entry.kind))
  return (Object.keys(KIND_LABEL) as ActivityKind[]).filter((kind) =>
    present.has(kind)
  )
}

function groupByDay(entries: AuditEntry[]) {
  const groups: { date: string; heading: string; items: AuditEntry[] }[] = []
  for (const entry of entries) {
    const date = localDate(entry.occurred_at)
    const last = groups.at(-1)
    if (last?.date === date) last.items.push(entry)
    else
      groups.push({
        date,
        heading: dayHeading(entry.occurred_at),
        items: [entry],
      })
  }
  return groups
}

function activityDescription(entry: AuditEntry) {
  if (entry.context?.subject_type !== "tenant")
    return entry.outlet_name ?? "Semua outlet"

  const nameChange = entry.changes.find((change) => change.field === "name")
  if (nameChange && nameChange.before !== "—" && nameChange.after !== "—") {
    return `"${nameChange.before}" → "${nameChange.after}"`
  }
  return "Organisasi"
}

export function ActivityPanel({
  entries,
  scopeCaption,
  simulation,
  onRetry,
  selectedKey,
  onSelect,
}: {
  entries: AuditEntry[]
  /** Supervisor: outlets in scope. */
  scopeCaption: string | null
  simulation: Simulation
  onRetry: () => void
  selectedKey: string | null
  onSelect: (entry: AuditEntry) => void
}) {
  const [kind, setKind] = useState<ActivityKind | "">("")
  const [actor, setActor] = useState("")
  const actors = [
    ...new Set(entries.map((entry) => entry.actor_name).filter(Boolean)),
  ] as string[]
  const visible = filterActivity(entries, kind, actor)
  const ready = simulation === "berisi" || simulation === "tidak-berwenang"
  const kinds = presentKinds(entries)

  return (
    <PanelFrame
      caption={scopeCaption ?? "7 hari terakhir · hanya baca"}
      title="Riwayat aktivitas"
      toolbar={
        ready &&
        entries.length > 0 && (
          <>
            <NativeSelect
              aria-label="Jenis aktivitas"
              id="activity-kind"
              onChange={(event) =>
                setKind(event.target.value as ActivityKind | "")
              }
              size="sm"
              value={kind}
            >
              <NativeSelectOption value="">Semua jenis</NativeSelectOption>
              {kinds.map((id) => (
                <NativeSelectOption key={id} value={id}>
                  {KIND_LABEL[id]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label="Orang yang melakukan"
              id="activity-actor"
              onChange={(event) => setActor(event.target.value)}
              size="sm"
              value={actor}
            >
              <NativeSelectOption value="">Semua orang</NativeSelectOption>
              {actors.map((name) => (
                <NativeSelectOption key={name} value={name}>
                  {name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </>
        )
      }
    >
      {simulation === "memuat" ? (
        <div
          aria-label="Memuat riwayat…"
          className="flex flex-col gap-3 p-5"
          role="status"
        >
          {[0, 1, 2, 3].map((index) => (
            <Skeleton className="h-12 motion-reduce:animate-none" key={index} />
          ))}
        </div>
      ) : simulation === "gagal" ? (
        <PanelMessage
          action={
            <Button onClick={onRetry} type="button" variant="outline">
              <RefreshCw aria-hidden="true" data-icon="inline-start" />
              Coba lagi
            </Button>
          }
          title="Riwayat aktivitas belum dapat dimuat. Coba lagi."
        />
      ) : entries.length === 0 ? (
        <PanelMessage
          description="Perubahan presensi, persetujuan, dan pengaturan akan tercatat di sini."
          title="Belum ada aktivitas dalam 7 hari terakhir"
        />
      ) : visible.length === 0 ? (
        <PanelMessage
          action={
            <Button
              onClick={() => {
                setKind("")
                setActor("")
              }}
              type="button"
              variant="outline"
            >
              Hapus filter
            </Button>
          }
          title="Tidak ada aktivitas yang cocok dengan filter"
        />
      ) : (
        <div aria-label="Aktivitas" role="list">
          {groupByDay(visible).map((group) => (
            <section
              aria-labelledby={`day-${group.date}`}
              data-activity-day={group.date}
              key={group.date}
              role="listitem"
            >
              <h3
                className="sticky top-0 z-10 border-b border-border bg-muted px-5 py-2 text-overline"
                id={`day-${group.date}`}
              >
                {group.heading}
              </h3>
              <ul>
                {group.items.map((entry) => (
                  <li key={key(entry)}>
                    <SelectableRow
                      aria-haspopup="dialog"
                      className={ROW}
                      data-activity-row={key(entry)}
                      onSelect={() => onSelect(entry)}
                      selected={selectedKey === key(entry)}
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="truncate text-label">
                          {`${entry.summary} · ${formatTime(entry.occurred_at)}`}
                        </span>
                        <span className="truncate text-caption">
                          {activityDescription(entry)}
                          {entry.reason ? ` · “${entry.reason}”` : ""}
                        </span>
                      </span>
                      <StatusBadge className="shrink-0" tone="neutral">
                        {entry.context?.subject_type === "tenant"
                          ? "Organisasi"
                          : KIND_LABEL[entry.kind]}
                      </StatusBadge>
                    </SelectableRow>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </PanelFrame>
  )
}

export function auditEntryKey(entry: AuditEntry) {
  return `${entry.source_type}-${entry.source_id}`
}

function key(entry: AuditEntry) {
  return auditEntryKey(entry)
}

/** Keys of a free-form details map, with secrets never rendered. */
function detailPairs(details: Record<string, unknown> | null | undefined) {
  if (!details) return [] as Array<[string, string, string]>
  return Object.entries(details).map(([field, value]) => [
    field,
    detailFieldLabel(field),
    plainDetailValue(field, value),
  ])
}

const ISO_INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/
/** The API's bare UTC datetime, e.g. `2026-11-28 08:00:00`. */
const NAIVE_DATETIME = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?$/
/** Effective-dating fields are calendar boundaries, not moments in time. */
const CALENDAR_FIELD =
  /(?:^|_)(?:effective|valid|starts?|ends?|from|until|date)(?:_|$)/

function instantLabel(value: string): string {
  return `${dayHeading(value)} · ${formatTime(value)}`
}

export function plainDetailValue(field: string, value: unknown): string {
  if (value === null || value === undefined) return "—"
  if (Array.isArray(value)) {
    return (
      value.map((item) => detailValueLabel(field, String(item))).join(", ") ||
      "—"
    )
  }
  if (typeof value === "object") return "Tersedia"
  if (typeof value === "string") {
    if (value.startsWith("9999-12-31")) return "Seterusnya"
    if (DATE_ONLY.test(value)) return labelDate(value)
    if (NAIVE_DATETIME.test(value))
      return CALENDAR_FIELD.test(field) ? labelDate(value) : instantLabel(value)
    if (ISO_INSTANT.test(value)) return instantLabel(value)
    return detailValueLabel(field, value)
  }
  return String(value)
}

/** Side detail, read-only: who, when, where, why, and before/after values. */
export function ActivityDetail({
  entry,
  loading = false,
  onClose,
}: {
  entry: ActivityDetailEntry | null
  loading?: boolean
  onClose: () => void
}) {
  const details = detailPairs(entry?.details)
  return (
    <Sheet onOpenChange={(open) => !open && onClose()} open={entry !== null}>
      <SheetContent
        className="w-[440px] gap-0 sm:max-w-[440px]"
        data-backoffice-motion=""
        side="right"
      >
        {entry && (
          <>
            <SheetHeader className="border-b border-border p-5">
              <SheetTitle>{entry.summary}</SheetTitle>
              <SheetDescription>
                {`${dayHeading(entry.occurred_at)} · ${formatTime(entry.occurred_at)}`}
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5 pb-20">
              <DetailSection idPrefix="activity" id="rincian" title="Rincian">
                <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-3 gap-y-2">
                  <Field label="Oleh" value={entry.actor_name ?? "Sistem"} />
                  <Field label="Karyawan" value={entry.employee_name ?? "—"} />
                  <Field
                    label="Outlet"
                    value={entry.outlet_name ?? "Semua outlet"}
                  />
                  <Field label="Jenis" value={KIND_LABEL[entry.kind]} />
                </dl>
              </DetailSection>
              {entry.reason && (
                <DetailSection idPrefix="activity" id="alasan" title="Alasan">
                  <p className="text-body">{entry.reason}</p>
                </DetailSection>
              )}
              <DetailSection
                idPrefix="activity"
                id="perubahan"
                title="Sebelum dan sesudah"
              >
                {entry.changes.length > 0 ? (
                  <table className="w-full table-fixed text-left">
                    <thead>
                      <tr className="text-caption">
                        <th className="w-[38%] pb-1 font-medium" scope="col">
                          Data
                        </th>
                        <th className="pb-1 font-medium" scope="col">
                          Sebelum
                        </th>
                        <th className="pb-1 font-medium" scope="col">
                          Sesudah
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {entry.changes.map((change) => (
                        <tr
                          className="border-t border-border"
                          key={change.field}
                        >
                          <th className="py-2 text-label" scope="row">
                            {change.field}
                          </th>
                          <td className="py-2 text-body text-muted-foreground">
                            {change.before}
                          </td>
                          <td className="py-2 text-label">{change.after}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : loading ? (
                  <p className="text-caption">Memuat rincian…</p>
                ) : details.length > 0 ? (
                  <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-3 gap-y-2">
                    {details.map(([field, label, value]) => (
                      <Field key={field} label={label} value={value} />
                    ))}
                  </dl>
                ) : (
                  <p className="text-caption">
                    Tidak ada nilai yang berubah pada catatan ini.
                  </p>
                )}
              </DetailSection>
              <p className="mt-auto text-caption">
                Waktu mengikuti catatan sumber. Aktivitas sebelum pencatatan
                dimulai tidak ditampilkan.
              </p>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-caption">{label}</dt>
      <dd className="truncate text-body">{value}</dd>
    </>
  )
}
