import { useState } from "react"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"

/**
 * Grafik status kehadiran untuk Ringkasan Laporan.
 *
 * Selalu menampilkan seluruh status dengan nilainya, termasuk nol, supaya
 * susunan kartu tidak berubah antarperiode dan angka nol tetap terbaca sebagai
 * nol. Batang memakai satu warna aksen seperti grafik Dashboard 3; arti setiap
 * status dibawa oleh label dan angkanya, bukan oleh warna.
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
}: {
  outcomes: Record<string, number>
}) {
  const [view, setView] = useState<"count" | "share">("count")
  const known = new Set(KNOWN_STATUSES.map((status) => status.value))
  const rows = [
    ...KNOWN_STATUSES,
    ...Object.keys(outcomes)
      .filter((value) => !known.has(value))
      .map((value) => ({ value, label: fallbackLabel(value) })),
  ].map((status) => ({ ...status, count: outcomes[status.value] ?? 0 }))

  const total = rows.reduce((sum, status) => sum + status.count, 0)
  const peak = Math.max(...rows.map((status) => status.count), 0)

  return (
    <div className="flex min-w-0 flex-col gap-3">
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
          className="h-7 min-w-0 rounded-[7px] px-2.5 text-[11px]"
          value="count"
          variant="outline"
        >
          Jumlah
        </ToggleGroupItem>
        <ToggleGroupItem
          className="h-7 min-w-0 rounded-[7px] px-2.5 text-[11px]"
          value="share"
          variant="outline"
        >
          Persentase
        </ToggleGroupItem>
      </ToggleGroup>
      <ul
        aria-label="Hari kerja karyawan menurut status kehadiran"
        className="flex min-w-0 flex-col gap-1"
      >
        {rows.map((status) => {
          const share = total ? Math.round((status.count / total) * 100) : 0
          const width =
            status.count === 0
              ? 0
              : view === "count"
                ? peak
                  ? Math.max((status.count / peak) * 100, 2)
                  : 0
                : Math.max(share, 2)
          return (
            <li
              className="flex min-h-8 min-w-0 items-center gap-3"
              key={status.value}
            >
              <span className="w-[44%] min-w-0 text-[13px] leading-snug text-foreground">
                {status.label}
              </span>
              <span
                aria-hidden="true"
                className="block h-1.5 min-w-16 flex-1 overflow-hidden rounded-[var(--radius-pill)] bg-chart-track"
              >
                <span
                  className={cn(
                    "block h-full rounded-[var(--radius-pill)] bg-primary transition-[width] duration-[var(--duration-slow)] ease-[var(--ease-default)] motion-reduce:transition-none"
                  )}
                  style={{ width: `${width}%` }}
                />
              </span>
              <span className="w-12 shrink-0 text-end text-[13px] font-semibold tabular-nums">
                {view === "count" ? formatCount(status.count) : `${share}%`}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
