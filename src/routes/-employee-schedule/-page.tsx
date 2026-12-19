import { Link, useLocation, useNavigate } from "@tanstack/react-router"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  revalidateEmployeeSession,
  useEmployeeSession,
} from "@/components/employee/employee-session-store"
import { EmployeeChromePublisher } from "@/components/employee/employee-shell-bridge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  getCached,
  isError,
  resetSwrCache,
  revalidate,
  useSwr,
} from "@/lib/backoffice/swr-cache"
import { schedulingSearch } from "@/lib/scheduling-search"
import {
  fetchPersonalWeek,
  fetchShiftChanges,
  type PersonalWeekPayload,
  personalWeekKey,
  requestsSessionScope,
  type ShiftChangesPayload,
  shiftChangesKey,
} from "../-employee-requests/-data"
import {
  formatDateRange,
  mondayOf,
  shiftDate,
} from "../-employee-requests/-labels"
import {
  findNextScheduledShift,
  forbiddenScheduleMessage,
  hasEligibleSwapShift,
  isAllUnscheduledWeek,
  isManagerRole,
  msUntilNextMidnightInZone,
  nextPendingExpiryMs,
  pendingIncomingSwapNotice,
  resolveScheduleTimezone,
  resolveWeekDays,
  workDateInTimezone,
} from "./-data"
import { TodayFocus } from "./-today"
import { WeekSchedule } from "./-week"

export function SchedulingPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const currentHash = useLocation({
    select: (loc) => loc.hash.replace(/^#/, ""),
  })

  const redirectedKebijakanRef = useRef(false)
  const isKebijakanHash =
    currentHash === "kebijakan" ||
    (typeof window !== "undefined" &&
      window.location.hash.replace(/^#/, "") === "kebijakan")
  if (isKebijakanHash) {
    redirectedKebijakanRef.current = true
  }

  const parsedSearch = useMemo(
    () => schedulingSearch(location.search as Record<string, unknown>),
    [location.search]
  )
  const searchRef = useRef(parsedSearch)
  searchRef.current = parsedSearch

  useEffect(() => {
    const redirectIfKebijakan = (hash: string) => {
      if (hash.replace(/^#/, "") === "kebijakan") {
        redirectedKebijakanRef.current = true
        void navigate({ to: "/outlet", replace: true })
      }
    }
    redirectIfKebijakan(currentHash || window.location.hash)
    const onHashChange = () => redirectIfKebijakan(window.location.hash)
    window.addEventListener("hashchange", onHashChange)
    return () => window.removeEventListener("hashchange", onHashChange)
  }, [currentHash, navigate])

  const sessionSnapshot = useEmployeeSession()
  const readySession =
    sessionSnapshot.state.status === "ready"
      ? sessionSnapshot.state.session
      : null
  const sessionScope = readySession ? requestsSessionScope(readySession) : null
  const roles = readySession?.active_membership?.roles ?? []
  const isManager = isManagerRole(roles)

  const lastScopeRef = useRef<string | null>(null)
  const [serverOffsetMs, setServerOffsetMs] = useState(0)
  const [clockMs, setClockMs] = useState(Date.now)
  const [announcement, setAnnouncement] = useState("")

  useEffect(() => {
    if (
      lastScopeRef.current &&
      sessionScope &&
      lastScopeRef.current !== sessionScope
    ) {
      resetSwrCache()
      setServerOffsetMs(0)
    }
    if (sessionScope) lastScopeRef.current = sessionScope
  }, [sessionScope])

  useEffect(() => {
    void revalidateEmployeeSession().then((snapshot) => {
      if (
        snapshot.state.status === "ready" &&
        !snapshot.state.session.active_membership
      ) {
        window.location.assign("/select-tenant")
      }
    })
    const onSessionExpired = () => window.location.assign("/login?expired=1")
    window.addEventListener("hadirinaja:session-expired", onSessionExpired)
    return () =>
      window.removeEventListener("hadirinaja:session-expired", onSessionExpired)
  }, [])

  useEffect(() => {
    if (!readySession || isKebijakanHash || redirectedKebijakanRef.current) {
      return
    }
    if (!readySession.active_membership) {
      window.location.assign("/select-tenant")
      return
    }
    if (isManager) {
      const currentSearch = searchRef.current
      void navigate({
        to: "/jadwal",
        search: {
          ...(currentSearch.outletId ? { outlet: currentSearch.outletId } : {}),
          ...(currentSearch.week ? { week: currentSearch.week } : {}),
        },
        replace: true,
      })
    }
  }, [readySession, isKebijakanHash, isManager, navigate])

  const canLoad =
    Boolean(sessionScope) &&
    !isKebijakanHash &&
    !redirectedKebijakanRef.current &&
    !isManager

  const [scheduleTimezone, setScheduleTimezone] = useState("Asia/Jakarta")

  const todayDate = useMemo(
    () => workDateInTimezone(clockMs + serverOffsetMs, scheduleTimezone),
    [clockMs, serverOffsetMs, scheduleTimezone]
  )
  const serverCurrentMonday = useMemo(() => mondayOf(todayDate), [todayDate])
  const urlWeek = parsedSearch.week ?? null
  const shownWeekMonday = urlWeek ?? serverCurrentMonday
  const isCurrentWeek = shownWeekMonday === serverCurrentMonday
  const nextWeekMonday = useMemo(
    () => shiftDate(serverCurrentMonday, 7),
    [serverCurrentMonday]
  )

  const currentWeekFetcher = useCallback(
    (signal: AbortSignal) => fetchPersonalWeek(serverCurrentMonday, signal),
    [serverCurrentMonday]
  )
  const selectedWeekFetcher = useCallback(
    (signal: AbortSignal) => fetchPersonalWeek(shownWeekMonday, signal),
    [shownWeekMonday]
  )
  const nextWeekFetcher = useCallback(
    (signal: AbortSignal) => fetchPersonalWeek(nextWeekMonday, signal),
    [nextWeekMonday]
  )

  const currentWeekSwr = useSwr(
    canLoad && sessionScope
      ? personalWeekKey(sessionScope, serverCurrentMonday)
      : null,
    currentWeekFetcher
  )

  const selectedWeekSwr = useSwr(
    canLoad && sessionScope && !isCurrentWeek
      ? personalWeekKey(sessionScope, shownWeekMonday)
      : null,
    selectedWeekFetcher
  )

  const changesSwr = useSwr(
    canLoad && sessionScope ? shiftChangesKey(sessionScope) : null,
    fetchShiftChanges
  )

  // Prefetch next week only after the current week has rendered.
  const canPrefetchNext = Boolean(
    canLoad &&
      sessionScope &&
      currentWeekSwr.data &&
      !currentWeekSwr.data.unavailable
  )
  const nextWeekSwr = useSwr(
    canPrefetchNext && sessionScope
      ? personalWeekKey(sessionScope, nextWeekMonday)
      : null,
    nextWeekFetcher
  )

  const shownWeekSwr = isCurrentWeek ? currentWeekSwr : selectedWeekSwr

  // Sync server offset and schedule timezone from the latest week or changes payload.
  useEffect(() => {
    const weekSource =
      currentWeekSwr.data ?? selectedWeekSwr.data ?? nextWeekSwr.data
    const nextOffset =
      weekSource?.clock_offset_ms ?? changesSwr.data?.clock_offset_ms
    if (nextOffset !== undefined) {
      setServerOffsetMs((prev) =>
        Math.abs(prev - nextOffset) > 1000 ? nextOffset : prev
      )
    }
    if (weekSource?.days) {
      const tz = resolveScheduleTimezone(weekSource.days)
      setScheduleTimezone((prev) => (prev === tz ? prev : tz))
    }
  }, [
    currentWeekSwr.data,
    selectedWeekSwr.data,
    nextWeekSwr.data,
    changesSwr.data?.clock_offset_ms,
  ])

  // Advance the clock at midnight in the schedule timezone, or when a swap expires.
  useEffect(() => {
    if (!canLoad) return
    let timer = 0
    const scheduleNext = () => {
      const now = Date.now() + serverOffsetMs
      const expiry = nextPendingExpiryMs(changesSwr.data?.requests ?? [], now)
      const delay = Math.min(
        msUntilNextMidnightInZone(now, scheduleTimezone),
        expiry === null ? Number.POSITIVE_INFINITY : expiry - now + 25
      )
      timer = window.setTimeout(() => {
        setClockMs(Date.now())
        scheduleNext()
      }, delay)
    }
    scheduleNext()
    return () => window.clearTimeout(timer)
  }, [canLoad, serverOffsetMs, scheduleTimezone, changesSwr.data?.requests])

  // Recheck clock and refresh data older than 30 seconds on focus/visibility.
  useEffect(() => {
    if (!canLoad || !sessionScope) return
    const refreshIfStale = () => {
      if (document.visibilityState === "hidden") return
      setClockMs(Date.now())
      const currentKey = personalWeekKey(sessionScope, serverCurrentMonday)
      if (!getCached<PersonalWeekPayload>(currentKey)?.unavailable) {
        void revalidate(
          currentKey,
          (signal) => fetchPersonalWeek(serverCurrentMonday, signal),
          { staleTime: 30_000 }
        ).catch(() => undefined)
      }
      if (shownWeekMonday !== serverCurrentMonday) {
        const shownKey = personalWeekKey(sessionScope, shownWeekMonday)
        if (!getCached<PersonalWeekPayload>(shownKey)?.unavailable) {
          void revalidate(
            shownKey,
            (signal) => fetchPersonalWeek(shownWeekMonday, signal),
            { staleTime: 30_000 }
          ).catch(() => undefined)
        }
      }
      const changesKey = shiftChangesKey(sessionScope)
      if (!getCached<ShiftChangesPayload>(changesKey)?.unavailable) {
        void revalidate(changesKey, fetchShiftChanges, {
          staleTime: 30_000,
        }).catch(() => undefined)
      }
    }
    const onFocus = () => refreshIfStale()
    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshIfStale()
    }
    window.addEventListener("focus", onFocus)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      window.removeEventListener("focus", onFocus)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [canLoad, sessionScope, serverCurrentMonday, shownWeekMonday])

  const currentResolvedDays = useMemo(() => {
    if (!currentWeekSwr.data || currentWeekSwr.data.unavailable) return null
    return resolveWeekDays(serverCurrentMonday, currentWeekSwr.data.days)
  }, [currentWeekSwr.data, serverCurrentMonday])

  const nextResolvedDays = useMemo(() => {
    if (!nextWeekSwr.data || nextWeekSwr.data.unavailable) return undefined
    return resolveWeekDays(nextWeekMonday, nextWeekSwr.data.days)
  }, [nextWeekSwr.data, nextWeekMonday])

  const shownResolvedDays = useMemo(() => {
    if (isCurrentWeek) return currentResolvedDays
    if (!shownWeekSwr.data || shownWeekSwr.data.unavailable) return null
    return resolveWeekDays(shownWeekMonday, shownWeekSwr.data.days)
  }, [isCurrentWeek, currentResolvedDays, shownWeekSwr.data, shownWeekMonday])

  const todayState = useMemo(
    () =>
      currentResolvedDays?.find((day) => day.workDate === todayDate) ?? null,
    [currentResolvedDays, todayDate]
  )

  const currentWeekEmpty = currentResolvedDays
    ? isAllUnscheduledWeek(currentResolvedDays)
    : false

  const nextShift = useMemo(() => {
    if (todayState?.kind !== "rest" || !currentResolvedDays) {
      return null
    }
    return findNextScheduledShift(todayDate, [
      currentResolvedDays,
      nextResolvedDays,
    ])
  }, [todayState, todayDate, currentResolvedDays, nextResolvedDays])

  const swapNotice = useMemo(() => {
    if (
      !changesSwr.data ||
      changesSwr.data.unavailable ||
      isError(changesSwr.error)
    ) {
      return null
    }
    return pendingIncomingSwapNotice(
      changesSwr.data.requests ?? [],
      changesSwr.data.employee_id ?? null,
      clockMs,
      changesSwr.data.clock_offset_ms ?? serverOffsetMs
    )
  }, [changesSwr.data, changesSwr.error, clockMs, serverOffsetMs])

  const showSwapButton = useMemo(() => {
    if (
      !shownWeekSwr.data ||
      shownWeekSwr.data.unavailable ||
      changesSwr.data?.unavailable
    ) {
      return false
    }
    return hasEligibleSwapShift(
      shownWeekSwr.data.days,
      clockMs + serverOffsetMs
    )
  }, [shownWeekSwr.data, changesSwr.data?.unavailable, clockMs, serverOffsetMs])

  // The week lives in the URL so Back from the swap form returns to it.
  const selectWeek = useCallback(
    (monday: string) => {
      void navigate({
        to: "/scheduling",
        search: monday === serverCurrentMonday ? {} : { week: monday },
        replace: true,
        resetScroll: false,
      })
      const range = formatDateRange(monday, shiftDate(monday, 6))
      setAnnouncement(`Menampilkan jadwal ${range}`)
    },
    [navigate, serverCurrentMonday]
  )

  const handleRetry = useCallback(() => {
    void shownWeekSwr.refresh()
    if (!isCurrentWeek) {
      void currentWeekSwr.refresh()
    }
  }, [shownWeekSwr, isCurrentWeek, currentWeekSwr])

  const shownForbiddenMessage = shownWeekSwr.data?.unavailable
    ? forbiddenScheduleMessage(shownWeekSwr.data.forbidden_message)
    : null

  const shownErrorMessage =
    !shownForbiddenMessage && isError(shownWeekSwr.error)
      ? shownResolvedDays
        ? "Jadwal belum diperbarui."
        : "Jadwal belum dapat dimuat."
      : null

  if (sessionSnapshot.state.status === "error") {
    return (
      <>
        <EmployeeChromePublisher />
        <div className="flex flex-col gap-6">
          <h1 className="text-title text-foreground">Jadwal</h1>
          <div className="flex flex-col items-start gap-3">
            <p className="text-body text-danger-strong" role="alert">
              Jadwal belum dapat dimuat.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => void revalidateEmployeeSession({ force: true })}
            >
              Coba lagi
            </Button>
          </div>
        </div>
      </>
    )
  }

  if (!canLoad) {
    return (
      <>
        <EmployeeChromePublisher />
        <SchedulePageSkeleton />
      </>
    )
  }

  return (
    <>
      <EmployeeChromePublisher />
      <div className="flex flex-col gap-6">
        <h1 className="text-title text-foreground">Jadwal</h1>

        {currentWeekSwr.isLoading && <TodaySkeleton />}

        {todayState && !currentWeekEmpty && (
          <TodayFocus
            todayDate={todayDate}
            todayState={todayState}
            nextShift={nextShift}
          />
        )}

        {swapNotice && (
          <div className="flex items-center justify-between gap-3 py-1">
            <p className="min-w-0 text-body text-foreground">
              {swapNotice.text}
            </p>
            <Link
              to="/requests"
              className="inline-flex min-h-11 shrink-0 items-center font-semibold text-label text-primary underline-offset-4 hover:underline"
            >
              Jawab
            </Link>
          </div>
        )}

        <WeekSchedule
          weekMonday={shownWeekMonday}
          todayDate={todayDate}
          isCurrentWeek={isCurrentWeek}
          resolvedDays={shownResolvedDays}
          isLoading={shownWeekSwr.isLoading}
          errorMessage={shownErrorMessage}
          forbiddenMessage={shownForbiddenMessage}
          showSwapButton={showSwapButton}
          announcement={announcement}
          onPrevWeek={() => selectWeek(shiftDate(shownWeekMonday, -7))}
          onNextWeek={() => selectWeek(shiftDate(shownWeekMonday, 7))}
          onTodayWeek={() => selectWeek(serverCurrentMonday)}
          onRetry={handleRetry}
        />
      </div>
    </>
  )
}

function TodaySkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-4 w-28" />
    </div>
  )
}

function SchedulePageSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <h1 className="text-title text-foreground">Jadwal</h1>

      <TodaySkeleton />

      <div className="flex flex-col gap-3" aria-hidden="true">
        <div className="flex min-h-11 items-center justify-between gap-2">
          <Skeleton className="size-11 rounded-[12px]" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="size-11 rounded-[12px]" />
        </div>
        <div className="flex flex-col divide-y divide-border/50">
          {Array.from({ length: 7 }, (_, index) => (
            <div
              key={`init-skeleton-${index}`}
              className="flex min-h-12 items-center gap-3 py-2"
            >
              <Skeleton className="h-4 w-14 shrink-0" />
              <Skeleton className="h-4 w-36" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
