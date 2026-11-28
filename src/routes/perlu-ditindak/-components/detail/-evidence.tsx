import { Image, MapPin } from "lucide-react"
import { DetailSection } from "@/components/backoffice/detail-section"
import { apiUrl } from "@/lib/api"
import {
  EVIDENCE_LABEL,
  EvidencePhoto,
  type EvidenceType,
} from "@/routes/dev-backoffice-rekap/-photo"
import type { QueueItem } from "../-types"

type EvidenceItem = {
  title: string
  icon: "photo" | "location"
}

function evidenceFor(item: QueueItem): EvidenceItem[] {
  if (item.type === "leave" || item.type === "overtime") return []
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
  const photoContext =
    item.previewCorrectionId &&
    item.employeeId &&
    item.outletId &&
    item.sessionDate
      ? {
          employeeId: item.employeeId,
          outletId: item.outletId,
          date: item.sessionDate,
        }
      : null
  const recordedEvidence = photoContext
    ? (item.recordedEvidence ?? []).flatMap((type) => {
        const time = type === "check_in" ? item.recordedIn : item.recordedOut
        return time === "—"
          ? []
          : [
              {
                type,
                time,
              },
            ]
      })
    : []
  const evidence = evidenceFor(item)
  const sessionPhotos = item.sessionPhotos ?? []

  // Production rows resolve photos by event id; the photo block is HIDDEN when
  // the effective projection refused access or the day stored no evidence.
  if (item.production) {
    return (
      <DetailSection
        className="shrink-0"
        id="bukti"
        title="Bukti presensi tercatat"
      >
        {sessionPhotos.length ? (
          <div className="flex flex-wrap items-start gap-3">
            {sessionPhotos.map((photo) => (
              <figure
                className="flex min-w-0 flex-col gap-1"
                key={`${photo.eventId}-${photo.type}`}
              >
                <a
                  aria-label={`Buka foto presensi ${EVIDENCE_LABEL[photo.type].toLocaleLowerCase("id-ID")} · ${photo.time}`}
                  className="block rounded-[6px] focus-visible:outline-2 focus-visible:outline-primary"
                  href={apiUrl(
                    `/management/attendance/events/${photo.eventId}/evidence`
                  )}
                  referrerPolicy="strict-origin"
                  rel="noopener"
                  target="_blank"
                >
                  <img
                    alt={`Foto presensi ${EVIDENCE_LABEL[photo.type].toLocaleLowerCase("id-ID")}`}
                    className="size-20 rounded-[6px] border border-border object-cover"
                    loading="lazy"
                    src={apiUrl(
                      `/management/attendance/events/${photo.eventId}/evidence`
                    )}
                  />
                </a>
                <figcaption className="text-caption tabular-nums">
                  {EVIDENCE_LABEL[photo.type]} · {photo.time}
                </figcaption>
              </figure>
            ))}
          </div>
        ) : (
          <p className="text-caption text-muted-foreground">
            {item.photoUnavailable
              ? "Foto presensi tidak dapat dimuat untuk kasus ini."
              : "Tidak ada foto presensi tersimpan untuk tanggal ini."}
          </p>
        )}
      </DetailSection>
    )
  }

  return (
    <DetailSection
      className="shrink-0"
      id="bukti"
      title={item.previewCorrectionId ? "Bukti sesi tercatat" : "Bukti"}
    >
      {item.previewCorrectionId ? (
        photoContext && recordedEvidence.length ? (
          <div className="flex flex-wrap items-start gap-3">
            {recordedEvidence.map(({ type, time }) => (
              <RecordedSessionPhoto
                employeeId={photoContext.employeeId}
                outletId={photoContext.outletId}
                date={photoContext.date}
                key={type}
                time={time}
                type={type}
              />
            ))}
          </div>
        ) : (
          <p className="text-caption text-muted-foreground">
            Tidak ada bukti: koreksi administratif
          </p>
        )
      ) : evidence.length ? (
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

function RecordedSessionPhoto({
  employeeId,
  outletId,
  date,
  time,
  type,
}: {
  employeeId: string
  outletId: string
  date: string
  time: string
  type: EvidenceType
}) {
  return (
    <figure className="flex min-w-0 flex-col gap-1">
      <EvidencePhoto
        className="size-16 rounded-[6px] border border-border"
        date={date}
        employee={{ id: employeeId, outletId }}
        type={type}
      />
      <figcaption className="text-caption tabular-nums">
        {EVIDENCE_LABEL[type]} · {time}
      </figcaption>
    </figure>
  )
}
