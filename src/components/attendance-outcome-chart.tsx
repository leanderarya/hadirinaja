import { cn } from "@/lib/utils"

/**
 * Bar chart status kehadiran untuk Ringkasan Laporan.
 *
 * Warna dipakai untuk menandai arti status, bukan dekorasi: hadir (hijau),
 * cuti atau izin (biru), belum ada hasil dan potensi tidak hadir (kuning),
 * serta ketidakhadiran terkonfirmasi (merah). Angka selalu tampil sebagai
 * teks, jadi warna hanya penegas dan bukan satu-satunya pembawa nilai.
 *
 * Urutan baris tetap (bukan urut jumlah) supaya perbandingan antarperiode
 * tidak meloncat saat filter berubah.
 */

type Tone = "success" | "info" | "warning" | "danger" | "neutral"

type StatusRow = {
  value: string
  label: string
  tone: Tone
}

const KNOWN_STATUSES: StatusRow[] = [
  { value: "present", label: "Hadir", tone: "success" },
  {
    value: "exceptional_attendance",
    label: "Kehadiran khusus",
    tone: "success",
  },
  { value: "leave", label: "Cuti", tone: "info" },
  { value: "sick", label: "Sakit", tone: "info" },
  { value: "permission", label: "Izin", tone: "info" },
  {
    value: "no_recorded_outcome",
    label: "Belum ada hasil kehadiran",
    tone: "neutral",
  },
  { value: "potential_absence", label: "Potensi tidak hadir", tone: "warning" },
  {
    value: "confirmed_absence_pending_finalization",
    label: "Ketidakhadiran terkonfirmasi, menunggu penetapan hasil",
    tone: "danger",
  },
]

const TONE_CLASS: Record<Tone, string> = {
  success: "bg-success",
  info: "bg-info",
  warning: "bg-warning",
  danger: "bg-danger-strong",
  neutral: "bg-muted-foreground",
}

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
  const known = new Set(KNOWN_STATUSES.map((status) => status.value))
  const rows = [
    ...KNOWN_STATUSES,
    ...Object.keys(outcomes)
      .filter((value) => !known.has(value))
      .map((value) => ({
        value,
        label: fallbackLabel(value),
        tone: "neutral" as Tone,
      })),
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

  const peak = Math.max(...rows.map((status) => status.count))

  return (
    <ul
      aria-label="Hari kerja karyawan menurut status kehadiran"
      className="flex min-w-0 flex-col gap-4"
    >
      {rows.map((status) => (
        <li className="flex min-w-0 flex-col gap-2" key={status.value}>
          <div className="flex min-w-0 items-baseline justify-between gap-4">
            <span className="min-w-0 text-body">{status.label}</span>
            <span className="shrink-0 text-body font-semibold tabular-nums">
              {formatCount(status.count)}
            </span>
          </div>
          <span
            aria-hidden="true"
            className="block h-2.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-muted"
          >
            <span
              className={cn(
                "block h-full rounded-[var(--radius-pill)]",
                TONE_CLASS[status.tone]
              )}
              style={{
                width: `${Math.max((status.count / peak) * 100, 2)}%`,
              }}
            />
          </span>
        </li>
      ))}
    </ul>
  )
}
