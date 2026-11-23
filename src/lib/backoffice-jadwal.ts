export type Shift = {
  id: string
  name: string
  start: string
  end: string
  target?: number
  effectiveDate: string
  weekdays: number[]
  removed?: boolean
}

export type Pattern = {
  /** Legacy fallback used to migrate the first prototype state. */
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
export const WEEKDAYS = [
  { value: 1, label: "Senin" },
  { value: 2, label: "Selasa" },
  { value: 3, label: "Rabu" },
  { value: 4, label: "Kamis" },
  { value: 5, label: "Jumat" },
  { value: 6, label: "Sabtu" },
  { value: 0, label: "Minggu" },
] as const
const ALL_DAYS = WEEKDAYS.map((day) => day.value)
export const EMPLOYEES: Record<string, string[]> = {
  "Kaliceret Tengah": ["Rina", "Dimas", "Sari"],
  "Kaliceret Utara": ["Bayu", "Nina"],
}

export const INITIAL_STATE: PrototypeState = {
  patterns: {
    "Kaliceret Tengah": {
      effectiveDate: "2026-11-01",
      shifts: [
        {
          id: "tengah",
          name: "Tengah",
          start: "11:00",
          end: "18:00",
          effectiveDate: "2026-11-01",
          weekdays: [...ALL_DAYS],
        },
      ],
    },
    "Kaliceret Utara": {
      effectiveDate: "2026-11-01",
      shifts: [
        {
          id: "pagi",
          name: "Pagi",
          start: "08:00",
          end: "16:00",
          effectiveDate: "2026-11-01",
          weekdays: [...ALL_DAYS],
        },
        {
          id: "sore",
          name: "Sore",
          start: "14:00",
          end: "22:00",
          effectiveDate: "2026-11-01",
          weekdays: [...ALL_DAYS],
        },
      ],
    },
  },
  schedules: {},
}

export function migrateState(state: PrototypeState): PrototypeState {
  return {
    ...state,
    patterns: Object.fromEntries(
      Object.entries(state.patterns).map(([outlet, pattern]) => [
        outlet,
        {
          ...pattern,
          shifts: pattern.shifts.map((shift) => ({
            ...shift,
            effectiveDate: shift.effectiveDate ?? pattern.effectiveDate,
            weekdays: shift.weekdays ?? [...ALL_DAYS],
          })),
        },
      ])
    ),
  }
}

export function shiftIds(state: PrototypeState, outlet: string) {
  return [
    ...new Set((state.patterns[outlet]?.shifts ?? []).map((shift) => shift.id)),
  ]
}

export function shiftForDate(
  state: PrototypeState,
  outlet: string,
  date: string,
  shiftId: string
): Shift | undefined {
  const revision = (state.patterns[outlet]?.shifts ?? [])
    .filter((shift) => shift.id === shiftId && shift.effectiveDate <= date)
    .reduce<Shift | undefined>(
      (current, shift) =>
        !current || shift.effectiveDate >= current.effectiveDate
          ? shift
          : current,
      undefined
    )
  if (
    !revision ||
    revision.removed ||
    !revision.weekdays.includes(new Date(`${date}T12:00:00`).getDay())
  )
    return undefined
  return revision
}

export function latestShift(
  state: PrototypeState,
  outlet: string,
  shiftId: string
) {
  return (state.patterns[outlet]?.shifts ?? [])
    .filter((shift) => shift.id === shiftId)
    .reduce<Shift | undefined>(
      (current, shift) =>
        !current || shift.effectiveDate >= current.effectiveDate
          ? shift
          : current,
      undefined
    )
}

export function nextShiftDate(
  state: PrototypeState,
  outlet: string,
  fromDate: string,
  shiftId: string
) {
  for (let offset = 1; offset <= 370; offset++) {
    const candidate = new Date(`${fromDate}T12:00:00`)
    candidate.setDate(candidate.getDate() + offset)
    const date = [
      candidate.getFullYear(),
      String(candidate.getMonth() + 1).padStart(2, "0"),
      String(candidate.getDate()).padStart(2, "0"),
    ].join("-")
    if (shiftForDate(state, outlet, date, shiftId)) return date
  }
  return undefined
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
  const shift = shiftForDate(state, outlet, date, shiftId)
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
