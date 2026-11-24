import { useState } from "react"
import { OutletDayAssignment } from "@/components/outlet-day-assignment"
import {
  OperationalSummary,
  type ScheduleDaySummary,
  ScheduleMatrix,
  WorkWeekControl,
} from "@/components/r2c/operational-blocks"
import { ContextDrawer } from "@/components/r2c/screen-blocks"
import {
  SchedulingActionsMenu,
  SchedulingToolbar,
} from "@/components/scheduling-toolbar"
import { UiKitSection } from "@/components/ui-kit/ui-kit-section"
import { WeeklyPlannerBoard } from "@/components/weekly-planner-board"

const days: ScheduleDaySummary[] = [
  "2026-10-26",
  "2026-10-27",
  "2026-10-28",
  "2026-10-29",
  "2026-10-30",
  "2026-10-31",
  "2026-11-01",
].map((work_date, index) => ({
  work_date,
  status: index > 4 ? "rest" : "scheduled",
  outlet: { id: 1, name: "Menteng" },
  shift:
    index > 4
      ? null
      : {
          start_time: index === 2 ? "10:00" : "09:00",
          end_time: index === 2 ? "18:00" : "17:00",
          crosses_midnight: false,
        },
  provenance: {
    source: index === 2 ? "exception" : "weekly_rule",
    schedule_rule_id: 1,
    exception_id: index === 2 ? 2 : null,
  },
  conflicts: [],
}))
export function R2cOperationsSection() {
  const [week, setWeek] = useState("2026-10-26"),
    [outletId, setOutletId] = useState("1"),
    [businessUnitId, setBusinessUnitId] = useState("1"),
    [open, setOpen] = useState(false)
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <UiKitSection
        id="weekly-planner-board"
        title="Weekly planner · empty roster"
        importPath="@/components/weekly-planner-board"
        description="Komponen nyata dengan data kosong; tanpa akun atau jadwal rekaan."
      >
        <WeeklyPlannerBoard
          weekStart="2026-11-02"
          entries={[]}
          employees={[]}
          plannerSettings={{
            weekend_starts_on: 5,
            weekday_shifts: {
              morning: ["08:00:00", "16:00:00"],
              middle: ["11:00:00", "18:00:00"],
              evening: ["16:00:00", "22:00:00"],
            },
            weekend_evening: ["16:00:00", "23:00:00"],
            custom: true,
          }}
          shiftLabels={{}}
        />
      </UiKitSection>
      <UiKitSection
        id="outlet-day-assignment"
        title="Day list and week matrix assignment"
        importPath="@/components/outlet-day-assignment"
        description="Use the view switch to compare the compact week matrix with the day list; both edit through the real assignment dialog."
      >
        <OutletDayAssignment
          outletId={1}
          week={{
            version: 1,
            week_start: "2026-11-23",
            outlet: { id: 1, name: "Menteng", weekly_planner_start_on: null },
            employees: [{ id: 3, name: "Arif Rahman" }],
            published_weeks: [],
            draft: {
              revision_id: 1,
              entries: [],
              staffing: null,
              publication_warnings: [],
            },
            published: null,
          }}
          shifts={[
            {
              id: 1,
              version_id: 1,
              name: "Pagi",
              start: "09:00",
              end: "17:00",
              crosses_midnight: false,
              target: 2,
              weekdays: [1, 2, 3, 4, 5, 6, 7],
            },
          ]}
          weekStart="2026-11-23"
        />
      </UiKitSection>
      <UiKitSection
        id="scheduling-toolbar"
        title="Scheduling toolbar and actions"
        importPath="@/components/scheduling-toolbar"
        description="Compact week, outlet and navigation controls with the shared action menu."
      >
        <div className="flex flex-col gap-3">
          <SchedulingToolbar
            weekStart={week}
            outletId={outletId}
            outlets={[{ id: 1, name: "Outlet contoh" }]}
            units={[{ id: 1, name: "Operasional" }]}
            businessUnitId={businessUnitId}
            onBusinessUnitChange={setBusinessUnitId}
            onWeekChange={setWeek}
            onOutletChange={setOutletId}
            actions={
              <SchedulingActionsMenu
                isOwner
                onManageAssignments={() => setOpen(true)}
                onViewExceptions={() => setOpen(true)}
                onAddShift={() => setOpen(true)}
              />
            }
          />
        </div>
      </UiKitSection>
      <UiKitSection
        id="r2c-work-week"
        className="min-h-[320px]"
        title="R2C · Work-week control"
        importPath="@/components/r2c/operational-blocks"
      >
        <WorkWeekControl weekStart={week} onChange={setWeek} />
      </UiKitSection>
      <UiKitSection
        id="r2c-schedule-matrix"
        title="R2C · Weekly schedule matrix"
        importPath="@/components/r2c/operational-blocks"
      >
        <div data-r2c-screen="kit-demo">
          <ScheduleMatrix
            days={days.map((day) => day.work_date)}
            employees={[{ id: 3, name: "Arif Rahman", days }]}
            onSelect={() => setOpen(true)}
          />
        </div>
      </UiKitSection>
      <UiKitSection
        id="r2c-operation-summary"
        title="R2C · Read-first operational summary"
        importPath="@/components/r2c/operational-blocks"
      >
        <div data-r2c-screen="kit-demo">
          <OperationalSummary
            title="Penugasan shift"
            action="Kelola penugasan"
            onAction={() => setOpen(true)}
          >
            Pola mingguan mengikuti tanggal berlaku dan alasan perubahan.
          </OperationalSummary>
        </div>
      </UiKitSection>
      <ContextDrawer
        open={open}
        onOpenChange={setOpen}
        title="Rincian sintetis"
        description="Demo komponen tanpa API."
      >
        <p className="text-body">
          Detail dan editor nyata disediakan pemanggil sesuai capability.
        </p>
      </ContextDrawer>
    </div>
  )
}
