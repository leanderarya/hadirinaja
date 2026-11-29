const PREVIEW_EMPLOYEE_ID = /^(?:k|emp-)(\d{2})$/

export function rekapEmployeeId(employeeId: string) {
  const match = PREVIEW_EMPLOYEE_ID.exec(employeeId)
  return match ? `e${match[1]}` : employeeId
}

export function rekapEmployeeHref(employeeId: string, date?: string) {
  const params = new URLSearchParams({
    employee: rekapEmployeeId(employeeId),
  })
  if (date) params.set("date", date)
  return `/dev-backoffice-rekap?${params}`
}
