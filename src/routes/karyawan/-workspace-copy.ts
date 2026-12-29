import type { KaryawanOutlet } from "./-types"

export function historySummary(
  history: Record<string, number>,
  dates: Record<string, { first_date: string; last_date: string }> = {}
) {
  const labels: Record<string, string> = {
    attendance_days: "hari absen",
    leave_requests: "cuti",
    permission_requests: "izin",
    overtime_requests: "lembur",
    corrections: "koreksi",
    finalizations: "finalisasi",
    past_schedules: "jadwal",
    other_records: "referensi belum dipetakan",
  }
  return (
    Object.entries(history)
      .filter(([, count]) => count > 0)
      .map(([key, count]) => {
        const range = dates[key]
        const dateLabel = range
          ? ` (${formatHistoryRange(range.first_date, range.last_date)})`
          : ""
        return `${count} ${labels[key] ?? key}${dateLabel}`
      })
      .join(" · ") || "Tidak ada riwayat"
  )
}

export function formatHistoryDate(date: string) {
  const [year, month, day] = date.split("-").map(Number)
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
  }).format(new Date(year, month - 1, day))
}

export function formatHistoryRange(first: string, last: string) {
  if (first === last) return formatHistoryDate(first)
  if (first.slice(0, 7) === last.slice(0, 7))
    return `${Number(first.slice(8))}–${formatHistoryDate(last)}`
  return `${formatHistoryDate(first)}–${formatHistoryDate(last)}`
}

export function identityBlockedText(reason: string) {
  if (reason.includes("Owner/Supervisor"))
    return "Cabut peran Owner/Supervisor dulu di Akun & akses."
  if (reason.includes("absen keluar"))
    return "Selesaikan absen keluar dulu di Absen."
  return reason
}

export function supervisorDescription(
  outletIds: readonly string[] | undefined,
  outlets: readonly KaryawanOutlet[]
) {
  if (!outletIds?.length) return "Tampilan Supervisor, hanya baca."
  const names = outletIds
    .map((id) => outlets.find((outlet) => outlet.id === id)?.name)
    .filter(Boolean)
    .join(", ")
  return `Tampilan Supervisor, hanya baca · Outlet yang dapat Anda akses: ${names}`
}
