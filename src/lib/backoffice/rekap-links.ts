/**
 * Production Rekap deep link. `employee` and `date` are optional; Rekap opens
 * on today when `date` is omitted.
 */
export function rekapHref({
  employee,
  date,
  from,
  to,
}: {
  employee?: string
  date?: string
  from?: string
  to?: string
} = {}) {
  const params = new URLSearchParams()
  if (employee) params.set("employee", employee)
  if (date) params.set("date", date)
  if (from) params.set("from", from)
  if (to) params.set("to", to)
  const query = params.toString()
  return query ? `/rekap?${query}` : "/rekap"
}

export const PERLU_DITINDAK_HREF = "/perlu-ditindak"
