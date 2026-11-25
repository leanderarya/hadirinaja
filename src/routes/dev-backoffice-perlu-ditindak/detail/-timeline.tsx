import type { QueueItem } from "../-types"
import { timePosition } from "./-time"

export function AttendanceTimeline({ item }: { item: QueueItem }) {
  const recordedStart = timePosition(item.recordedIn)
  const recordedEnd = timePosition(item.recordedOut)
  const proposedStart = timePosition(item.proposedIn)
  const proposedEnd = timePosition(item.proposedOut)
  const openEnd = timePosition(
    item.proposedOut === "—" ? "17.00" : item.proposedOut
  )

  return (
    <div
      aria-label="Timeline presensi"
      className="shrink-0 space-y-1.5"
      role="img"
    >
      <div className="flex justify-between text-caption text-muted-foreground">
        <span>Timeline</span>
        <span>06.00–24.00</span>
      </div>
      <div className="relative h-6 rounded-[6px] bg-muted">
        <span className="absolute top-0 bottom-0 left-[12%] border-l border-dashed border-border-strong" />
        <span className="absolute top-0 bottom-0 left-[50%] border-l border-dashed border-border-strong" />
        <span className="absolute top-0 bottom-0 left-[88%] border-l border-dashed border-border-strong" />
        {recordedStart !== null && (
          <span
            aria-hidden="true"
            className="absolute top-[4px] h-2 rounded-sm bg-muted-foreground"
            style={{
              left: `${recordedStart}%`,
              width: `${Math.max(0, (recordedEnd ?? openEnd ?? recordedStart) - recordedStart)}%`,
            }}
          />
        )}
        {recordedStart !== null && recordedEnd === null && openEnd !== null && (
          <span
            aria-hidden="true"
            className="absolute top-[3px] h-2.5 w-2 border border-dashed border-muted-foreground bg-card"
            style={{ left: `${openEnd}%` }}
          />
        )}
        {proposedStart !== null && proposedEnd !== null && (
          <span
            aria-hidden="true"
            className="absolute bottom-[4px] h-2 rounded-sm bg-primary"
            style={{
              left: `${proposedStart}%`,
              width: `${Math.max(0, proposedEnd - proposedStart)}%`,
            }}
          />
        )}
      </div>
      <div className="flex justify-between text-[10px] tabular-nums text-muted-foreground">
        <span>06.00</span>
        <span>12.00</span>
        <span>18.00</span>
        <span>24.00</span>
      </div>
      <div className="flex gap-4 text-caption">
        <span className="flex items-center gap-1.5">
          <i
            aria-hidden="true"
            className="size-2 rounded-sm bg-muted-foreground"
          />
          Tercatat
        </span>
        <span className="flex items-center gap-1.5">
          <i aria-hidden="true" className="size-2 rounded-sm bg-primary" />
          Usulan
        </span>
      </div>
    </div>
  )
}
