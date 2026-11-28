import { UserRound } from "lucide-react"
import type { ReactNode } from "react"
import { DetailSection } from "@/components/backoffice/detail-section"
import { StatusBadge } from "@/components/backoffice/status-badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { queueSource } from "./-queue-groups"
import type { QueueItem, Stage } from "./-types"
import { AttendanceComparison } from "./detail/-comparison"
import { EvidenceRow } from "./detail/-evidence"
import { AttendanceTimeline } from "./detail/-timeline"

export type DetailSimulation =
  | "berisi"
  | "memuat"
  | "kosong"
  | "gagal"
  | "tidak-berwenang"

const SOURCE_LABEL = {
  owner_correction: "Koreksi oleh Owner",
  supervisor_correction: "Koreksi oleh Supervisor",
  employee_request: "Permintaan karyawan",
  system: "Temuan sistem",
} as const

/**
 * The right-hand detail pane, shared by the DEV preview and the production
 * page so both render the exact same markup. Everything that mutates is passed
 * in as `footer`, and the "Riwayat karyawan" block as `history`.
 */
export function CaseDetailPane({
  item,
  stage,
  simulation,
  entering,
  onAnimationSettled,
  onOpenEvidence,
  evidence,
  history,
  footer,
}: {
  item: QueueItem | undefined
  stage: Stage
  simulation: DetailSimulation
  /** The case whose entrance animation already finished. */
  entering: boolean
  onAnimationSettled: (id: string) => void
  onOpenEvidence: (title: string) => void
  /** Optional extra block between the reason and "Riwayat karyawan". */
  evidence?: ReactNode
  history: ReactNode
  footer: ReactNode
}) {
  const source = item ? queueSource(item) : "system"

  return (
    <section
      aria-label="Rincian kasus"
      className="h-full min-h-0 min-w-0 lg:col-span-7"
    >
      {simulation === "memuat" ? (
        <Card aria-label="Rincian sedang dimuat" className="gap-4 p-5">
          <Skeleton className="h-8 w-1/2 motion-reduce:animate-none" />
          <Skeleton className="h-32 motion-reduce:animate-none" />
          <Skeleton className="h-24 motion-reduce:animate-none" />
        </Card>
      ) : item && simulation === "berisi" ? (
        <Card
          className={cn(
            "flex h-full min-h-0 flex-col gap-0 overflow-hidden py-0 nexus:gap-0 dev-review-motion-card",
            entering && "case-detail-enter"
          )}
          key={item.id}
          onAnimationEnd={(event) => {
            if (
              event.target === event.currentTarget &&
              event.animationName === "case-detail-enter"
            )
              onAnimationSettled(item.id)
          }}
        >
          <CardHeader className="shrink-0 border-b border-border px-5 py-5">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-label text-muted-foreground"
              >
                <UserRound aria-hidden="true" className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <CardTitle className="text-subtitle leading-tight">
                  {item.employee}
                </CardTitle>
                <p className="mt-1 text-label text-foreground">{item.title}</p>
                <p className="mt-0.5 text-caption text-muted-foreground">
                  {item.type === "conflict"
                    ? `${item.leaveType ?? "Izin"} · ${item.requestedRange ?? item.date} · ${item.outlet} · ${item.age}`
                    : `${item.outlet} · ${item.date} · ${item.age}`}
                </p>
              </div>
              <StatusBadge tone={source === "system" ? "muted" : "info"}>
                {SOURCE_LABEL[source]}
              </StatusBadge>
            </div>
          </CardHeader>
          <CardContent
            className={`flex min-h-0 flex-1 flex-col gap-5 overflow-x-hidden px-5 py-5 lg:grid lg:content-start ${item.type === "leave" ? "lg:grid-cols-1" : "lg:grid-cols-2"} ${stage === "history" ? "overflow-y-auto" : "overflow-y-hidden"}`}
          >
            {item.type === "leave" && (
              <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 rounded-[8px] bg-muted/60 px-3 py-2 text-caption">
                <span>
                  Tanggal izin:{" "}
                  <strong>{item.requestedRange ?? item.date}</strong>
                </span>
                <span>
                  Jenis: <strong>{item.leaveType ?? "Izin"}</strong>
                </span>
              </div>
            )}
            {item.type !== "leave" && item.type !== "overtime" && (
              <AttendanceTimeline item={item} />
            )}
            {item.type !== "leave" && item.type !== "overtime" && (
              <AttendanceComparison item={item} />
            )}
            {item.type === "leave" && (
              <DetailSection
                className="shrink-0"
                id="presensi"
                title="Presensi pada tanggal itu"
              >
                <p className="text-caption text-muted-foreground">
                  {item.recordedIn === "—" && item.recordedOut === "—"
                    ? "Tidak ada presensi"
                    : `${item.recordedIn}–${item.recordedOut}`}
                </p>
              </DetailSection>
            )}
            <DetailSection
              className="shrink-0"
              id="alasan"
              title={
                item.ownerCorrection
                  ? "Alasan Owner"
                  : item.supervisorCorrection
                    ? "Alasan Supervisor"
                    : "Alasan karyawan"
              }
            >
              <p className="text-caption">{item.reason}</p>
            </DetailSection>
            <EvidenceRow item={item} onOpen={onOpenEvidence} />
            {evidence ? (
              <div className="shrink-0 lg:col-span-2">{evidence}</div>
            ) : null}
            {stage !== "finalization" && (
              <DetailSection
                className={`shrink-0 border-b border-border pb-2 ${item.type === "leave" ? "" : "lg:col-span-2"}`}
                collapsible
                id="riwayat"
                key={item.id}
                title="Riwayat karyawan"
              >
                {history}
              </DetailSection>
            )}
          </CardContent>
          <div className="z-10 shrink-0 border-t border-border bg-card p-5">
            {footer}
          </div>
        </Card>
      ) : (
        <Card className="min-h-[260px] items-center justify-center p-6 text-center">
          <p className="text-label">
            {simulation === "tidak-berwenang"
              ? "Anda tidak punya akses ke bagian ini."
              : "Pilih kasus untuk melihat rinciannya"}
          </p>
        </Card>
      )}
    </section>
  )
}
