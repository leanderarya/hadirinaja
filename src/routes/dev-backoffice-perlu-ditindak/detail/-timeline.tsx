import { DetailSection } from "@/components/backoffice/detail-section"
import type { QueueItem } from "../-types"
import { timePosition } from "./-time"

/** Where an open (not yet clocked-out) proposed segment is drawn to end. */
const OPEN_SESSION_DISPLAY_END = "17.00"

function rangeLabel(start: string, end: string, endNextDay = false) {
  if (start === "—" && end === "—") return "tidak ada"
  const endLabel =
    end === "—" ? "belum keluar" : `${end}${endNextDay ? " keesokan hari" : ""}`
  return `${start === "—" ? "tidak ada" : start}–${endLabel}`
}

export function AttendanceTimeline({ item }: { item: QueueItem }) {
  const recordedStart = timePosition(item.recordedIn)
  const recordedEnd = timePosition(item.recordedOut)
  const proposedStart = timePosition(item.proposedIn)
  const continuesNextDay =
    item.proposedOutNextDay === true && item.proposedOut !== "—"
  const proposedEnd = continuesNextDay
    ? timePosition("24.00")
    : timePosition(item.proposedOut)
  const openEnd = timePosition(
    item.proposedOut === "—" ? OPEN_SESSION_DISPLAY_END : item.proposedOut
  )

  return (
    <DetailSection className="shrink-0" id="timeline" title="Timeline">
      <div
        aria-label={`Timeline presensi. Tercatat ${rangeLabel(item.recordedIn, item.recordedOut)}; usulan ${rangeLabel(item.proposedIn, item.proposedOut, item.proposedOutNextDay)}.${continuesNextDay ? " Lanjutan: → besok 06.00." : ""}`}
        className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5"
        role="img"
      >
        <span className="text-caption leading-none text-muted-foreground">
          Tercatat
        </span>
        <div className="relative h-3 rounded-sm bg-muted">
          <span className="absolute top-0 bottom-0 left-0 border-l border-dashed border-border-strong" />
          <span className="absolute top-0 bottom-0 left-[33.333%] border-l border-dashed border-border-strong" />
          <span className="absolute top-0 bottom-0 left-[66.667%] border-l border-dashed border-border-strong" />
          <span className="absolute top-0 bottom-0 right-0 border-r border-dashed border-border-strong" />
          {recordedStart !== null && recordedEnd !== null && (
            <span
              aria-hidden="true"
              className="absolute top-0.5 h-2 rounded-full bg-muted-foreground"
              style={{
                left: `${recordedStart}%`,
                width: `${Math.max(0, recordedEnd - recordedStart)}%`,
              }}
            />
          )}
          {recordedStart !== null &&
            recordedEnd === null &&
            openEnd !== null && (
              <span
                aria-hidden="true"
                className="absolute top-0.5 h-2 rounded-r-full border-t border-r border-b border-dashed border-muted-foreground"
                style={{
                  left: `${recordedStart}%`,
                  width: `${Math.max(0, openEnd - recordedStart)}%`,
                }}
              />
            )}
        </div>
        <span className="text-caption leading-none text-muted-foreground">
          Usulan
        </span>
        <div
          className={`relative rounded-sm bg-muted ${continuesNextDay ? "h-6" : "h-3"}`}
        >
          <span className="absolute top-0 bottom-0 left-0 border-l border-dashed border-border-strong" />
          <span className="absolute top-0 bottom-0 left-[33.333%] border-l border-dashed border-border-strong" />
          <span className="absolute top-0 bottom-0 left-[66.667%] border-l border-dashed border-border-strong" />
          <span className="absolute top-0 bottom-0 right-0 border-r border-dashed border-border-strong" />
          {proposedStart !== null && proposedEnd !== null && (
            <span
              aria-hidden="true"
              className="absolute top-0.5 h-2 rounded-full bg-primary"
              style={{
                left: `${proposedStart}%`,
                width: `${Math.max(0, proposedEnd - proposedStart)}%`,
              }}
            />
          )}
          {continuesNextDay && (
            <span className="absolute top-3 right-0 whitespace-nowrap text-[10px] leading-none font-medium text-primary">
              → besok 06.00
            </span>
          )}
        </div>
        <span />
        <div className="relative h-3 text-[10px] leading-none tabular-nums text-muted-foreground">
          <span className="absolute left-0">06.00</span>
          <span className="absolute left-[33.333%] -translate-x-1/2">
            12.00
          </span>
          <span className="absolute left-[66.667%] -translate-x-1/2">
            18.00
          </span>
          <span className="absolute right-0">24.00</span>
        </div>
      </div>
    </DetailSection>
  )
}
