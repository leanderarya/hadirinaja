export type Session = {
  id: string
  date: string
  checkIn: string
  checkOut: string
  reason?: string
}

export type Employee = {
  id: string
  name: string
  outlet: string
  sessions: Session[]
}

const dates = Array.from({ length: 30 }, (_, index) => {
  const date = new Date(2026, 10, index + 1)
  return date.toISOString().slice(0, 10)
})

const seedEmployees = [
  ["vita", "Vita", "Kaliceret"],
  ["adam", "Adam", "Kaliceret"],
  ["rizal", "Rizal", "Kaliceret"],
  ["intan", "Intan", "Karangawen"],
  ["nejwa", "Nejwa", "Karangawen"],
  ["nejla", "Nejla", "Karangawen"],
] as const

export const INITIAL_EMPLOYEES: Employee[] = seedEmployees.map(
  ([id, name, outlet], employeeIndex) => ({
    id,
    name,
    outlet,
    sessions: dates.flatMap((date, dayIndex) => {
      const inPeriod = dayIndex >= 2 && dayIndex <= 24
      if (!inPeriod || (dayIndex + employeeIndex) % 4 === 0) return []
      const checkIn = `08:${String(4 + ((employeeIndex * 7 + dayIndex * 3) % 50)).padStart(2, "0")}`
      const incomplete =
        (employeeIndex === 0 && dayIndex === 23) ||
        (employeeIndex === 3 && dayIndex === 17)
      return [
        {
          id: `${id}-${date}`,
          date,
          checkIn,
          checkOut: incomplete
            ? ""
            : `17:${String((employeeIndex * 11 + dayIndex * 5) % 60).padStart(2, "0")}`,
        },
      ]
    }),
  })
)

export function sessionMinutes(session: Session) {
  if (!session.checkIn || !session.checkOut) return 0
  const [inHour, inMinute] = session.checkIn.split(":").map(Number)
  const [outHour, outMinute] = session.checkOut.split(":").map(Number)
  return Math.max(0, outHour * 60 + outMinute - inHour * 60 - inMinute)
}

export function employeeTotals(employee: Employee, from: string, to: string) {
  const sessions = employee.sessions.filter(
    ({ date }) => date >= from && date <= to
  )
  const minutes = sessions.reduce(
    (total, session) => total + sessionMinutes(session),
    0
  )
  return {
    days: sessions.length,
    minutes,
    issues: sessions.filter((session) => !session.checkOut).length,
  }
}

export function correctionPayload(
  session: Session,
  checkOut: string,
  reason: string
) {
  return {
    effective_check_out_at: `${session.date}T${checkOut}:00`,
    reason: reason.trim(),
  }
}

export function reconstructionPayload(
  employeeId: number,
  outletId: number,
  date: string,
  checkIn: string,
  checkOut: string,
  reason: string
) {
  return {
    employee_id: employeeId,
    work_date: date,
    effective_check_in_at: `${date}T${checkIn}:00`,
    effective_check_out_at: `${date}T${checkOut}:00`,
    effective_outlet_id: outletId,
    reason: reason.trim(),
  }
}
