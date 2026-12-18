export type WeekdayNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7

export type MinStaffMap = Record<
  "1" | "2" | "3" | "4" | "5" | "6" | "7",
  number | null
>

export type PlannerEntry = {
  employee_id: number
  work_date: string
  status: "work" | "rest" | "unscheduled"
  shift_template_version_id: number | null
}

export type StaffingDay = {
  work_date: string
  target: number | null
  count: number
}

export type StaffingDeficit = {
  work_date: string
  required: number
  assigned: number
  missing: number
}

export type StaffingReport = {
  enabled: boolean
  days: StaffingDay[]
  deficits: StaffingDeficit[]
  conflicts: string[]
  checksum: string | null
}

export type PlannerRevision = {
  revision_id: number
  entries: PlannerEntry[]
  publication_warnings: StaffingDeficit[]
}

export type PlannerEmployee = {
  id: number
  name: string
  assigned_dates: string[]
}

export type PublishedWeekRef = {
  week_start: string
  published_revision_id: number
}

export type PlannerWeek = {
  week_id?: number
  week_start: string
  version: number
  outlet: {
    id: number
    name: string
    weekly_planner_start_on: string | null
    min_staff: MinStaffMap | null
  }
  employees: PlannerEmployee[]
  draft: PlannerRevision | null
  published: PlannerRevision | null
  staffing_report: StaffingReport
  published_weeks: PublishedWeekRef[]
  skipped_count?: number
}

export type ShiftVersion = {
  id: number
  revision: number
  start_time: string
  end_time: string
  crosses_midnight: boolean
  effective_from: string
  template_name?: string | null
}

export type ShiftTemplate = {
  id: number
  name: string
  archived_at?: string | null
  versions: ShiftVersion[]
}

export type SchedulingContext = {
  tenant: { id: number; name: string }
  user: { id: number; name: string }
  roles: string[]
  capabilities: {
    manage_templates: boolean
    manage_schedules: boolean
    manage_policies: boolean
    manage_calendars: boolean
    read_personal_schedule: boolean
  }
  employee_id: number | null
  business_units: Array<{ id: number; name: string }>
  outlets: Array<{ id: number; name: string; business_unit_id: number }>
  employees: Array<{ id: number; name: string }>
  shift_templates: ShiftTemplate[]
}

export type HolidayRef = {
  id: number
  name: string
  region?: string | null
  holiday_date?: string
}

export type CalendarDay = {
  date: string
  timezone: string
  status: "open" | "closed"
  holiday_references: HolidayRef[]
  exception: {
    id: number
    revision: number
    status: "open" | "closed"
  } | null
}

export type CalendarVersion = {
  id: number
  effective_from: string
  timezone: string
  operating_weekdays: number[]
  reason: string | null
}

export type CalendarData = {
  outlet: { id: number; name: string }
  days: CalendarDay[]
  versions: CalendarVersion[] | null
}

export type HolidayListItem = {
  id: number
  holiday_date: string
  name: string
  region?: string | null
}

export type JadwalPanel = "shift" | "holiday" | "min-staff" | null

export type SaveStatus = "idle" | "saving" | "saved" | "unsaved"

export type CellChoice =
  | { kind: "work"; shiftTemplateVersionId: number }
  | { kind: "rest" }
  | { kind: "clear" }

export type SchedulingWeekStatus =
  | "none"
  | "draft"
  | "published"
  | "published_with_draft"

export type SchedulingHealthOutlet = {
  outlet_id: number
  name: string
  active: boolean
  planner_start_on: string | null
  this_week: {
    week_start: string
    status: SchedulingWeekStatus
  }
  next_week: {
    week_start: string
    status: SchedulingWeekStatus
    deficits: StaffingDeficit[]
  }
  unscheduled_employees: Array<{
    employee_id: number
    name: string
    dates: string[]
  }>
  unscheduled_sessions_this_week: number
}

export type SchedulingHealth = {
  generated_at: string
  timezone: string
  outlets: SchedulingHealthOutlet[]
}
