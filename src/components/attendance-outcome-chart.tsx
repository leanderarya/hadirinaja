import { useState } from "react"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"

/**
 * Grafik status kehadiran untuk Ringkasan Laporan.
 *
 * Batang memakai satu warna aksen seperti grafik Dashboard 3; arti setiap
 * status dibawa oleh label dan angkanya, bukan oleh warna. Urutan baris tetap
 * (bukan urut jumlah) supaya perbandingan antarperiode tidak meloncat saat
 * filter berubah.
 */

type StatusRow = {
  value: string
  label: string
}

const KNOWN_STATUSES: StatusRow[] = [
  { value: "present", label: "Hadir" },
  { value: "exceptional_attendance", label: "Kehadiran khusus" },
  { value: "leave", label: "Cuti" },
  { value: "sick", label: "Sakit" },
  { value: "permission", label: "Izin" },
  { value: "no_recorded_outcome", label: "Belum ada hasil kehadiran" },
  { value: "potential_absence", label: "Potensi tidak hadir" },
  {
    value: "confirmed_absence_pending_finalization",
    label: "Ketidakhadiran terkonfirmasi, menunggu penetapan hasil",
  },
]

function formatCount(value: number) {
  return new Intl.NumberFormat("id-ID").format(value)
}

function fallbackLabel(value: string) {
  const label = value.replaceAll("_", " ").trim()
  return label ? label.replace(/^./, (first) => first.toUpperCase()) : value
}

export function AttendanceOutcomeChart({
  outcomes,
  state = "ready",
}: {
  outcomes: Record<string, number>
  state?: "ready" | "loading" | "error"
}) {
  const [view, setView] = useState<"count" | "share">("count")
  const known = new Set(KNOWN_STATUSES.map((status) => status.value))
  const rows = [
    ...KNOWN_STATUSES,
    ...Object.keys(outcomes)
      .filter((value) => !known.has(value))
      .map((value) => ({ value, label: fallbackLabel(value) })),
  ]
    .map((status) => ({ ...status, count: outcomes[status.value] ?? 0 }))
    .filter((status) => status.count > 0)

  if (state === "error" && rows.length === 0) {
    return (
      <p className="text-body text-muted-foreground">
        Status kehadiran belum dapat ditampilkan.
      </p>
    )
  }

  if (state === "loading" && rows.length === 0) {
    return (
      <p className="text-body text-muted-foreground" role="status">
        Memuat status kehadiran…
      </p>
    )
  }

  if (rows.length === 0) {
    return (
      <p className="text-body text-muted-foreground">
        Belum ada catatan status pada periode ini.
      </p>
    )
  }

  const total = rows.reduce((sum, status) => sum + status.count, 0)
  const peak = Math.max(...rows.map((status) => status.count))

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ToggleGroup
        aria-label="Tampilan grafik status kehadiran"
        className="w-fit"
        onValueChange={(values) => {
          const next = values[0] as "count" | "share" | undefined
          if (next) setView(next)
        }}
        value={[view]}
      >
        <ToggleGroupItem
          className="min-h-11 rounded-md px-3"
          value="count"
          variant="outline"
        >
          Jumlah
        </ToggleGroupItem>
        <ToggleGroupItem
          className="min-h-11 rounded-md px-3"
          value="share"
          variant="outline"
        >
          Persentase
        </ToggleGroupItem>
      </ToggleGroup>
      <ul
        aria-label="Hari kerja karyawan menurut status kehadiran"
        className="flex min-w-0 flex-col gap-4"
      >
        {rows.map((status) => {
          const share = Math.round((status.count / total) * 100)
          return (
            <li className="flex min-w-0 flex-col gap-2" key={status.value}>
              <div className="flex min-w-0 items-baseline justify-between gap-4">
                <span className="min-w-0 text-body">{status.label}</span>
                <span className="shrink-0 text-body font-semibold tabular-nums">
                  {view === "count" ? formatCount(status.count) : `${share}%`}
                </span>
              </div>
              <span
                aria-hidden="true"
                className="block h-2.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-muted"
              >
                <span
                  className={cn(
                    "block h-full rounded-[var(--radius-pill)] bg-primary transition-[width] duration-[var(--duration-slow)] ease-[var(--ease-default)] motion-reduce:transition-none"
                  )}
                  style={{
                    width: `${
                      view === "count"
                        ? Math.max((status.count / peak) * 100, 2)
                        : Math.max(share, 2)
                    }%`,
                  }}
                />
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
