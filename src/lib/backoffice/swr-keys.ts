/**
 * Shared SWR keys for the backoffice pages. The key must be identical for the
 * page that reads it and the prefetch that warms it, otherwise a hover would
 * fetch into a different slot than the page reads.
 */
export const swrKeys = {
  hariIniBoard: (date: string) => `hari-ini:board:${date}`,
  queue: () => "perlu-ditindak:queue",
  rekap: (from: string, to: string, status?: string) =>
    `rekap:report:${from}:${to}:${status ?? ""}`,
  karyawan: () => "karyawan:roster",
  outlet: () => "outlet:data",
  lainnya: (filters?: string) => `lainnya:activity:${filters ?? ""}`,
  jadwalHealth: () => "jadwal:health",
}

export type BackofficeRouteKey =
  | "hari-ini"
  | "perlu-ditindak"
  | "rekap"
  | "karyawan"
  | "outlet"
  | "lainnya"
