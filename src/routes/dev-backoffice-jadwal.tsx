import { Edit01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { createFileRoute, notFound } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  EMPLOYEES,
  INITIAL_STATE,
  migrateState,
  nextShiftDate,
  OUTLETS,
  type PrototypeState,
  type Shift,
  scheduleFor,
  scheduleKey,
  shiftForDate,
  shiftIds,
  shiftIdsForDate,
  statusLabel,
  WEEKDAYS,
  weekdayForDate,
  weekdayLabel,
  weeklyGroups,
} from "@/lib/backoffice-jadwal"

const STORAGE_KEY = "hadirinaja:dev-backoffice-jadwal:synthetic-v1"
const TODAY = "2026-11-23"

function readState(): PrototypeState {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    return stored
      ? migrateState(JSON.parse(stored) as PrototypeState)
      : INITIAL_STATE
  } catch {
    return INITIAL_STATE
  }
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split("-").map(Number)
  const candidate = new Date(year, month - 1, day)
  return (
    candidate.getFullYear() === year &&
    candidate.getMonth() === month - 1 &&
    candidate.getDate() === day
  )
}

function validTime(value: string) {
  if (!/^\d{2}:\d{2}$/.test(value)) return false
  const [hour, minute] = value.split(":").map(Number)
  return hour >= 0 && hour < 24 && minute >= 0 && minute < 60
}

function groupLabel(days: number[]) {
  const indexes = days
    .map((day) => WEEKDAYS.findIndex((item) => item.value === day))
    .sort((left, right) => left - right)
  const first = indexes.at(0)
  const last = indexes.at(-1)
  if (
    first !== undefined &&
    last !== undefined &&
    indexes.length > 1 &&
    indexes.every((index, i) => index === first + i)
  ) {
    return `${WEEKDAYS[first].label}–${WEEKDAYS[last].label}`
  }
  return weekdayLabel(days)
}

function BackofficeJadwal() {
  const [state, setState] = useState<PrototypeState>(INITIAL_STATE)
  const [ready, setReady] = useState(false)
  const [view, setView] = useState<"owner" | "supervisor">("owner")
  const [outlet, setOutlet] = useState<string>(OUTLETS[0])
  const [date, setDate] = useState(TODAY)
  const [shiftId, setShiftId] = useState("tengah")

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingShift, setEditingShift] = useState<Shift | null>(null)
  const [removingShift, setRemovingShift] = useState(false)
  const [weeklyDialogOpen, setWeeklyDialogOpen] = useState(false)
  const patternDialogOpener = useRef<HTMLElement | null>(null)
  const weeklyDialogOpener = useRef<HTMLElement | null>(null)
  const [groupDays, setGroupDays] = useState<number[]>([])
  const [groupShiftIds, setGroupShiftIds] = useState<string[]>([])
  const [patternName, setPatternName] = useState("")
  const [patternStart, setPatternStart] = useState("09:00")
  const [patternEnd, setPatternEnd] = useState("17:00")
  const [patternTarget, setPatternTarget] = useState("")

  const [selectedEmployees, setSelectedEmployees] = useState<string[]>([])
  const [dateEditOpen, setDateEditOpen] = useState(false)
  const [dateStart, setDateStart] = useState("")
  const [dateEnd, setDateEnd] = useState("")
  const [message, setMessage] = useState("")

  useEffect(() => {
    setState(readState())
    setReady(true)
  }, [])

  useEffect(() => {
    if (ready) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [ready, state])

  useEffect(() => {
    if (dialogOpen || !patternDialogOpener.current) return
    const opener = patternDialogOpener.current
    window.requestAnimationFrame(() => {
      if (opener.isConnected) opener.focus()
      if (patternDialogOpener.current === opener)
        patternDialogOpener.current = null
    })
  }, [dialogOpen])

  useEffect(() => {
    if (weeklyDialogOpen || !weeklyDialogOpener.current) return
    const opener = weeklyDialogOpener.current
    window.requestAnimationFrame(() => {
      if (opener.isConnected) opener.focus()
      if (weeklyDialogOpener.current === opener)
        weeklyDialogOpener.current = null
    })
  }, [weeklyDialogOpen])

  const ids = shiftIds(state, outlet)
  const dateShiftIds = shiftIdsForDate(state, outlet, date)
  const selectedShift = state.patterns[outlet]?.shifts.find(
    (shift) => shift.id === shiftId
  )
  const applicableShift = shiftForDate(state, outlet, date, shiftId)
  const key = scheduleKey(outlet, date, shiftId)
  const saved = state.schedules[key]
  const currentSchedule = scheduleFor(state, outlet, date, shiftId)
  const employees = EMPLOYEES[outlet]
  const nextDate =
    selectedShift && !saved && validDate(date)
      ? nextShiftDate(state, outlet, date, shiftId)
      : undefined
  const canSaveSchedule = Boolean(saved || applicableShift) && validDate(date)

  function hydrateSupervisorContext(
    nextOutlet: string,
    nextDate: string,
    nextShiftId: string
  ) {
    const nextSchedule = scheduleFor(state, nextOutlet, nextDate, nextShiftId)
    setSelectedEmployees(nextSchedule?.employees ?? [])
    setDateStart(nextSchedule?.start ?? "")
    setDateEnd(nextSchedule?.end ?? "")
    setDateEditOpen(false)
  }

  function changeOutlet(value: string) {
    const nextShiftId =
      shiftIdsForDate(state, value, date)[0] ?? shiftIds(state, value)[0] ?? ""
    setOutlet(value)
    setShiftId(nextShiftId)
    hydrateSupervisorContext(value, date, nextShiftId)
  }

  function changeDate(value: string) {
    const nextShiftIds = shiftIdsForDate(state, outlet, value)
    const nextShiftId = nextShiftIds.includes(shiftId)
      ? shiftId
      : (nextShiftIds[0] ?? shiftId)
    setDate(value)
    setShiftId(nextShiftId)
    hydrateSupervisorContext(outlet, value, nextShiftId)
  }

  function changeShift(value: string) {
    setShiftId(value)
    hydrateSupervisorContext(outlet, date, value)
  }

  function changeView(nextView: "owner" | "supervisor") {
    setView(nextView)
    const nextShiftId =
      nextView === "supervisor"
        ? (dateShiftIds[0] ?? shiftId)
        : (shiftIds(state, outlet)[0] ?? shiftId)
    setShiftId(nextShiftId)
    hydrateSupervisorContext(outlet, date, nextShiftId)
    setMessage("")
  }

  function openPatternEditor(shift?: Shift) {
    patternDialogOpener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    setEditingShift(shift ?? null)
    setRemovingShift(false)
    setPatternName(shift?.name ?? "")
    setPatternStart(shift?.start ?? "09:00")
    setPatternEnd(shift?.end ?? "17:00")
    setPatternTarget(shift?.target === undefined ? "" : String(shift.target))
    setDialogOpen(true)
  }

  function openWeeklyEditor(group: { weekdays: number[]; shiftIds: string[] }) {
    weeklyDialogOpener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    setGroupDays(group.weekdays)
    setGroupShiftIds(group.shiftIds)
    setWeeklyDialogOpen(true)
  }

  function savePattern(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const target = patternTarget === "" ? undefined : Number(patternTarget)
    if (
      !removingShift &&
      (!validTime(patternStart) || !validTime(patternEnd))
    ) {
      setMessage("Masukkan jam mulai dan selesai yang valid.")
      return
    }
    if (!removingShift && (!patternName.trim() || patternStart >= patternEnd)) {
      setMessage(
        "Periksa nama shift dan rentang jam. Jam selesai harus setelah jam mulai."
      )
      return
    }
    if (target !== undefined && (!Number.isInteger(target) || target < 1)) {
      setMessage("Target karyawan harus berupa bilangan bulat positif.")
      return
    }
    const shift: Shift = {
      id: editingShift?.id ?? `shift-${crypto.randomUUID()}`,
      name: patternName.trim() || editingShift?.name || "",
      start: patternStart,
      end: patternEnd,
      ...(target === undefined ? {} : { target }),
    }
    setState((current) => {
      const pattern = current.patterns[outlet]
      const shifts = removingShift
        ? pattern.shifts.map((item) =>
            item.id === shift.id ? { ...item, archived: true } : item
          )
        : editingShift
          ? pattern.shifts.map((item) => (item.id === shift.id ? shift : item))
          : [...pattern.shifts, shift]
      const weeklyShifts = removingShift
        ? Object.fromEntries(
            Object.entries(pattern.weeklyShifts).map(([day, shiftIds]) => [
              day,
              shiftIds.filter((id) => id !== shift.id),
            ])
          )
        : pattern.weeklyShifts
      return {
        ...current,
        patterns: {
          ...current.patterns,
          [outlet]: {
            shifts,
            weeklyShifts,
          },
        },
      }
    })
    if (removingShift) {
      const nextShiftId = ids.find((id) => id !== shift.id) ?? ""
      setShiftId(nextShiftId)
    } else {
      setShiftId(shift.id)
    }
    setDialogOpen(false)
    setMessage(
      removingShift
        ? `Shift ${shift.name} dihapus dari pola mingguan. Jadwal yang sudah disimpan tetap ada.`
        : `Shift ${shift.name} disimpan. Atur hari berjalannya di pola mingguan.`
    )
  }

  function saveWeeklyPattern(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!groupDays.length) {
      setMessage("Pilih setidaknya satu hari.")
      return
    }
    setState((current) => {
      const pattern = current.patterns[outlet]
      const assignments = Object.fromEntries(
        WEEKDAYS.map((day) => [
          day.value,
          groupDays.includes(day.value)
            ? pattern.shifts
                .filter(
                  (shift) => groupShiftIds.includes(shift.id) && !shift.archived
                )
                .map((shift) => shift.id)
            : (pattern.weeklyShifts[day.value] ?? []),
        ])
      )
      return {
        ...current,
        patterns: {
          ...current.patterns,
          [outlet]: { ...pattern, weeklyShifts: assignments },
        },
      }
    })
    setWeeklyDialogOpen(false)
    setMessage(`Pola mingguan diperbarui untuk ${weekdayLabel(groupDays)}.`)
  }

  function saveSchedule() {
    if (!canSaveSchedule || !currentSchedule) return
    const start = dateEditOpen ? dateStart : currentSchedule.start
    const end = dateEditOpen ? dateEnd : currentSchedule.end
    if (
      !validDate(date) ||
      !validTime(start) ||
      !validTime(end) ||
      start >= end
    ) {
      setMessage("Periksa tanggal dan jam jadwal sebelum menyimpan.")
      return
    }
    setState((current) => ({
      ...current,
      schedules: {
        ...current.schedules,
        [key]: {
          shiftId,
          shiftName: selectedShift?.name ?? currentSchedule.shiftName,
          start,
          end,
          employees: selectedEmployees,
          ...(applicableShift?.target === undefined
            ? currentSchedule.target === undefined
              ? {}
              : { target: currentSchedule.target }
            : { target: applicableShift.target }),
        },
      },
    }))
    setDateEditOpen(false)
    setMessage(`Jadwal ${date} diperbarui di simulasi.`)
  }

  const outletPattern = state.patterns[outlet]
  const activeShifts = outletPattern.shifts.filter((shift) => !shift.archived)
  const groups = weeklyGroups(outletPattern)

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-6 px-4 py-6 text-foreground sm:px-8 sm:py-10">
      <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-caption text-muted-foreground">
            HadirinAja · Simulasi lokal
          </p>
          <h1 className="text-title mt-1">Jadwal outlet</h1>
          <p className="text-body mt-2 max-w-2xl text-muted-foreground">
            Data contoh hanya disimpan di browser ini, tidak dikirim ke server.
          </p>
        </div>
        <div
          className="flex min-h-11 gap-2"
          role="group"
          aria-label="Simulasi tampilan peran"
        >
          <Button
            variant={view === "owner" ? "default" : "outline"}
            onClick={() => changeView("owner")}
          >
            Owner
          </Button>
          <Button
            variant={view === "supervisor" ? "default" : "outline"}
            onClick={() => changeView("supervisor")}
          >
            Supervisor
          </Button>
        </div>
      </header>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-1 flex-col gap-2">
          <Label htmlFor="outlet">Outlet</Label>
          <NativeSelect
            id="outlet"
            value={outlet}
            onChange={(event) => changeOutlet(event.target.value)}
          >
            {OUTLETS.map((item) => (
              <NativeSelectOption key={item} value={item}>
                {item}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {view === "supervisor" && (
          <div className="flex flex-1 flex-col gap-2">
            <Label htmlFor="work-date">Tanggal kerja</Label>
            <Input
              id="work-date"
              type="date"
              value={date}
              onChange={(event) => changeDate(event.target.value)}
            />
          </div>
        )}
      </div>

      {view === "owner" ? (
        <section
          className="flex flex-col gap-4"
          aria-labelledby="pattern-title"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id="pattern-title" className="text-subtitle">
              Shift outlet
            </h2>
            <Button className="min-h-11" onClick={() => openPatternEditor()}>
              Tambah shift
            </Button>
          </div>
          {activeShifts.length ? (
            <ul className="flex flex-col divide-y divide-border border-y border-border">
              {activeShifts.map((shift) => (
                <li
                  key={shift.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-4"
                >
                  <div>
                    <h3 className="text-body font-semibold">{shift.name}</h3>
                    <p className="text-caption text-muted-foreground">
                      {shift.start}–{shift.end}
                      {shift.target !== undefined
                        ? ` · target ${shift.target} orang`
                        : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      aria-label={`Ubah shift ${shift.name}`}
                      className="min-h-11 min-w-11"
                      variant="outline"
                      size="icon"
                      title={`Ubah shift ${shift.name}`}
                      onClick={() => openPatternEditor(shift)}
                    >
                      <HugeiconsIcon aria-hidden="true" icon={Edit01Icon} />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body text-muted-foreground">
              Belum ada shift. Tambahkan shift untuk outlet ini.
            </p>
          )}
          <section
            className="flex flex-col gap-3"
            aria-labelledby="weekly-title"
          >
            <div>
              <h3 id="weekly-title" className="text-label font-semibold">
                Pola mingguan
              </h3>
              <p className="text-caption text-muted-foreground">
                Kelompokkan hari yang punya susunan shift sama.
              </p>
            </div>
            <ul className="flex flex-col divide-y divide-border border-y border-border">
              {groups.map((group) => (
                <li
                  key={groupLabel(group.weekdays)}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <p className="text-body font-medium">
                      {groupLabel(group.weekdays)}
                    </p>
                    <p className="text-caption text-muted-foreground">
                      {group.shiftIds.length
                        ? group.shiftIds
                            .map(
                              (id) =>
                                activeShifts.find((shift) => shift.id === id)
                                  ?.name
                            )
                            .filter(Boolean)
                            .join(", ")
                        : "Tidak ada shift"}
                    </p>
                  </div>
                  <Button
                    aria-label={`Ubah pola shift ${groupLabel(group.weekdays)}`}
                    className="min-h-11 min-w-11"
                    variant="outline"
                    size="icon"
                    title={`Ubah pola shift ${groupLabel(group.weekdays)}`}
                    onClick={() => openWeeklyEditor(group)}
                  >
                    <HugeiconsIcon aria-hidden="true" icon={Edit01Icon} />
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        </section>
      ) : (
        <section
          className="flex flex-col gap-5"
          aria-labelledby="schedule-title"
        >
          <div>
            <h2 id="schedule-title" className="text-subtitle">
              Jadwal karyawan
            </h2>
            <p className="text-caption text-muted-foreground">
              Tampilan peran simulasi. Karyawan yang dipilih baru masuk jadwal
              setelah Anda menyimpan.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:max-w-sm">
            <Label htmlFor="work-date">Tanggal kerja</Label>
            <Input
              id="work-date"
              type="date"
              value={date}
              onChange={(event) => changeDate(event.target.value)}
            />
          </div>
          {dateShiftIds.length > 0 && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="shift">Shift</Label>
              <NativeSelect
                id="shift"
                value={shiftId}
                onChange={(event) => changeShift(event.target.value)}
              >
                {dateShiftIds.map((id) => {
                  const shift = outletPattern.shifts.find(
                    (item) => item.id === id
                  )
                  const snapshot =
                    state.schedules[scheduleKey(outlet, date, id)]
                  return shift ? (
                    <NativeSelectOption key={id} value={id}>
                      {shift.name}
                    </NativeSelectOption>
                  ) : snapshot ? (
                    <NativeSelectOption key={id} value={id}>
                      {snapshot.shiftName}
                    </NativeSelectOption>
                  ) : null
                })}
              </NativeSelect>
            </div>
          )}
          {!currentSchedule ? (
            <div className="flex flex-col items-start gap-3 border-y border-border py-5">
              <p className="text-body">
                {selectedShift
                  ? `${selectedShift.name} tidak dijadwalkan pada ${weekdayLabel([weekdayForDate(date)]) || "hari ini"}.`
                  : "Belum ada pola shift untuk outlet ini."}
              </p>
              {nextDate && (
                <>
                  <p className="text-caption text-muted-foreground">
                    Tanggal berikutnya yang sesuai: {nextDate}.
                  </p>
                  <Button
                    variant="outline"
                    onClick={() => changeDate(nextDate)}
                  >
                    Pilih {nextDate}
                  </Button>
                </>
              )}
              {!selectedShift && !dateShiftIds.length && (
                <p className="text-caption text-muted-foreground">
                  Owner dapat menambahkan shift untuk outlet ini.
                </p>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-3 border-y border-border py-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-body font-medium">
                  {currentSchedule.shiftName} · {currentSchedule.start}–
                  {currentSchedule.end}
                </p>
                {!dateEditOpen ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setDateStart(currentSchedule.start)
                      setDateEnd(currentSchedule.end)
                      setDateEditOpen(true)
                    }}
                  >
                    Ubah untuk tanggal ini
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    onClick={() => setDateEditOpen(false)}
                  >
                    Batalkan perubahan jam
                  </Button>
                )}
              </div>
              {dateEditOpen && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="date-start">Mulai</Label>
                    <Input
                      id="date-start"
                      type="time"
                      value={dateStart}
                      onChange={(event) => setDateStart(event.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="date-end">Selesai</Label>
                    <Input
                      id="date-end"
                      type="time"
                      value={dateEnd}
                      onChange={(event) => setDateEnd(event.target.value)}
                    />
                  </div>
                </div>
              )}
              <fieldset className="flex flex-col gap-3">
                <legend className="text-label font-semibold">
                  Karyawan contoh yang tersedia di {outlet}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {employees.map((employee) => (
                    <label
                      key={employee}
                      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border px-3"
                    >
                      <input
                        type="checkbox"
                        checked={selectedEmployees.includes(employee)}
                        onChange={(event) =>
                          setSelectedEmployees((current) =>
                            event.target.checked
                              ? [...current, employee]
                              : current.filter((person) => person !== employee)
                          )
                        }
                      />
                      {employee}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-body" role="status">
                  {statusLabel({
                    ...currentSchedule,
                    employees: saved?.employees ?? [],
                  })}
                </p>
                <Button className="min-h-11" onClick={saveSchedule}>
                  Simpan jadwal
                </Button>
              </div>
              {saved && (
                <p className="text-caption text-muted-foreground">
                  Jadwal {date} tersimpan di simulasi. Menghapus atau mengubah
                  pola tidak menghapus jadwal ini.
                </p>
              )}
            </>
          )}
        </section>
      )}
      <p
        className="text-caption text-muted-foreground"
        role="status"
        aria-live="polite"
      >
        {message}
      </p>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <form className="flex flex-col gap-4" onSubmit={savePattern}>
            <DialogHeader>
              <DialogTitle>
                {removingShift
                  ? `Hapus shift ${editingShift?.name}?`
                  : editingShift
                    ? `Ubah shift ${editingShift.name}`
                    : "Tambah shift"}
              </DialogTitle>
              {removingShift && (
                <DialogDescription>
                  Shift ini akan dikeluarkan dari pola berulang. Jadwal yang
                  sudah disimpan tetap memakai snapshot orang dan jam.
                </DialogDescription>
              )}
            </DialogHeader>
            {!removingShift && (
              <>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="shift-name">Nama shift</Label>
                  <Input
                    id="shift-name"
                    required
                    value={patternName}
                    onChange={(event) => setPatternName(event.target.value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="pattern-start">Mulai</Label>
                    <Input
                      id="pattern-start"
                      required
                      type="time"
                      value={patternStart}
                      onChange={(event) => setPatternStart(event.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="pattern-end">Selesai</Label>
                    <Input
                      id="pattern-end"
                      required
                      type="time"
                      value={patternEnd}
                      onChange={(event) => setPatternEnd(event.target.value)}
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="target">Target karyawan, opsional</Label>
                  <Input
                    id="target"
                    type="number"
                    min="1"
                    step="1"
                    value={patternTarget}
                    onChange={(event) => setPatternTarget(event.target.value)}
                    placeholder="Tidak ada target"
                  />
                </div>
              </>
            )}
            <p className="text-caption text-muted-foreground" role="alert">
              {message}
            </p>
            <DialogFooter>
              {removingShift && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setRemovingShift(false)
                    setMessage("")
                    window.requestAnimationFrame(() =>
                      document.getElementById("shift-name")?.focus()
                    )
                  }}
                >
                  Batal hapus
                </Button>
              )}
              {editingShift && !removingShift && (
                <Button
                  type="button"
                  variant="destructive-outline"
                  onClick={() => {
                    setRemovingShift(true)
                    setMessage("")
                  }}
                >
                  Hapus shift
                </Button>
              )}
              <Button
                type="submit"
                variant={removingShift ? "destructive" : "default"}
              >
                {removingShift ? "Konfirmasi hapus shift" : "Simpan shift"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={weeklyDialogOpen} onOpenChange={setWeeklyDialogOpen}>
        <DialogContent>
          <form className="flex flex-col gap-4" onSubmit={saveWeeklyPattern}>
            <DialogHeader>
              <DialogTitle>Atur pola mingguan</DialogTitle>
              <DialogDescription>
                Pilih hari dan shift yang berulang pada hari-hari tersebut. Jam
                mengikuti definisi shift.
              </DialogDescription>
            </DialogHeader>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-label font-semibold">Hari</legend>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-4">
                {WEEKDAYS.map((day) => (
                  <label
                    key={day.value}
                    className="flex min-h-11 cursor-pointer items-center gap-2"
                  >
                    <input
                      type="checkbox"
                      checked={groupDays.includes(day.value)}
                      onChange={(event) =>
                        setGroupDays((current) =>
                          event.target.checked
                            ? WEEKDAYS.filter(
                                (item) =>
                                  current.includes(item.value) ||
                                  item.value === day.value
                              ).map((item) => item.value)
                            : current.filter((item) => item !== day.value)
                        )
                      }
                    />
                    {day.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-label font-semibold">
                Shift berjalan
              </legend>
              {activeShifts.length ? (
                <div className="grid gap-x-3 gap-y-1 sm:grid-cols-2">
                  {activeShifts.map((shift) => (
                    <label
                      key={shift.id}
                      className="flex min-h-11 cursor-pointer items-center gap-2"
                    >
                      <input
                        type="checkbox"
                        checked={groupShiftIds.includes(shift.id)}
                        onChange={(event) =>
                          setGroupShiftIds((current) =>
                            event.target.checked
                              ? [...current, shift.id]
                              : current.filter((id) => id !== shift.id)
                          )
                        }
                      />
                      <span>
                        {shift.name} · {shift.start}–{shift.end}
                      </span>
                    </label>
                  ))}
                </div>
              ) : (
                <p className="text-caption text-muted-foreground">
                  Tambahkan shift terlebih dahulu.
                </p>
              )}
            </fieldset>
            <p className="text-caption text-muted-foreground" role="alert">
              {message}
            </p>
            <DialogFooter>
              <Button type="submit">Simpan pola mingguan</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  )
}

export const Route = createFileRoute("/dev-backoffice-jadwal")({
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({ meta: [{ title: "Prototipe jadwal outlet | HadirinAja" }] }),
  component: BackofficeJadwal,
})
