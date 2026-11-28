import type { ReactNode } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDuration, formatHoursTotal, type Totals } from "./-data"

/** Card body sizes mirror the Karyawan KPI cards (90 px, 20/14 padding, 27 px value). */
function KpiBody({
  label,
  value,
  hint,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
}) {
  return (
    <CardContent className="flex min-h-[90px] flex-col justify-between px-5 py-3.5">
      <span className="text-[13px] font-medium text-muted-foreground">
        {label}
      </span>
      <span className="flex items-end justify-between gap-3">
        <strong className="text-[27px] leading-none font-bold tabular-nums">
          {value}
        </strong>
        {hint && (
          <span className="min-w-0 text-caption md:truncate">{hint}</span>
        )}
      </span>
    </CardContent>
  )
}

const cardClass =
  "h-full py-0 transition-colors duration-150 ease-out motion-reduce:transition-none nexus:motion-reduce:transition-none"

export function RekapKpis({
  totals,
  employeeCount,
  loading,
  unavailable,
  issuesOnly,
  onToggleIssues,
}: {
  totals: Totals
  employeeCount: number
  loading: boolean
  /** Failed / unauthorized: show placeholders instead of numbers. */
  unavailable: boolean
  issuesOnly: boolean
  onToggleIssues: () => void
}) {
  if (loading) {
    return (
      <div
        aria-hidden="true"
        className="grid shrink-0 grid-cols-1 gap-5 md:grid-cols-3"
      >
        {[0, 1, 2].map((key) => (
          <Skeleton
            className="h-[90px] rounded-[10px] motion-reduce:animate-none"
            key={key}
          />
        ))}
      </div>
    )
  }
  const average = totals.days ? Math.round(totals.minutes / totals.days) : 0
  const issuesDisabled = unavailable || totals.issues === 0
  return (
    <section
      aria-label="Ringkasan periode"
      className="grid shrink-0 grid-cols-1 gap-5 md:grid-cols-3"
    >
      <Card className={cardClass}>
        <KpiBody
          hint={unavailable ? undefined : `${employeeCount} karyawan`}
          label="Hari masuk"
          value={unavailable ? "—" : totals.days}
        />
      </Card>
      <Card className={cardClass}>
        <KpiBody
          hint={
            unavailable || !totals.days
              ? undefined
              : `rata-rata ${formatDuration(average)}/hari`
          }
          label="Total jam"
          value={unavailable ? "—" : formatHoursTotal(totals.minutes)}
        />
      </Card>
      <button
        aria-label={`Perlu dicek ${unavailable ? "" : totals.issues}, ${issuesOnly ? "saringan aktif" : "saring karyawan yang perlu dicek"}`}
        aria-pressed={issuesOnly}
        className={`rounded-[10px] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default ${issuesOnly ? "ring-2 ring-primary" : ""}`}
        disabled={issuesDisabled && !issuesOnly}
        onClick={onToggleIssues}
        type="button"
      >
        <Card
          className={`${cardClass} ${issuesDisabled ? "" : "hover:border-border-hover"}`}
        >
          <KpiBody
            hint={
              unavailable ? undefined : totals.issues ? (
                <span className="text-warning-strong">
                  {issuesOnly
                    ? "Tampilkan semua"
                    : totals.flagged
                      ? `${totals.missing} lupa keluar · ${totals.flagged} ditandai`
                      : "belum absen keluar"}
                </span>
              ) : (
                "Semua lengkap"
              )
            }
            label="Perlu dicek"
            value={unavailable ? "—" : totals.issues}
          />
        </Card>
      </button>
    </section>
  )
}
