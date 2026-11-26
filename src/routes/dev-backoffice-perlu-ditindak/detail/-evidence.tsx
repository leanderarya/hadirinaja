import { Image, MapPin } from "lucide-react"
import { DetailSection } from "@/components/backoffice/detail-section"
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
      : `${item.proposedOut}${item.proposedOutNextDay ? " keesokan hari" : ""}`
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

  return (
    <DetailSection className="shrink-0" id="bukti" title="Bukti">
      {evidence.length ? (
        <div className="flex items-center gap-2">
          {evidence.map(({ title, icon }) => (
            <button
              aria-label={`${title} · 18 m dari outlet`}
              className="flex min-h-12 min-w-0 flex-1 basis-0 items-center gap-1.5 rounded-[8px] border border-border px-1.5 py-1 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
              key={title}
              onClick={() => onOpen(title)}
              type="button"
            >
              <span
                aria-hidden="true"
                className="grid size-8 shrink-0 place-items-center rounded-[6px] bg-muted text-muted-foreground"
              >
                {icon === "photo" ? (
                  <Image aria-hidden="true" className="size-3.5" />
                ) : (
                  <MapPin aria-hidden="true" className="size-3.5" />
                )}
              </span>
              <span className="min-w-0">
                <span className="block text-[10px] leading-tight font-medium">
                  {icon === "photo" ? "Foto" : "Lokasi"} ·{" "}
                  {title.split(" · ")[1]}
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="text-caption text-muted-foreground">Tidak ada bukti</p>
      )}
    </DetailSection>
  )
}
