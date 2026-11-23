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
  OUTLETS,
  type Pattern,
  type PrototypeState,
  type SavedSchedule,
  type Shift,
  scheduleFor,
  scheduleKey,
  statusLabel,
} from "@/lib/backoffice-jadwal"

const STORAGE_KEY = "hadirinaja:dev-backoffice-jadwal:synthetic-v1"
const TODAY = "2026-11-23"

function readState(): PrototypeState {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY)
    return value ? (JSON.parse(value) as PrototypeState) : INITIAL_STATE
  } catch {
    return INITIAL_STATE
  }
}

function BackofficeJadwal() {
  const [state, setState] = useState<PrototypeState>(INITIAL_STATE)
  const [ready, setReady] = useState(false)
  const [view, setView] = useState<"owner" | "supervisor">("owner")
  const [outlet, setOutlet] = useState<string>(OUTLETS[0])
  const [date, setDate] = useState(TODAY)
  const [shiftId, setShiftId] = useState("tengah")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Shift | null>(null)
  const [name, setName] = useState("")
  const [start, setStart] = useState("11:00")
  const [end, setEnd] = useState("18:00")
  const [target, setTarget] = useState("")
  const [effectiveDate, setEffectiveDate] = useState(TODAY)
  const [selectedEmployees, setSelectedEmployees] = useState<string[]>([])
  const [savedNotice, setSavedNotice] = useState("")

  useEffect(() => {
    setState(readState())
    setReady(true)
  }, [])

  useEffect(() => {
    if (ready) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [ready, state])

  const pattern = state.patterns[outlet]
  const shifts = pattern?.shifts ?? []
  const activeShift = shifts.find((item) => item.id === shiftId) ?? shifts[0]
  const saved = activeShift
    ? state.schedules[scheduleKey(outlet, date, activeShift.id)]
    : undefined
  const currentSchedule =
    saved ??
    (activeShift ? scheduleFor(state, outlet, date, activeShift.id) : undefined)
  const employees = EMPLOYEES[outlet]
  const allowedEmployees = selectedEmployees.filter((employee) =>
    employees.includes(employee)
  )

  function changeOutlet(value: string) {
    setOutlet(value)
    setShiftId(INITIAL_STATE.patterns[value].shifts[0]?.id ?? "")
    const shift = INITIAL_STATE.patterns[value].shifts[0]
    setSelectedEmployees(
      state.schedules[scheduleKey(value, date, shift?.id ?? "")]?.employees ??
        []
    )
    setStart(shift?.start ?? "09:00")
    setEnd(shift?.end ?? "17:00")
  }

  function openEditor(shift?: Shift) {
    setEditing(shift ?? null)
    setName(shift?.name ?? "")
    setStart(shift?.start ?? "09:00")
    setEnd(shift?.end ?? "17:00")
    setTarget(shift?.target === undefined ? "" : String(shift.target))
    setEffectiveDate(pattern.effectiveDate)
    setDialogOpen(true)
  }

  function savePattern(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || start >= end) return
    const parsedTarget = target === "" ? undefined : Number(target)
    if (
      parsedTarget !== undefined &&
      (!Number.isInteger(parsedTarget) || parsedTarget < 1)
    )
      return
    const nextShift: Shift = {
      id: editing?.id ?? `shift-${crypto.randomUUID()}`,
      name: name.trim(),
      start,
      end,
      ...(parsedTarget === undefined ? {} : { target: parsedTarget }),
    }
    setState((current) => {
      const oldPattern = current.patterns[outlet]
      const nextPattern: Pattern = {
        effectiveDate,
        shifts: editing
          ? oldPattern.shifts.map((shift) =>
              shift.id === editing.id ? nextShift : shift
            )
          : [...oldPattern.shifts, nextShift],
      }
      return {
        ...current,
        patterns: { ...current.patterns, [outlet]: nextPattern },
      }
    })
    setShiftId(nextShift.id)
    setDialogOpen(false)
    setSavedNotice("Pola shift diperbarui di simulasi.")
  }

  function saveSchedule() {
    if (!activeShift) return
    const snapshot: SavedSchedule = {
      shiftId: activeShift.id,
      shiftName: activeShift.name,
      start: startForDate,
      end: endForDate,
      employees: allowedEmployees,
      target: activeShift.target,
    }
    setState((current) => ({
      ...current,
      schedules: {
        ...current.schedules,
        [scheduleKey(outlet, date, activeShift.id)]: snapshot,
      },
    }))
    setSavedNotice(`Jadwal ${date} diperbarui di simulasi.`)
  }

  const startForDate = start
  const endForDate = end
  const snapshotSchedule = currentSchedule
    ? { ...currentSchedule, employees: saved?.employees ?? [] }
    : undefined

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-6 px-4 py-6 text-foreground sm:px-8 sm:py-10">
      <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-caption text-muted-foreground">
            HadirinAja · prototipe lokal
          </p>
          <h1 className="text-title mt-1">Jadwal outlet</h1>
          <p className="text-body mt-2 max-w-2xl text-muted-foreground">
            Draft tanpa arah desain. Simulasi dengan data contoh, disimpan hanya
            di browser ini dan tidak dikirim ke server.
          </p>
        </div>
        <div
          className="flex min-h-11 gap-2"
          role="group"
          aria-label="Simulasi tampilan peran"
        >
          <Button
            variant={view === "owner" ? "default" : "outline"}
            onClick={() => setView("owner")}
          >
            Owner
          </Button>
          <Button
            variant={view === "supervisor" ? "default" : "outline"}
            onClick={() => setView("supervisor")}
          >
            Supervisor
          </Button>
        </div>
      </header>

      <section
        className="flex flex-col gap-5"
        aria-label={view === "owner" ? "Pola shift outlet" : "Jadwal karyawan"}
      >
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
              onChange={(event) => {
                const nextDate = event.target.value
                const nextSchedule = activeShift
                  ? state.schedules[
                      scheduleKey(outlet, nextDate, activeShift.id)
                    ]
                  : undefined
                setDate(nextDate)
                setSelectedEmployees(nextSchedule?.employees ?? [])
                setStart(nextSchedule?.start ?? activeShift?.start ?? "09:00")
                setEnd(nextSchedule?.end ?? activeShift?.end ?? "17:00")
              }}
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
                  Berlaku mulai {pattern.effectiveDate}. Jadwal yang sudah
                  dibuat tetap memakai jam saat disimpan.
                </p>
              </div>
              <Button className="min-h-11" onClick={() => openEditor()}>
                Tambah shift
              </Button>
            </div>
            {shifts.length ? (
              <ul className="flex flex-col divide-y divide-border border-y border-border">
                {shifts.map((shift) => (
                  <li
                    key={shift.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-4"
                  >
                    <div>
                      <h3 className="text-body font-semibold">{shift.name}</h3>
                      <p className="text-caption text-muted-foreground">
                        {shift.start}–{shift.end}
                        {shift.target === undefined
                          ? ""
                          : ` · target ${shift.target} orang`}
                      </p>
                    </div>
                    <Button variant="outline" onClick={() => openEditor(shift)}>
                      Ubah shift {shift.name}
                    </Button>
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
                Tampilan peran simulasi. Menetapkan karyawan saja belum
                menyimpan jadwal.
              </p>
            </div>
            {shifts.length ? (
              <>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="shift">Shift</Label>
                  <NativeSelect
                    id="shift"
                    value={activeShift?.id ?? ""}
                    onChange={(event) => {
                      const nextShift = shifts.find(
                        (item) => item.id === event.target.value
                      )
                      const nextSchedule = nextShift
                        ? state.schedules[
                            scheduleKey(outlet, date, nextShift.id)
                          ]
                        : undefined
                      setShiftId(event.target.value)
                      setSelectedEmployees(nextSchedule?.employees ?? [])
                      setStart(
                        nextSchedule?.start ?? nextShift?.start ?? "09:00"
                      )
                      setEnd(nextSchedule?.end ?? nextShift?.end ?? "17:00")
                    }}
                  >
                    {shifts.map((shift) => (
                      <NativeSelectOption key={shift.id} value={shift.id}>
                        {shift.name} · {shift.start}–{shift.end}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="date-start">
                      Mulai, Ubah untuk tanggal ini
                    </Label>
                    <Input
                      id="date-start"
                      type="time"
                      value={startForDate}
                      onChange={(event) => setStart(event.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="date-end">
                      Selesai, Ubah untuk tanggal ini
                    </Label>
                    <Input
                      id="date-end"
                      type="time"
                      value={endForDate}
                      onChange={(event) => setEnd(event.target.value)}
                    />
                  </div>
                </div>
                <fieldset className="flex flex-col gap-3">
                  <legend className="text-label font-semibold">
                    Karyawan contoh yang tersedia di {outlet}
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {employees.map((employee) => {
                      const checked = selectedEmployees.includes(employee)
                      return (
                        <label
                          key={employee}
                          className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border px-3"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(event) =>
                              setSelectedEmployees((current) =>
                                event.target.checked
                                  ? [...current, employee]
                                  : current.filter((name) => name !== employee)
                              )
                            }
                          />
                          {employee}
                        </label>
                      )
                    })}
                  </div>
                </fieldset>
                <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-body" role="status">
                    {statusLabel(snapshotSchedule)}
                  </p>
                  <Button
                    className="min-h-11"
                    disabled={!allowedEmployees.length}
                    onClick={saveSchedule}
                  >
                    Simpan jadwal
                  </Button>
                </div>
                {snapshotSchedule && (
                  <p className="text-caption text-muted-foreground">
                    Jadwal tanggal {date}: {snapshotSchedule.shiftName},{" "}
                    {snapshotSchedule.start}–{snapshotSchedule.end}. Perubahan
                    pola tidak mengubah jam yang sudah disimpan.
                  </p>
                )}
              </>
            ) : (
              <p className="text-body text-muted-foreground">
                Belum ada pola shift untuk outlet ini. Owner perlu menambahkan
                shift.
              </p>
            )}
          </section>
        )}
      </section>
      <p
        className="text-caption text-muted-foreground"
        role="status"
        aria-live="polite"
      >
        {savedNotice}
      </p>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <form className="flex flex-col gap-4" onSubmit={savePattern}>
            <DialogHeader>
              <DialogTitle>
                {editing ? "Ubah shift" : "Tambah shift"}
              </DialogTitle>
              <DialogDescription>
                Perubahan hanya berlaku pada pola simulasi outlet ini.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Label htmlFor="shift-name">Nama shift</Label>
              <Input
                id="shift-name"
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="pattern-start">Mulai</Label>
                <Input
                  id="pattern-start"
                  required
                  type="time"
                  value={start}
                  onChange={(event) => setStart(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="pattern-end">Selesai</Label>
                <Input
                  id="pattern-end"
                  required
                  type="time"
                  value={end}
                  onChange={(event) => setEnd(event.target.value)}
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
                value={target}
                onChange={(event) => setTarget(event.target.value)}
                placeholder="Tidak ada target"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="effective-date">Tanggal efektif</Label>
              <Input
                id="effective-date"
                required
                type="date"
                value={effectiveDate}
                onChange={(event) => setEffectiveDate(event.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit">Simpan pola</Button>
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
