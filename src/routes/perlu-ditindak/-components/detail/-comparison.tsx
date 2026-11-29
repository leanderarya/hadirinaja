import { DetailSection } from "@/components/backoffice/detail-section"
import type { QueueItem } from "../-types"
import { durationLabel } from "./-time"

function differenceLabel(
  recorded: string,
  proposed: string,
  proposedNextDay = false
) {
  if (
    (recorded === proposed && !proposedNextDay) ||
    recorded === "—" ||
    proposed === "—"
  )
    return "—"
  if (recorded.includes("j") && proposed.includes("j")) {
    const toMinutes = (value: string) => {
      const match = value.match(/(\d+)j\s+(\d+)m/)
      return match ? Number(match[1]) * 60 + Number(match[2]) : null
    }
    const recordedDuration = toMinutes(recorded)
    const proposedDuration = toMinutes(proposed)
    if (recordedDuration === null || proposedDuration === null) return "—"
    const difference = proposedDuration - recordedDuration
    const absolute = Math.abs(difference)
    return `${difference > 0 ? "+" : difference < 0 ? "−" : ""}${Math.floor(absolute / 60)}j ${String(absolute % 60).padStart(2, "0")}m`
  }
  const toMinutes = (value: string) => {
    const [hours, minutes] = value.split(".").map(Number)
    return hours * 60 + minutes
  }
  const difference =
    toMinutes(proposed) + (proposedNextDay ? 24 * 60 : 0) - toMinutes(recorded)
  const sign = difference > 0 ? "+" : "−"
  const absolute = Math.abs(difference)
  return `${sign}${Math.floor(absolute / 60)}j ${String(absolute % 60).padStart(2, "0")}m`
}

export function AttendanceComparison({ item }: { item: QueueItem }) {
  const rows = [
    {
      label: "Masuk",
      recorded: item.recordedIn,
      proposed: item.proposedIn,
    },
    {
      label: "Keluar",
      recorded: item.recordedOut,
      proposed: item.proposedOut,
      proposedDisplay: item.proposedOutNextDay
        ? `${item.proposedOut} keesokan hari`
        : item.proposedOut,
      proposedNextDay: item.proposedOutNextDay,
    },
    {
      label: "Durasi",
      recorded: durationLabel(item.recordedIn, item.recordedOut),
      proposed: durationLabel(
        item.proposedIn,
        item.proposedOut,
        item.proposedOutNextDay
      ),
    },
  ]

  return (
    <DetailSection className="shrink-0" id="bandingkan" title="Bandingkan">
      <div className="overflow-hidden rounded-[8px] border border-border">
        <div className="grid h-9 grid-cols-[25%_25%_25%_25%] bg-muted px-3 text-caption font-medium text-muted-foreground">
          <span />
          <span className="flex items-center">Tercatat</span>
          <span className="flex items-center">Usulan</span>
          <span className="flex items-center">Selisih</span>
        </div>
        {rows.map((row) => {
          const { label, recorded, proposed } = row
          const changed = recorded !== proposed || row.proposedNextDay === true
          const difference = differenceLabel(
            recorded,
            proposed,
            row.proposedNextDay
          )
          return (
            <div
              className="grid h-9 grid-cols-[25%_25%_25%_25%] items-center border-t border-border px-3 text-caption"
              key={label}
            >
              <span className="font-medium">{label}</span>
              <span className="min-w-0 truncate tabular-nums text-muted-foreground">
                {recorded}
              </span>
              <span className="min-w-0 truncate tabular-nums">
                {changed ? (
                  <span className="inline rounded-sm bg-primary/10 px-1.5 font-semibold text-primary">
                    {row.proposedDisplay ?? proposed}
                  </span>
                ) : (
                  (row.proposedDisplay ?? proposed)
                )}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {difference}
                {changed && (
                  <span className="sr-only">
                    ,{" "}
                    {recorded === "—"
                      ? "baru"
                      : proposed === "—"
                        ? "dihapus"
                        : "berubah"}
                  </span>
                )}
              </span>
            </div>
          )
        })}
      </div>
    </DetailSection>
  )
}
