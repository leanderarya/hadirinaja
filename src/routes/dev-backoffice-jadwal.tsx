import { createFileRoute, notFound } from "@tanstack/react-router"
import { useEffect, useState } from "react"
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
  latestShift,
  migrateState,
  nextShiftDate,
  OUTLETS,
  type PrototypeState,
  type Shift,
  scheduleFor,
  scheduleKey,
  shiftForDate,
  shiftIds,
  statusLabel,
  WEEKDAYS,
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
  const [patternName, setPatternName] = useState("")
  const [patternStart, setPatternStart] = useState("09:00")
  const [patternEnd, setPatternEnd] = useState("17:00")
  const [patternTarget, setPatternTarget] = useState("")
  const [patternDate, setPatternDate] = useState(TODAY)
  const [patternWeekdays, setPatternWeekdays] = useState<number[]>([
    0, 1, 2, 3, 4, 5, 6,
  ])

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

  const ids = shiftIds(state, outlet)
  const selectedShift = latestShift(state, outlet, shiftId)
  const applicableShift = shiftForDate(state, outlet, date, shiftId)
  const key = scheduleKey(outlet, date, shiftId)
  const saved = state.schedules[key]
  const currentSchedule = scheduleFor(state, outlet, date, shiftId)
  const employees = EMPLOYEES[outlet]
  const nextDate =
    selectedShift && validDate(date)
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
    const nextShiftId = shiftIds(state, value)[0] ?? ""
    setOutlet(value)
    setShiftId(nextShiftId)
    hydrateSupervisorContext(value, date, nextShiftId)
  }

  function changeDate(value: string) {
    setDate(value)
    hydrateSupervisorContext(outlet, value, shiftId)
  }

  function changeShift(value: string) {
    setShiftId(value)
    hydrateSupervisorContext(outlet, date, value)
  }

  function changeView(nextView: "owner" | "supervisor") {
    setView(nextView)
    hydrateSupervisorContext(outlet, date, shiftId)
    setMessage("")
  }

  function openPatternEditor(shift?: Shift, remove = false) {
    setEditingShift(shift ?? null)
    setRemovingShift(remove)
    setPatternName(shift?.name ?? "")
    setPatternStart(shift?.start ?? "09:00")
    setPatternEnd(shift?.end ?? "17:00")
    setPatternTarget(shift?.target === undefined ? "" : String(shift.target))
    setPatternDate(
      [shift?.effectiveDate ?? date, date, TODAY]
        .sort((left, right) => left.localeCompare(right))
        .at(-1) ?? TODAY
    )
    setPatternWeekdays(shift?.weekdays ?? [0, 1, 2, 3, 4, 5, 6])
    setDialogOpen(true)
  }

  function savePattern(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const target = patternTarget === "" ? undefined : Number(patternTarget)
    const latestEffectiveDate = editingShift
      ? latestShift(state, outlet, editingShift.id)?.effectiveDate
      : undefined
    if (!validDate(patternDate) || patternDate < TODAY) {
      setMessage("Tanggal efektif harus hari ini atau tanggal mendatang.")
      return
    }
    if (latestEffectiveDate && patternDate < latestEffectiveDate) {
      setMessage(
        `Tanggal efektif tidak boleh sebelum ${latestEffectiveDate}, tanggal perubahan shift terakhir.`
      )
      return
    }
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
    if (!removingShift && patternWeekdays.length === 0) {
      setMessage("Pilih setidaknya satu hari kerja.")
      return
    }
    if (target !== undefined && (!Number.isInteger(target) || target < 1)) {
      setMessage("Target karyawan harus berupa bilangan bulat positif.")
      return
    }
    const revision: Shift = {
      id: editingShift?.id ?? `shift-${crypto.randomUUID()}`,
      name: patternName.trim() || editingShift?.name || "",
      start: patternStart,
      end: patternEnd,
      effectiveDate: patternDate,
      weekdays: patternWeekdays,
      ...(target === undefined ? {} : { target }),
      ...(removingShift ? { removed: true } : {}),
    }
    setState((current) => {
      const oldPattern = current.patterns[outlet]
      return {
        ...current,
        patterns: {
          ...current.patterns,
          [outlet]: {
            ...oldPattern,
            shifts: [...oldPattern.shifts, revision],
          },
        },
      }
    })
    setShiftId(revision.id)
    setDialogOpen(false)
    setMessage(
      removingShift
        ? `Shift ${revision.name} akan dihapus mulai ${patternDate}. Jadwal yang sudah disimpan tetap ada.`
        : `Pola ${revision.name} berlaku mulai ${patternDate}.`
    )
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

  const latestShifts = ids
    .map((id) => latestShift(state, outlet, id))
    .filter((shift): shift is Shift => Boolean(shift))
    .sort((left, right) =>
      left.effectiveDate.localeCompare(right.effectiveDate)
    )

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
        <div className="flex flex-1 flex-col gap-2">
          <Label htmlFor="work-date">Tanggal kerja</Label>
          <Input
            id="work-date"
            type="date"
            value={date}
            onChange={(event) => changeDate(event.target.value)}
          />
        </div>
      </div>

      {view === "owner" ? (
        <section
          className="flex flex-col gap-4"
          aria-labelledby="pattern-title"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="pattern-title" className="text-subtitle">
                Pola shift outlet
              </h2>
              <p className="text-caption text-muted-foreground">
                Setiap perubahan berlaku pada tanggal dan hari yang dipilih.
                Jadwal tersimpan tidak berubah.
              </p>
            </div>
            <Button className="min-h-11" onClick={() => openPatternEditor()}>
              Tambah shift
            </Button>
          </div>
          {latestShifts.length ? (
            <ul className="flex flex-col divide-y divide-border border-y border-border">
              {latestShifts.map((shift) => (
                <li
                  key={shift.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-4"
                >
                  <div>
                    <h3 className="text-body font-semibold">{shift.name}</h3>
                    <p className="text-caption text-muted-foreground">
                      {shift.removed
                        ? `Dihapus mulai ${shift.effectiveDate}`
                        : `${shift.start}–${shift.end} · berlaku ${shift.effectiveDate} · ${WEEKDAYS.filter(
                            (day) => shift.weekdays.includes(day.value)
                          )
                            .map((day) => day.label)
                            .join(", ")}`}
                      {!shift.removed && shift.target !== undefined
                        ? ` · target ${shift.target} orang`
                        : ""}
                    </p>
                  </div>
                  {!shift.removed && (
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        onClick={() => openPatternEditor(shift)}
                      >
                        Ubah {shift.name}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => openPatternEditor(shift, true)}
                      >
                        Hapus {shift.name}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body text-muted-foreground">
              Belum ada shift. Tambahkan shift untuk outlet ini.
            </p>
          )}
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
          {ids.length > 0 && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="shift">Shift</Label>
              <NativeSelect
                id="shift"
                value={shiftId}
                onChange={(event) => changeShift(event.target.value)}
              >
                {ids.map((id) => {
                  const shift = latestShift(state, outlet, id)
                  return shift ? (
                    <NativeSelectOption key={id} value={id}>
                      {shift.name}
                    </NativeSelectOption>
                  ) : null
                })}
              </NativeSelect>
            </div>
          )}
          {!currentSchedule ? (
            <div className="flex flex-col items-start gap-3 border-y border-border py-5">
              <p className="text-body">
                {selectedShift?.removed
                  ? `${selectedShift.name} sudah tidak berlaku pada tanggal ini.`
                  : selectedShift
                    ? `${selectedShift.name} tidak berlaku pada ${date} karena belum efektif atau bukan hari kerjanya.`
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
              {!selectedShift && (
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
                  ? `Hapus shift ${editingShift?.name}`
                  : editingShift
                    ? `Ubah shift ${editingShift.name}`
                    : "Tambah shift"}
              </DialogTitle>
              <DialogDescription>
                {removingShift
                  ? "Penghapusan berlaku mulai tanggal yang dipilih. Jadwal karyawan yang sudah disimpan tetap ada."
                  : "Perubahan berlaku hanya untuk shift ini mulai tanggal dan hari yang dipilih."}
              </DialogDescription>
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
                <fieldset className="flex flex-col gap-2">
                  <legend className="text-label font-semibold">
                    Hari kerja
                  </legend>
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {WEEKDAYS.map((day) => (
                      <label
                        key={day.value}
                        className="flex min-h-11 cursor-pointer items-center gap-2"
                      >
                        <input
                          type="checkbox"
                          checked={patternWeekdays.includes(day.value)}
                          onChange={(event) =>
                            setPatternWeekdays((current) =>
                              event.target.checked
                                ? [...current, day.value]
                                : current.filter((item) => item !== day.value)
                            )
                          }
                        />
                        {day.label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              </>
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor="effective-date">Tanggal efektif</Label>
              <Input
                id="effective-date"
                required
                type="date"
                value={patternDate}
                onChange={(event) => setPatternDate(event.target.value)}
              />
            </div>
            <p className="text-caption text-muted-foreground" role="alert">
              {message}
            </p>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDialogOpen(false)
                  setMessage("")
                }}
              >
                Batal
              </Button>
              <Button type="submit">
                {removingShift ? "Hapus mulai tanggal ini" : "Simpan pola"}
              </Button>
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
