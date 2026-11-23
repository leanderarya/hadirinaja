export type Shift = {
  id: string
  name: string
  start: string
  end: string
  target?: number
  archived?: boolean
}

export type Pattern = {
  shifts: Shift[]
  weeklyShifts: Record<number, string[]>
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
export const EMPLOYEES: Record<string, string[]> = {
  "Kaliceret Tengah": ["Rina", "Dimas", "Sari"],
  "Kaliceret Utara": ["Bayu", "Nina"],
}

const EVERY_DAY = WEEKDAYS.map((day) => day.value)
const INITIAL_WEEK: Record<number, string[]> = {
  1: ["pagi", "tengah", "sore"],
  2: ["pagi", "tengah", "sore"],
  3: ["pagi", "tengah", "sore"],
  4: ["pagi", "tengah", "sore"],
  5: ["pagi", "sore"],
  6: ["pagi", "sore"],
  0: ["pagi", "sore"],
}

export const INITIAL_STATE: PrototypeState = {
  patterns: {
    "Kaliceret Tengah": {
      shifts: [
        { id: "pagi", name: "Pagi", start: "08:00", end: "16:00" },
        { id: "tengah", name: "Tengah", start: "11:00", end: "18:00" },
        { id: "sore", name: "Sore", start: "14:00", end: "22:00" },
      ],
      weeklyShifts: Object.fromEntries(
        EVERY_DAY.map((day) => [day, INITIAL_WEEK[day]])
      ),
    },
    "Kaliceret Utara": {
      shifts: [
        { id: "pagi", name: "Pagi", start: "08:00", end: "16:00" },
        { id: "sore", name: "Sore", start: "14:00", end: "22:00" },
      ],
      weeklyShifts: Object.fromEntries(
        EVERY_DAY.map((day) => [day, ["pagi", "sore"]])
      ),
    },
  },
  schedules: {},
}

type LegacyShift = Shift & {
  effectiveDate?: string
  weekdays?: number[]
  removed?: boolean
}

type LegacyPattern = {
  shifts: LegacyShift[]
  effectiveDate?: string
  weeklyShifts?: Record<number, string[]>
}

type LegacyState = {
  patterns: Record<string, LegacyPattern>
  schedules?: Record<string, SavedSchedule>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value))
}

function legacyRevisionOrder(left: LegacyShift, right: LegacyShift) {
  return (left.effectiveDate ?? "").localeCompare(right.effectiveDate ?? "")
}

export function migrateState(input: unknown): PrototypeState {
  if (!isRecord(input) || !isRecord(input.patterns)) return INITIAL_STATE

  const source = input as unknown as LegacyState
  const patterns: PrototypeState["patterns"] = {}

  for (const [outlet, pattern] of Object.entries(source.patterns)) {
    if (!pattern || !Array.isArray(pattern.shifts)) continue

    const revisions = pattern.shifts as LegacyShift[]
    if (pattern.weeklyShifts) {
      patterns[outlet] = {
        shifts: revisions.map(
          ({
            effectiveDate: _date,
            weekdays: _days,
            removed: _removed,
            ...shift
          }) => shift
        ),
        weeklyShifts: Object.fromEntries(
          EVERY_DAY.map((day) => [day, pattern.weeklyShifts?.[day] ?? []])
        ),
      }
      continue
    }
    const shiftIds = [...new Set(revisions.map((shift) => shift.id))]
    const shifts = shiftIds.flatMap((id) => {
      const latest = revisions
        .filter((shift) => shift.id === id)
        .sort(legacyRevisionOrder)
        .at(-1)
      if (!latest) return []
      const {
        effectiveDate: _effectiveDate,
        weekdays: _weekdays,
        removed,
        ...base
      } = latest
      return [{ ...base, ...(removed ? { archived: true } : {}) }]
    })

    const weeklyShifts: Record<number, string[]> = {}
    for (const day of EVERY_DAY) {
      weeklyShifts[day] = shiftIds.filter((id) => {
        const latest = revisions
          .filter((shift) => shift.id === id)
          .sort(legacyRevisionOrder)
          .at(-1)
        return Boolean(
          latest &&
            !latest.removed &&
            (latest.weekdays ?? EVERY_DAY).includes(day)
        )
      })
    }

    patterns[outlet] = { shifts, weeklyShifts }
  }

  return {
    patterns,
    schedules: isRecord(source.schedules)
      ? (source.schedules as PrototypeState["schedules"])
      : {},
  }
}

export function shiftIds(state: PrototypeState, outlet: string) {
  return (state.patterns[outlet]?.shifts ?? [])
    .filter((shift) => !shift.archived)
    .map((shift) => shift.id)
}

export function shiftIdsForDate(
  state: PrototypeState,
  outlet: string,
  date: string
) {
  const recurring =
    state.patterns[outlet]?.weeklyShifts[weekdayForDate(date)] ?? []
  const savedPrefix = `${outlet}::${date}::`
  const saved = Object.entries(state.schedules)
    .filter(([key]) => key.startsWith(savedPrefix))
    .map(([, schedule]) => schedule.shiftId)
  const ids = [...new Set([...recurring, ...saved])]
  const definitions = state.patterns[outlet]?.shifts ?? []
  return [
    ...definitions
      .filter((shift) => ids.includes(shift.id))
      .map((shift) => shift.id),
    ...ids.filter((id) => !definitions.some((shift) => shift.id === id)),
  ]
}

export function weekdayForDate(date: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) return Number.NaN
  // Treat the input as calendar fields, independent of the machine timezone.
  return new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  ).getUTCDay()
}

export function weekdayLabel(weekdays: number[]) {
  return WEEKDAYS.filter((day) => weekdays.includes(day.value))
    .map((day) => day.label)
    .join(", ")
}

export function weeklyGroups(pattern: Pattern) {
  const groups = new Map<string, { weekdays: number[]; shiftIds: string[] }>()
  for (const day of WEEKDAYS) {
    const shiftIds = (pattern.weeklyShifts[day.value] ?? []).filter((id) =>
      pattern.shifts.some((shift) => shift.id === id && !shift.archived)
    )
    const key = JSON.stringify(shiftIds)
    const group = groups.get(key) ?? { weekdays: [], shiftIds }
    group.weekdays.push(day.value)
    groups.set(key, group)
  }
  return [...groups.values()]
}

export function shiftForDate(
  state: PrototypeState,
  outlet: string,
  date: string,
  shiftId: string
): Shift | undefined {
  if (
    !(
      state.patterns[outlet]?.weeklyShifts[weekdayForDate(date)] ?? []
    ).includes(shiftId)
  ) {
    return undefined
  }
  return state.patterns[outlet]?.shifts.find(
    (shift) => shift.id === shiftId && !shift.archived
  )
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

export function nextShiftDate(
  state: PrototypeState,
  outlet: string,
  fromDate: string,
  shiftId: string
) {
  const [year, month, day] = fromDate.split("-").map(Number)
  for (let offset = 1; offset <= 370; offset++) {
    const candidate = new Date(Date.UTC(year, month - 1, day + offset))
    const date = [
      candidate.getUTCFullYear(),
      String(candidate.getUTCMonth() + 1).padStart(2, "0"),
      String(candidate.getUTCDate()).padStart(2, "0"),
    ].join("-")
    if (shiftForDate(state, outlet, date, shiftId)) return date
  }
  return undefined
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
