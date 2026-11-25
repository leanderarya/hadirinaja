import type { QueueItem } from "../-types"
import { durationLabel } from "./-time"

export function AttendanceComparison({ item }: { item: QueueItem }) {
  const rows = [
    ["Masuk", item.recordedIn, item.proposedIn],
    ["Keluar", item.recordedOut, item.proposedOut],
    [
      "Durasi",
      durationLabel(item.recordedIn, item.recordedOut),
      durationLabel(item.proposedIn, item.proposedOut),
    ],
  ] as const

  return (
    <div className="shrink-0">
      <h3 className="mb-1 text-label">Bandingkan</h3>
      <div className="overflow-hidden rounded-[8px] border border-border">
        <div className="grid grid-cols-[1fr_1fr_1fr_0.7fr] bg-muted px-3 py-1 text-caption font-medium text-muted-foreground">
          <span />
          <span>Tercatat</span>
          <span>Usulan</span>
          <span>Selisih</span>
        </div>
        {rows.map(([label, recorded, proposed]) => (
          <div
            className="grid grid-cols-[1fr_1fr_1fr_0.7fr] border-t border-border px-3 py-1 text-caption"
            key={label}
          >
            <span className="font-medium">{label}</span>
            <span
              className={recorded !== proposed ? "text-muted-foreground" : ""}
            >
              {recorded}
            </span>
            <span
              className={
                recorded !== proposed
                  ? "rounded-sm bg-primary/10 px-1 font-semibold text-primary"
                  : ""
              }
            >
              {proposed}
            </span>
            <span className="text-muted-foreground">
              {recorded === proposed
                ? "—"
                : recorded === "—"
                  ? "baru"
                  : "berubah"}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
