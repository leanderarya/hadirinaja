import { useLocation, useNavigate } from "@tanstack/react-router"
import { id } from "date-fns/locale"
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { revalidateEmployeeSession } from "@/components/employee/employee-session-store"
import { EmployeeChromePublisher } from "@/components/employee/employee-shell-bridge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { ApiError, apiRequest } from "@/lib/api"
import { getAuthRecoveryPath } from "@/lib/auth-navigation"
import { getCachedSnapshot, revalidate } from "@/lib/backoffice/swr-cache"
import { schedulingSearch } from "@/lib/scheduling-search"
import { cn } from "@/lib/utils"
import { ShiftChanges } from "./-shift-changes"

const SCHEDULING_CONTEXT_KEY = "employee:scheduling:context"

type OutletOption = { id: number; name: string; business_unit_id: number }

type PersonalSchedulingContext = {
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
  outlets: OutletOption[]
  employees: Array<{ id: number; name: string }>
}

type PersonalClock = {
  server_time: string
  timezone: string
  work_date: string
}

type EffectiveDay = {
  employee_id: number
  tenant_id: number
  work_date: string
  status: "scheduled" | "rest" | "unscheduled"
  outlet: { id: number; name: string } | null
  timezone: string
  shift: {
    template_id: number
    version_id: number
    revision: number
    name: string | null
    start_time: string
    end_time: string
    crosses_midnight: boolean
  } | null
  scheduled_start: string | null
  scheduled_end: string | null
  policy: {
    tenant_version_id: number | null
    outlet_version_id: number | null
    effective: unknown
  }
  provenance: {
    source: string
    entry_id?: number | null
    schedule_rule_id: number | null
    exception_id: number | null
  }
  holiday_references: Array<{ id: number; name: string; region: string | null }>
  outlet_operating: boolean | null
  conflicts: string[]
}

function isManagerRole(roles: string[]) {
  return roles.some((role) => role === "owner" || role === "supervisor")
}

export function SchedulingPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const currentHash = useLocation({
    select: (loc) => loc.hash.replace(/^#/, ""),
  })
  const searchRef = useRef(location.search)
  searchRef.current = location.search
  const hashRef = useRef(currentHash)
  hashRef.current = currentHash
  const redirectedKebijakanRef = useRef(false)
  if (
    currentHash === "kebijakan" ||
    window.location.hash.replace(/^#/, "") === "kebijakan"
  ) {
    redirectedKebijakanRef.current = true
  }

  const [context, setContext] = useState<PersonalSchedulingContext | null>(null)
  const [organizationName, setOrganizationName] = useState("")
  const [personalWeekStart, setPersonalWeekStart] = useState<string | null>(
    null
  )
  const personalWeekManuallySelected = useRef(false)
  const [personalClock, setPersonalClock] = useState<PersonalClock | null>(null)
  const [personalClockLoading, setPersonalClockLoading] = useState(false)
  const [personalClockError, setPersonalClockError] = useState("")
  const [personalTodayDay, setPersonalTodayDay] = useState<EffectiveDay | null>(
    null
  )
  const [personalTodayError, setPersonalTodayError] = useState("")
  const [personalDays, setPersonalDays] = useState<EffectiveDay[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const pageDataRequest = useRef(0)

  const redirectManagerToJadwal = useCallback(() => {
    if (
      redirectedKebijakanRef.current ||
      hashRef.current === "kebijakan" ||
      window.location.hash.replace(/^#/, "") === "kebijakan"
    ) {
      return
    }
    const parsed = schedulingSearch(searchRef.current)
    void navigate({
      to: "/jadwal",
      search: {
        ...(parsed.outletId ? { outlet: parsed.outletId } : {}),
        ...(parsed.week ? { week: parsed.week } : {}),
      },
      replace: true,
    })
  }, [navigate])

  const isPersonalSchedule = Boolean(
    context &&
      context.employee_id !== null &&
      !context.capabilities.manage_schedules
  )
  const personalToday = personalClock
    ? workDateInTimezone(personalClock.server_time, personalClock.timezone)
    : null
  const weekStart = personalWeekStart ?? ""
  const activeRequestKey = `${context?.tenant.id}:${context?.user.id}:${weekStart}`
  const activeKeyRef = useRef(activeRequestKey)
  activeKeyRef.current = activeRequestKey

  function changeWeek(value: string) {
    if (!value) return
    const monday = mondayOf(value)
    personalWeekManuallySelected.current =
      !personalToday || mondayOf(personalToday) !== monday
    setPersonalWeekStart(monday)
  }

  useEffect(() => {
    const update = (hash = currentHash || window.location.hash) => {
      if (hash.replace(/^#/, "") === "kebijakan") {
        redirectedKebijakanRef.current = true
        void navigate({ to: "/outlet", replace: true })
      }
    }
    update(currentHash)
    const onHashChange = () => update(window.location.hash)
    window.addEventListener("hashchange", onHashChange)
    return () => window.removeEventListener("hashchange", onHashChange)
  }, [currentHash, navigate])

  const loadPageData = useCallback(
    async (current: PersonalSchedulingContext, currentWeek: string) => {
      if (
        !current.capabilities.manage_schedules &&
        current.employee_id !== null &&
        (!currentWeek || !personalToday)
      ) {
        return
      }
      const requestKey = `${current.tenant.id}:${current.user.id}:${currentWeek}`
      if (activeKeyRef.current !== requestKey) return
      const generation = ++pageDataRequest.current
      const isCurrent = () =>
        generation === pageDataRequest.current &&
        activeKeyRef.current === requestKey
      setLoading(true)
      setError("")

      try {
        if (current.employee_id === null) {
          setError("Akun ini belum terhubung ke jadwal pribadi.")
          return
        }
        const todayWorkDate = personalToday
        if (!todayWorkDate) throw new Error("Server date unavailable")
        const loadPersonalWeek = (weekStartDate: string) =>
          apiRequest<{
            week_start: string
            days: EffectiveDay[]
          }>(`/management/scheduling/me/week?week_start=${weekStartDate}`)
        const result = await loadPersonalWeek(currentWeek)
        if (!isCurrent()) return
        if (result.week_start !== currentWeek || !Array.isArray(result.days)) {
          throw new Error("Personal schedule week response mismatch")
        }
        setPersonalDays(result.days)

        const currentTodayWeek = mondayOf(todayWorkDate)
        if (currentWeek === currentTodayWeek) {
          const todayMatch = uniqueDayForWorkDate(result.days, todayWorkDate)
          setPersonalTodayDay(todayMatch.day)
          setPersonalTodayError(
            todayMatch.duplicate
              ? "Data jadwal hari ini berulang dan belum dapat dipastikan."
              : ""
          )
        } else {
          try {
            const todayResult = await loadPersonalWeek(currentTodayWeek)
            if (!isCurrent()) return
            if (
              todayResult.week_start !== currentTodayWeek ||
              !Array.isArray(todayResult.days)
            ) {
              throw new Error("Today schedule response mismatch")
            }
            const todayMatch = uniqueDayForWorkDate(
              todayResult.days,
              todayWorkDate
            )
            setPersonalTodayDay(todayMatch.day)
            setPersonalTodayError(
              todayMatch.duplicate
                ? "Data jadwal hari ini berulang dan belum dapat dipastikan."
                : ""
            )
          } catch {
            if (!isCurrent()) return
            setPersonalTodayDay(null)
            setPersonalTodayError("Jadwal hari ini belum dapat dimuat.")
          }
        }
      } catch (caught) {
        if (!isCurrent()) return
        setPersonalDays([])
        const recovery = getAuthRecoveryPath(caught)
        if (recovery) {
          window.location.assign(recovery)
          return
        }
        setError(
          caught instanceof ApiError
            ? caught.message
            : "Jadwal dan aturan absen belum dapat dimuat. Coba muat ulang halaman."
        )
      } finally {
        if (isCurrent()) setLoading(false)
      }
    },
    [personalToday]
  )

  useEffect(() => {
    let cancelled = false

    async function bootstrap() {
      const generation = pageDataRequest.current
      try {
        const sessionSnapshot = await revalidateEmployeeSession()
        if (sessionSnapshot.state.status !== "ready") {
          if (!cancelled) {
            setError("Sesi atau organisasi aktif belum dapat dimuat.")
          }
          return
        }
        const session = sessionSnapshot.state.session
        if (!session.active_membership) {
          // The shared session store redirects for a missing membership;
          // this guard only covers a late resolving session.
          window.location.assign("/select-tenant")
          return
        }
        if (
          redirectedKebijakanRef.current ||
          hashRef.current === "kebijakan" ||
          window.location.hash.replace(/^#/, "") === "kebijakan"
        ) {
          return
        }
        if (isManagerRole(session.active_membership.roles)) {
          redirectManagerToJadwal()
          return
        }
        setOrganizationName(session.active_membership.tenant?.name ?? "")

        // A revisited tab renders its last known context at once; the fetch
        // below refreshes it in the background.
        const cachedContext = getCachedSnapshot<PersonalSchedulingContext>(
          SCHEDULING_CONTEXT_KEY
        )
        if (
          cachedContext.data &&
          !cancelled &&
          generation === pageDataRequest.current
        ) {
          if (cachedContext.data.capabilities.manage_schedules) {
            redirectManagerToJadwal()
            return
          }
          setContext(cachedContext.data)
          setLoading(false)
        }
        const nextContext = await revalidate(
          SCHEDULING_CONTEXT_KEY,
          () =>
            apiRequest<PersonalSchedulingContext>(
              "/management/scheduling/context"
            ),
          { force: true }
        )
        if (cancelled || generation !== pageDataRequest.current) return
        if (nextContext.capabilities.manage_schedules) {
          redirectManagerToJadwal()
          return
        }
        setContext(nextContext)
      } catch (caught) {
        if (
          caught instanceof ApiError &&
          (caught.status === 401 || caught.status === 419)
        ) {
          window.location.assign("/login?expired=1")
          return
        }
        if (!cancelled) {
          setError("Sesi atau organisasi aktif belum dapat dimuat.")
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void bootstrap()
    const expireSession = () => window.location.assign("/login?expired=1")
    window.addEventListener("hadirinaja:session-expired", expireSession)

    return () => {
      cancelled = true
      window.removeEventListener("hadirinaja:session-expired", expireSession)
    }
  }, [redirectManagerToJadwal])

  useEffect(() => {
    if (
      !context ||
      context.employee_id === null ||
      context.capabilities.manage_schedules
    ) {
      return
    }

    let cancelled = false
    let requestActive = false
    let refreshTimer = 0

    const refreshServerClock = async () => {
      if (requestActive || cancelled) return
      requestActive = true
      setPersonalClockLoading(true)
      try {
        const result = await apiRequest<{
          server_time?: unknown
          schedule?: { timezone?: unknown } | null
        }>("/attendance/me")
        if (cancelled) return
        const serverTime =
          typeof result.server_time === "string" &&
          Number.isFinite(Date.parse(result.server_time))
            ? result.server_time
            : null
        const timezone =
          typeof result.schedule?.timezone === "string" &&
          isValidTimezone(result.schedule.timezone)
            ? result.schedule.timezone
            : null
        if (!serverTime || !timezone) {
          setPersonalClockError("Tanggal hari ini belum dapat dimuat.")
          setPersonalClock(null)
          return
        }
        const workDate = workDateInTimezone(serverTime, timezone)
        if (!workDate) {
          setPersonalClockError("Tanggal hari ini belum dapat dimuat.")
          setPersonalClock(null)
          return
        }
        setPersonalClock({
          server_time: serverTime,
          timezone,
          work_date: workDate,
        })
        setPersonalWeekStart((current) =>
          !personalWeekManuallySelected.current
            ? mondayOf(workDate)
            : (current ?? mondayOf(workDate))
        )
        setPersonalClockError("")
      } catch (caught) {
        if (cancelled) return
        const recovery = getAuthRecoveryPath(caught)
        if (recovery) {
          window.location.assign(recovery)
          return
        }
        setPersonalClockError("Tanggal hari ini belum dapat dimuat.")
        setPersonalClock(null)
      } finally {
        if (!cancelled) {
          requestActive = false
          setPersonalClockLoading(false)
          refreshTimer = window.setTimeout(
            () => void refreshServerClock(),
            5 * 60 * 1000
          )
        }
      }
    }

    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") {
        window.clearTimeout(refreshTimer)
        void refreshServerClock()
      }
    }

    void refreshServerClock()
    document.addEventListener("visibilitychange", refreshWhenVisible)
    window.addEventListener("focus", refreshWhenVisible)
    return () => {
      cancelled = true
      window.clearTimeout(refreshTimer)
      document.removeEventListener("visibilitychange", refreshWhenVisible)
      window.removeEventListener("focus", refreshWhenVisible)
    }
  }, [context])

  useEffect(() => {
    if (
      !context ||
      currentHash === "kebijakan" ||
      (isPersonalSchedule && (!personalToday || !weekStart))
    ) {
      return
    }
    if (context.capabilities.manage_schedules) {
      redirectManagerToJadwal()
      return
    }
    void loadPageData(context, weekStart)
    return () => {
      ++pageDataRequest.current
    }
  }, [
    context,
    loadPageData,
    weekStart,
    currentHash,
    isPersonalSchedule,
    personalToday,
    redirectManagerToJadwal,
  ])

  if (loading && !context) {
    return (
      <main className="flex min-h-svh items-center justify-center text-body text-muted-foreground">
        Memuat jadwal…
      </main>
    )
  }

  if (!context) {
    return (
      <>
        <EmployeeChromePublisher />
        <Alert className="max-w-lg" variant="destructive">
          <AlertTitle>Jadwal belum dapat dibuka</AlertTitle>
          <AlertDescription>
            {error || "Periksa sesi dan organisasi aktif Anda."}
          </AlertDescription>
        </Alert>
      </>
    )
  }

  return (
    <>
      <EmployeeChromePublisher
        outletContext={
          context.outlets.length === 1
            ? {
                outlets: [
                  {
                    id: context.outlets[0].id,
                    name: context.outlets[0].name,
                  },
                ],
                selectedOutletId: context.outlets[0].id,
              }
            : undefined
        }
      />
      <div className="flex flex-col gap-5">
        <header className="employee-schedule-heading">
          <h1 className="text-title">Jadwal</h1>
        </header>
        {error ? (
          <Alert variant="destructive">
            <AlertTitle>Jadwal belum dapat dimuat</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
            <Button
              variant="outline"
              onClick={() => void loadPageData(context, weekStart)}
            >
              Coba lagi
            </Button>
          </Alert>
        ) : (
          <PersonalSchedule
            days={personalDays}
            organizationName={organizationName}
            loading={loading}
            clockLoading={personalClockLoading}
            clockError={personalClockError}
            todayError={personalTodayError}
            today={personalToday}
            todayDay={
              personalTodayDay?.work_date === personalToday
                ? personalTodayDay
                : null
            }
            onWeekChange={changeWeek}
            weekStart={weekStart}
          />
        )}
        {context.employee_id !== null ? (
          <ShiftChanges
            key={`${context.tenant.id}:${context.user.id}:${context.employee_id}`}
            employeeId={context.employee_id}
            days={personalDays}
            onChanged={() => {
              void loadPageData(context, weekStart)
            }}
          />
        ) : null}
      </div>
    </>
  )
}

function PersonalSchedule({
  days,
  organizationName,
  loading,
  clockLoading,
  clockError,
  todayError,
  today,
  todayDay,
  onWeekChange,
  weekStart,
}: {
  days: EffectiveDay[]
  organizationName: string
  loading: boolean
  clockLoading: boolean
  clockError: string
  todayError: string
  today: string | null
  todayDay: EffectiveDay | null
  onWeekChange?: (value: string) => void
  weekStart: string
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [selectedDay, setSelectedDay] = useState<{
    workDate: string
    day: EffectiveDay | null
    ambiguous: boolean
  } | null>(null)
  const [widePanel, setWidePanel] = useState(false)
  const detailOpener = useRef<HTMLButtonElement | null>(null)
  const restoreFocus = useRef(false)
  const groupedDays = new Map<string, EffectiveDay[]>()
  for (const day of days) {
    const group = groupedDays.get(day.work_date) ?? []
    group.push(day)
    groupedDays.set(day.work_date, group)
  }
  const weekEnd = weekStart ? addDays(weekStart, 6) : ""
  const weekDates = weekStart
    ? Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
    : []
  const previousWeek = weekStart ? addDays(weekStart, -7) : ""
  const nextWeek = weekStart ? addDays(weekStart, 7) : ""

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return
    const query = window.matchMedia("(min-width: 768px)")
    const update = () => setWidePanel(query.matches)
    update()
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])

  useEffect(() => {
    if (selectedDay || !restoreFocus.current) return
    restoreFocus.current = false
    const restore = () => detailOpener.current?.focus()
    if (typeof window.requestAnimationFrame === "function")
      window.requestAnimationFrame(restore)
    else window.setTimeout(restore, 0)
  }, [selectedDay])

  function openDay(
    workDate: string,
    day: EffectiveDay | null,
    ambiguous: boolean,
    trigger: HTMLButtonElement
  ) {
    detailOpener.current = trigger
    setSelectedDay({ workDate, day, ambiguous })
  }

  function closeDay() {
    restoreFocus.current = true
    setSelectedDay(null)
  }

  function selectCalendarDate(date: Date | undefined) {
    if (!date || !onWeekChange) return
    const selectedDate = calendarDateString(date)
    onWeekChange(mondayOf(selectedDate))
    setPickerOpen(false)
  }

  const todaySummary = describePersonalDay(
    todayDay,
    Boolean(todayDay && hasContradictoryDayShape(todayDay))
  )
  const organizationDoesNotUseSchedules =
    weekDates.length === 7 &&
    weekDates.every((date) => {
      const matches = groupedDays.get(date) ?? []
      return (
        matches.length === 1 &&
        matches[0].status === "unscheduled" &&
        matches[0].provenance.source === "none" &&
        matches[0].conflicts.length === 0
      )
    })
  const selectedGroup = selectedDay
    ? (groupedDays.get(selectedDay.workDate) ?? [])
    : []
  const selected = selectedDay
    ? {
        ...selectedDay,
        day:
          selectedDay.ambiguous || selectedGroup.length > 1
            ? null
            : (selectedGroup[0] ?? selectedDay.day),
        ambiguous: selectedDay.ambiguous || selectedGroup.length > 1,
      }
    : null

  const dayDetails = selected ? (
    <PersonalScheduleDayDetails
      ambiguous={selected.ambiguous}
      day={selected.day}
      workDate={selected.workDate}
    />
  ) : null

  return (
    <div className="flex flex-col gap-5">
      <section
        aria-labelledby="personal-today-title"
        className="rounded-xl border border-border bg-primary/5 p-4"
        data-personal-today="true"
      >
        <h2 className="text-label text-primary" id="personal-today-title">
          Hari ini
        </h2>
        <p className="mt-1 text-caption text-muted-foreground">
          {today
            ? formatWorkDateLong(today)
            : "Tanggal hari ini belum tersedia"}
        </p>
        <p className="mt-3 text-title">
          {today
            ? todayError
              ? "Jadwal hari ini belum dapat dimuat"
              : todayDay?.status === "scheduled" &&
                  todaySummary.kind === "scheduled"
                ? todayDay.shift?.name || "Shift"
                : personalDaySummary(todayDay, todaySummary, clockLoading)
            : clockLoading
              ? "Memuat jadwal hari ini…"
              : "Tanggal hari ini belum dapat dipastikan"}
        </p>
        {todayDay?.status === "scheduled" &&
        todaySummary.kind === "scheduled" ? (
          <div className="mt-1 flex flex-col gap-0.5">
            <p className="text-body tabular-nums">
              {formatPersonalScheduleTime(todayDay)}
            </p>
            {todayDay.outlet?.name ? (
              <p className="text-caption text-muted-foreground">
                {todayDay.outlet.name}
              </p>
            ) : null}
          </div>
        ) : null}
        {todayError || clockError ? (
          <p className="mt-2 text-caption text-destructive" role="status">
            {todayError || clockError}
          </p>
        ) : null}
      </section>

      <section
        aria-labelledby="personal-week-title"
        className="flex flex-col gap-3"
      >
        <h2 className="text-subtitle" id="personal-week-title">
          Jadwal mingguan
        </h2>
        <div
          className="relative mx-auto flex min-h-11 w-full max-w-sm items-center justify-center"
          data-personal-week-navigation="true"
        >
          <Button
            aria-label="Minggu sebelumnya"
            className="absolute left-0 top-1/2 size-11 -translate-y-1/2 rounded-md"
            disabled={!onWeekChange || loading || !weekStart}
            onClick={() => onWeekChange?.(previousWeek)}
            size="icon"
            variant="ghost"
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger
              render={
                <Button
                  aria-label={
                    weekStart
                      ? `Pilih tanggal untuk minggu ${formatWorkDateLong(weekStart)} sampai ${formatWorkDateLong(weekEnd)}`
                      : "Tanggal minggu belum tersedia"
                  }
                  className="min-h-11 min-w-0 max-w-[calc(100%-6rem)] justify-center gap-2 rounded-md px-2 text-label"
                  disabled={!onWeekChange || loading || !weekStart}
                  variant="ghost"
                />
              }
            >
              <span className="truncate">
                {weekStart
                  ? formatWeekRange(weekStart, weekEnd)
                  : "Memuat minggu"}
              </span>
              <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
            </PopoverTrigger>
            <PopoverContent
              align="center"
              className="max-h-[var(--available-height)] w-auto max-w-[calc(100vw-1rem)] gap-2 overflow-y-auto rounded-lg p-2"
              sideOffset={6}
            >
              <PopoverHeader className="px-2 pt-1">
                <PopoverTitle>Pilih tanggal</PopoverTitle>
                <PopoverDescription>
                  Minggu dimulai pada hari Senin.
                </PopoverDescription>
              </PopoverHeader>
              {weekStart ? (
                <Calendar
                  autoFocus
                  className="[--cell-radius:6px] [--cell-size:2.5rem]"
                  defaultMonth={dateFromWorkDate(weekStart)}
                  labels={{
                    labelDayButton: (date, modifiers) =>
                      `${modifiers.today ? "Hari ini, " : ""}${new Intl.DateTimeFormat(
                        "id-ID",
                        {
                          weekday: "long",
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        }
                      ).format(date)}${modifiers.selected ? ", dipilih" : ""}`,
                    labelNav: () => "Navigasi kalender",
                    labelNext: () => "Bulan berikutnya",
                    labelPrevious: () => "Bulan sebelumnya",
                  }}
                  locale={id}
                  mode="single"
                  onSelect={selectCalendarDate}
                  required
                  selected={dateFromWorkDate(weekStart)}
                  weekStartsOn={1}
                />
              ) : null}
            </PopoverContent>
          </Popover>
          <Button
            aria-label="Minggu berikutnya"
            className="absolute right-0 top-1/2 size-11 -translate-y-1/2 rounded-md"
            disabled={!onWeekChange || loading || !weekStart}
            onClick={() => onWeekChange?.(nextWeek)}
            size="icon"
            variant="ghost"
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
        {organizationDoesNotUseSchedules ? (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-border bg-surface p-4">
            <p className="text-body text-muted-foreground" role="status">
              {organizationName || "Organisasi"} belum memakai jadwal di
              aplikasi. Absen tetap bisa dilakukan kapan saja.
            </p>
            <Button
              className="min-h-11"
              nativeButton={false}
              render={<a href="/attendance" />}
              variant="outline"
            >
              Buka halaman absen
            </Button>
          </div>
        ) : null}
        {loading ? (
          <p className="text-body text-muted-foreground" role="status">
            Memuat jadwal minggu ini…
          </p>
        ) : !weekStart ? (
          <p className="text-body text-muted-foreground" role="status">
            {clockError ||
              "Tanggal hari ini belum tersedia untuk memuat jadwal."}
          </p>
        ) : (
          <div
            className="divide-y divide-border border-y border-border"
            data-personal-week-list="true"
          >
            {weekDates.map((date) => {
              const matchingDays = groupedDays.get(date) ?? []
              const ambiguous = matchingDays.length > 1
              const day = matchingDays.length === 1 ? matchingDays[0] : null
              const description = describePersonalDay(
                day,
                ambiguous || Boolean(day && hasContradictoryDayShape(day))
              )
              return (
                <button
                  aria-haspopup="dialog"
                  className="flex min-h-[4.5rem] w-full items-center justify-between gap-3 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  key={date}
                  onClick={(event) =>
                    openDay(date, day, ambiguous, event.currentTarget)
                  }
                  type="button"
                >
                  <span className="min-w-0">
                    <span className="block text-label">
                      {today === date ? "Hari ini · " : ""}
                      {formatWorkDate(date)}
                    </span>
                    <span className="mt-1 block truncate text-caption text-muted-foreground">
                      {personalDaySummary(day, description, false)}
                      {day?.status === "scheduled" && day.outlet?.name
                        ? ` · ${day.outlet.name}`
                        : ""}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "shrink-0 text-caption",
                      description.kind === "uncertain"
                        ? "text-destructive"
                        : "text-muted-foreground"
                    )}
                  >
                    {description.label}
                  </span>
                  <span className="sr-only">Lihat detail</span>
                </button>
              )
            })}
          </div>
        )}
      </section>
      <Button
        className="min-h-11 w-full"
        nativeButton={false}
        render={<a href="/attendance" />}
      >
        Catat kehadiran
      </Button>

      {selected ? (
        widePanel ? (
          <Sheet
            modal={false}
            open
            onOpenChange={(open) => !open && closeDay()}
          >
            <SheetContent
              className="w-full overflow-hidden pb-[env(safe-area-inset-bottom)] sm:max-w-md"
              side="right"
            >
              <SheetHeader className="gap-1 border-b border-border px-5 pb-3 pt-5 pr-14">
                <SheetTitle>{`Jadwal · ${formatWorkDateLong(selected.workDate)}`}</SheetTitle>
              </SheetHeader>
              {dayDetails}
            </SheetContent>
          </Sheet>
        ) : (
          <Drawer open onOpenChange={(open) => !open && closeDay()}>
            <DrawerContent className="max-h-[86dvh] overflow-hidden rounded-t-lg pb-0 before:rounded-lg">
              <DrawerHeader className="border-b border-border px-5 pb-3 pt-2 text-left">
                <DrawerTitle>{`Jadwal · ${formatWorkDateLong(selected.workDate)}`}</DrawerTitle>
              </DrawerHeader>
              {dayDetails}
            </DrawerContent>
          </Drawer>
        )
      ) : null}
    </div>
  )
}

function PersonalScheduleDayDetails({
  ambiguous,
  day,
  workDate,
}: {
  ambiguous: boolean
  day: EffectiveDay | null
  workDate: string
}) {
  const description = describePersonalDay(
    day,
    ambiguous || Boolean(day && hasContradictoryDayShape(day))
  )
  const provenance = day?.provenance.source
    ? (scheduleProvenanceLabel[day.provenance.source] ??
      "Sumber jadwal tercatat")
    : "Sumber jadwal belum tersedia"

  return (
    <div
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3"
      data-personal-day-detail-scroll="true"
    >
      <Badge
        variant={
          description.kind === "uncertain"
            ? "destructive"
            : description.kind === "scheduled"
              ? "secondary"
              : "outline"
        }
      >
        {description.label}
      </Badge>
      {ambiguous ? (
        <p className="mt-2 text-body text-muted-foreground">
          Ada lebih dari satu catatan untuk tanggal ini. Jadwal belum dapat
          dipastikan.
        </p>
      ) : day ? (
        <div className="mt-3 divide-y divide-border">
          {day.status === "scheduled" && description.kind === "scheduled" ? (
            <div className="py-3">
              <p className="text-title tabular-nums">
                {formatPersonalScheduleTime(day)}
              </p>
              {day.shift?.name ? (
                <p className="mt-1 text-body">{day.shift.name}</p>
              ) : null}
            </div>
          ) : null}
          <DetailValue label="Tanggal kerja" value={formatWorkDateLong(workDate)} />
          <DetailValue
            label="Outlet"
            value={day.outlet?.name ?? "Belum ditentukan"}
          />
          <DetailValue
            label="Zona waktu"
            value={day.timezone || "Belum tersedia"}
          />
          <DetailValue label="Sumber" value={provenance} />
          {day.outlet_operating !== null ? (
            <DetailValue
              label="Status Outlet"
              value={day.outlet_operating ? "Beroperasi" : "Tutup"}
            />
          ) : null}
          {day.holiday_references.length ? (
            <div className="py-3">
              <p className="text-caption text-muted-foreground">
                Referensi hari libur
              </p>
              <ul className="mt-1 list-inside list-disc text-body">
                {day.holiday_references.map((holiday) => (
                  <li key={holiday.id}>
                    {holiday.name}
                    {holiday.region ? ` · ${holiday.region}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {day.conflicts.length ? (
            <div className="py-3">
              <p className="text-caption text-destructive">
                Jadwal perlu diperiksa
              </p>
              <ul className="mt-1 list-inside list-disc text-body">
                {day.conflicts.map((conflict) => (
                  <li key={conflict}>{conflictLabel(conflict)}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="mt-2 text-body text-muted-foreground">
          {ambiguous
            ? "Data jadwal berulang ditemukan dan belum dapat dipastikan."
            : "Data jadwal untuk tanggal ini belum tersedia. Ini tidak berarti hari libur."}
        </p>
      )}
    </div>
  )
}

function DetailValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="py-3">
      <p className="text-caption text-muted-foreground">{label}</p>
      <p className="mt-1 break-words text-body">{value}</p>
    </div>
  )
}

const scheduleProvenanceLabel: Record<string, string> = {
  none: "Belum ada sumber jadwal",
  weekly_rule: "Aturan mingguan",
  date_exception: "Perubahan tanggal",
  published_roster: "Jadwal terbit",
  planner_unpublished: "Jadwal belum diterbitkan",
  outlet_filter: "Jadwal per Outlet",
}

function personalDayDescription(
  day: EffectiveDay | null,
  uncertain = false
): {
  kind: "scheduled" | "rest" | "unscheduled" | "unknown" | "uncertain"
  label: string
} {
  if (!day)
    return {
      kind: uncertain ? "uncertain" : "unknown",
      label: uncertain ? "Perlu dipastikan" : "Belum tersedia",
    }
  if (uncertain || day.conflicts.length > 0)
    return { kind: "uncertain", label: "Perlu dipastikan" }
  if (day.status === "scheduled") {
    if (
      !day.scheduled_start ||
      !day.scheduled_end ||
      !day.shift ||
      !isValidTimezone(day.timezone)
    )
      return { kind: "uncertain", label: "Perlu dipastikan" }
    return { kind: "scheduled", label: "Terjadwal" }
  }
  if (day.status === "rest") return { kind: "rest", label: "Libur" }
  if (day.status === "unscheduled")
    return { kind: "unscheduled", label: "Belum dijadwalkan" }
  return { kind: "uncertain", label: "Perlu dipastikan" }
}

function describePersonalDay(day: EffectiveDay | null, uncertain = false) {
  return personalDayDescription(day, uncertain)
}

function uniqueDayForWorkDate(days: EffectiveDay[], workDate: string) {
  const matches = days.filter((day) => day.work_date === workDate)
  return {
    day: matches.length === 1 ? matches[0] : null,
    duplicate: matches.length > 1,
  }
}

function personalDaySummary(
  day: EffectiveDay | null,
  description: ReturnType<typeof describePersonalDay>,
  loading: boolean
) {
  if (loading && !day) return "Memuat jadwal…"
  if (description.kind === "scheduled" && day)
    return `${day.shift?.name || "Shift"} · ${formatPersonalScheduleTime(day)}`
  if (description.kind === "rest") return "Hari libur terkonfirmasi"
  if (description.kind === "unscheduled") return "Belum dijadwalkan"
  if (description.kind === "uncertain") return "Jadwal belum dapat dipastikan"
  return "Jadwal belum tersedia"
}

function hasContradictoryDayShape(day: EffectiveDay) {
  if (day.conflicts?.length) return true
  const hasTime = Boolean(day.scheduled_start || day.scheduled_end)
  const hasShift = Boolean(day.shift)
  if (day.status === "scheduled")
    return !day.scheduled_start || !day.scheduled_end || !day.shift
  if (day.status === "rest" || day.status === "unscheduled")
    return hasTime || hasShift
  return true
}

function formatPersonalScheduleTime(day: EffectiveDay) {
  if (
    !day.scheduled_start ||
    !day.scheduled_end ||
    !isValidTimezone(day.timezone)
  )
    return "Jam belum tersedia"
  const start = formatInstant(day.scheduled_start, day.timezone)
  const end = formatInstant(day.scheduled_end, day.timezone)
  const endDate = workDateInTimezone(day.scheduled_end, day.timezone)
  const nextDate = endDate && endDate !== day.work_date
  return `${start}–${end}${nextDate ? ` · ${formatWorkDateLong(endDate)}` : ""}`
}

function formatWorkDateLong(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`))
}

function dateFromWorkDate(value: string) {
  const [year, month, day] = value.split("-").map(Number)
  return new Date(year, month - 1, day, 12)
}

function calendarDateString(value: Date) {
  const year = value.getFullYear()
  const month = String(value.getMonth() + 1).padStart(2, "0")
  const day = String(value.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function workDateInTimezone(value: string, timezone: string): string | null {
  if (!Number.isFinite(Date.parse(value)) || !isValidTimezone(timezone))
    return null
  const parts = new Intl.DateTimeFormat("en-CA", {
    day: "2-digit",
    month: "2-digit",
    timeZone: timezone,
    year: "numeric",
  }).formatToParts(new Date(value))
  const get = (type: string) => parts.find((part) => part.type === type)?.value
  const year = get("year")
  const month = get("month")
  const day = get("day")
  return year && month && day ? `${year}-${month}-${day}` : null
}

function isValidTimezone(value: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date(0))
    return true
  } catch {
    return false
  }
}

function formatWeekRange(start: string, end: string): string {
  const startDate = new Date(`${start}T00:00:00`)
  const endDate = new Date(`${end}T00:00:00`)
  const sameMonth =
    startDate.getMonth() === endDate.getMonth() &&
    startDate.getFullYear() === endDate.getFullYear()
  const month = new Intl.DateTimeFormat("id-ID", { month: "short" })
  return sameMonth
    ? `${startDate.getDate()}–${endDate.getDate()} ${month.format(endDate)}`
    : `${startDate.getDate()} ${month.format(startDate)} – ${endDate.getDate()} ${month.format(endDate)}`
}

function formatWorkDate(value: string): string {
  const date = new Date(`${value}T00:00:00`)
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date)
}

function formatInstant(value: string | null, timezone: string): string {
  if (!value) return "-"
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone,
  }).format(new Date(value))
}

function conflictLabel(value: string): string {
  const labels: Record<string, string> = {
    contradictory_schedule_rules: "Aturan jadwal bertentangan",
    shift_template_not_effective: "Versi shift belum berlaku",
    invalid_shift_interval: "Rentang shift tidak valid",
    employee_not_assigned_to_outlet: "Penugasan outlet tidak mencakup shift",
    outlet_closed: "Shift bertabrakan dengan outlet tutup",
    attendance_policy_missing: "Aturan absen efektif belum tersedia",
    invalid_local_time: "Jam lokal ambigu pada perubahan zona waktu",
  }
  return labels[value] ?? "Konflik jadwal"
}

function mondayOf(value: string): string {
  const date = new Date(`${value}T00:00:00`)
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
  return localDateString(date)
}

function addDays(value: string, amount: number): string {
  const date = new Date(`${value}T00:00:00`)
  date.setDate(date.getDate() + amount)
  return localDateString(date)
}

function localDateString(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}
