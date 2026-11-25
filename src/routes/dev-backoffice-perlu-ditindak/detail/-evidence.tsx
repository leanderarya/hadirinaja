import { Image, MapPin } from "lucide-react"
import type { QueueItem } from "../-types"

type EvidenceItem = {
  title: string
  icon: "photo" | "location"
}

function evidenceFor(item: QueueItem): EvidenceItem[] {
  if (item.type === "leave") return []
  const proposedInChanged = item.proposedIn !== item.recordedIn
  const time = proposedInChanged
    ? item.proposedIn
    : item.proposedOut === "—"
      ? item.recordedOut
      : item.proposedOut
  const label = proposedInChanged ? "Foto masuk" : "Foto keluar"
  return [
    { title: `${label} · ${time}`, icon: "photo" },
    { title: `Lokasi · ${time}`, icon: "location" },
  ]
}

export function EvidenceRow({
  item,
  onOpen,
}: {
  item: QueueItem
  onOpen: (title: string) => void
}) {
  const evidence = evidenceFor(item)

  if (!evidence.length) {
    return (
      <p className="shrink-0 text-caption text-muted-foreground">
        Tidak ada bukti
      </p>
    )
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      <span className="text-label">Bukti</span>
      {evidence.map(({ title, icon }) => (
        <button
          aria-label={`${title} · 18 m dari outlet`}
          className="flex min-h-14 min-w-0 items-center gap-2 rounded-[8px] border border-border px-2 py-1 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
          key={title}
          onClick={() => onOpen(title)}
          type="button"
        >
          <span
            aria-hidden="true"
            className="grid size-12 shrink-0 place-items-center rounded-[6px] bg-muted text-muted-foreground"
          >
            {icon === "photo" ? (
              <Image aria-hidden="true" className="size-4" />
            ) : (
              <MapPin aria-hidden="true" className="size-4" />
            )}
          </span>
          <span className="min-w-0">
            <span className="block text-caption font-medium">{title}</span>
            <span className="block text-caption text-muted-foreground">
              18 m dari outlet
            </span>
          </span>
        </button>
      ))}
    </div>
  )
}
