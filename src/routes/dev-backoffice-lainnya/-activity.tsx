import { RefreshCw } from "lucide-react"
import { type ReactNode, useState } from "react"
import { Badge } from "@/components/ui/badge"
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
  dayHeading,
  formatTime,
  KIND_LABEL,
  KIND_OF_SOURCE,
  localDate,
} from "./-fixture"
import { PanelFrame, PanelMessage } from "./-panel"
import type { ActivityKind, AuditEntry, Simulation } from "./-types"

const ROW =
  "flex w-full items-center gap-3 border-b border-l-[3px] border-b-border py-3 pr-5 pl-[17px] text-left transition-[background-color,border-color] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary motion-reduce:transition-none"

export function filterActivity(
  entries: AuditEntry[],
  kind: ActivityKind | "",
  actor: string
) {
  return entries.filter(
    (entry) =>
      (!kind || KIND_OF_SOURCE[entry.source_type] === kind) &&
      (!actor || entry.actor_name === actor)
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

export function ActivityPanel({
  entries,
  scopeCaption,
  simulation,
  onRetry,
}: {
  entries: AuditEntry[]
  /** Supervisor: outlets in scope. */
  scopeCaption: string | null
  simulation: Simulation
  onRetry: () => void
}) {
  const [kind, setKind] = useState<ActivityKind | "">("")
  const [actor, setActor] = useState("")
  const [openId, setOpenId] = useState<string | null>(null)
  const actors = [
    ...new Set(entries.map((entry) => entry.actor_name).filter(Boolean)),
  ] as string[]
  const visible = filterActivity(entries, kind, actor)
  const selected = entries.find((entry) => key(entry) === openId) ?? null
  const ready = simulation === "berisi" || simulation === "tidak-berwenang"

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
              {(Object.keys(KIND_LABEL) as ActivityKind[]).map((id) => (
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
                    <button
                      aria-haspopup="dialog"
                      className={`${ROW} ${openId === key(entry) ? "border-l-primary bg-muted/60" : "border-l-transparent hover:bg-muted/40"}`}
                      data-activity-row={key(entry)}
                      onClick={() => setOpenId(key(entry))}
                      type="button"
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="truncate text-label">
                          {`${entry.summary} · ${formatTime(entry.occurred_at)}`}
                        </span>
                        <span className="truncate text-caption">
                          {entry.outlet_name ?? "Semua outlet"}
                          {entry.reason ? ` · “${entry.reason}”` : ""}
                        </span>
                      </span>
                      <Badge className="shrink-0" variant="neutral">
                        {KIND_LABEL[KIND_OF_SOURCE[entry.source_type]]}
                      </Badge>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <ActivityDetail entry={selected} onClose={() => setOpenId(null)} />
    </PanelFrame>
  )
}

function key(entry: AuditEntry) {
  return `${entry.source_type}-${entry.source_id}`
}

function Section({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section
      aria-labelledby={`activity-${id}`}
      className="flex flex-col gap-2"
      data-detail-section={id}
    >
      <h3 className="text-overline" id={`activity-${id}`}>
        {title}
      </h3>
      {children}
    </section>
  )
}

/** Side detail, read-only: who, when, where, why, and before/after values. */
export function ActivityDetail({
  entry,
  onClose,
}: {
  entry: AuditEntry | null
  onClose: () => void
}) {
  return (
    <Sheet onOpenChange={(open) => !open && onClose()} open={entry !== null}>
      <SheetContent
        className="w-[440px] gap-0 sm:max-w-[440px]"
        data-lainnya-motion=""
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
            <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
              <Section id="rincian" title="Rincian">
                <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-3 gap-y-2">
                  <Field label="Oleh" value={entry.actor_name ?? "Sistem"} />
                  <Field label="Karyawan" value={entry.employee_name ?? "—"} />
                  <Field
                    label="Outlet"
                    value={entry.outlet_name ?? "Semua outlet"}
                  />
                  <Field
                    label="Jenis"
                    value={KIND_LABEL[KIND_OF_SOURCE[entry.source_type]]}
                  />
                </dl>
              </Section>
              {entry.reason && (
                <Section id="alasan" title="Alasan">
                  <p className="text-body">{entry.reason}</p>
                </Section>
              )}
              <Section id="perubahan" title="Sebelum dan sesudah">
                {entry.changes.length === 0 ? (
                  <p className="text-caption">
                    Tidak ada nilai yang berubah pada catatan ini.
                  </p>
                ) : (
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
                )}
              </Section>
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
