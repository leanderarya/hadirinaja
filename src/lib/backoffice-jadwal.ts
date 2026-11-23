export type Shift = {
  id: string
  name: string
  start: string
  end: string
  target?: number
}

export type Pattern = {
  effectiveDate: string
  shifts: Shift[]
}

export type SavedSchedule = {
  shiftId: string
  shiftName: string
  start: string
  end: string
  employees: string[]
  target?: number
}

export type PrototypeState = {
  patterns: Record<string, Pattern>
  schedules: Record<string, SavedSchedule>
}

export const OUTLETS = ["Kaliceret Tengah", "Kaliceret Utara"] as const
export const EMPLOYEES: Record<string, string[]> = {
  "Kaliceret Tengah": ["Rina", "Dimas", "Sari"],
  "Kaliceret Utara": ["Bayu", "Nina"],
}

export const INITIAL_STATE: PrototypeState = {
  patterns: {
    "Kaliceret Tengah": {
      effectiveDate: "2026-11-01",
      shifts: [{ id: "tengah", name: "Tengah", start: "11:00", end: "18:00" }],
    },
    "Kaliceret Utara": {
      effectiveDate: "2026-11-01",
      shifts: [
        { id: "pagi", name: "Pagi", start: "08:00", end: "16:00" },
        { id: "sore", name: "Sore", start: "14:00", end: "22:00" },
      ],
    },
  },
  schedules: {},
}

export function scheduleKey(outlet: string, date: string, shiftId: string) {
  return `${outlet}::${date}::${shiftId}`
}

export function scheduleFor(
  state: PrototypeState,
  outlet: string,
  date: string,
  shiftId: string
): SavedSchedule | undefined {
  const saved = state.schedules[scheduleKey(outlet, date, shiftId)]
  if (saved) return saved
  const pattern = state.patterns[outlet]
  if (!pattern || date < pattern.effectiveDate) return undefined
  const shift = pattern.shifts.find((item) => item.id === shiftId)
  return shift
    ? {
        shiftId: shift.id,
        shiftName: shift.name,
        start: shift.start,
        end: shift.end,
        employees: [],
        target: shift.target,
      }
    : undefined
}

export function statusLabel(schedule: SavedSchedule | undefined) {
  if (!schedule?.employees.length) return "Belum ada karyawan dijadwalkan"
  if (schedule.target === undefined)
    return `${schedule.employees.length} karyawan dijadwalkan`
  const deficit = Math.max(0, schedule.target - schedule.employees.length)
  return deficit
    ? `${schedule.employees.length} dari ${schedule.target} orang dijadwalkan · kurang ${deficit} orang`
    : `${schedule.employees.length} dari ${schedule.target} orang dijadwalkan`
}
