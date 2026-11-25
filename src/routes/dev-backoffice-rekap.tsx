import { createFileRoute, notFound } from "@tanstack/react-router"
import { Download, Search, Undo2 } from "lucide-react"
import { useMemo, useState } from "react"
import { BackofficePreviewShell } from "@/components/backoffice/backoffice-preview-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { AttendanceTimeline } from "./dev-backoffice-perlu-ditindak/detail/-timeline"
import {
  type Employee,
  employeeTotals,
  INITIAL_EMPLOYEES,
  type Session,
  sessionMinutes,
} from "./dev-backoffice-rekap/-data"

type Period = "week" | "month" | "last-month" | "custom"
type PreviewState = "berisi" | "memuat" | "kosong" | "gagal" | "tidak-berwenang"
const PERIODS: Record<
  Exclude<Period, "custom">,
  { label: string; from: string; to: string }
> = {
  week: { label: "Minggu ini", from: "2026-11-23", to: "2026-11-29" },
  month: { label: "Bulan ini", from: "2026-11-01", to: "2026-11-30" },
  "last-month": { label: "Bulan lalu", from: "2026-10-01", to: "2026-10-31" },
}
const fmtHours = (minutes: number) =>
  `${Math.floor(minutes / 60)}j ${String(minutes % 60).padStart(2, "0")}m`
const fmtDate = (value: string) =>
  new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(`${value}T12:00:00`))

function RekapPreview() {
  const [employees, setEmployees] = useState(INITIAL_EMPLOYEES)
  const [period, setPeriod] = useState<Period>("month")
  const [customFrom, setCustomFrom] = useState("2026-11-01")
  const [customTo, setCustomTo] = useState("2026-11-30")
  const [outlet, setOutlet] = useState("all")
  const [query, setQuery] = useState("")
  const [issuesOnly, setIssuesOnly] = useState(false)
  const [selectedId, setSelectedId] = useState("vita")
  const [sort, setSort] = useState<"name" | "days" | "minutes">("name")
  const [preview, setPreview] = useState<PreviewState>("berisi")
  const [role, setRole] = useState<"owner" | "supervisor">("owner")
  const [editing, setEditing] = useState<{
    employeeId: string
    sessionId: string
    kind: "close" | "record"
  } | null>(null)
  const [timeIn, setTimeIn] = useState("08:00")
  const [timeOut, setTimeOut] = useState("17:00")
  const [reason, setReason] = useState("")
  const [error, setError] = useState("")
  const [toast, setToast] = useState("")
  const [undo, setUndo] = useState<{
    employeeId: string
    before: Session[]
  } | null>(null)
  const currentPeriod =
    period === "custom" ? { from: customFrom, to: customTo } : PERIODS[period]
  const days = useMemo(() => {
    const start = new Date(`${currentPeriod.from}T12:00:00`)
    const end = new Date(`${currentPeriod.to}T12:00:00`)
    const result: string[] = []
    for (
      const date = new Date(start);
      date <= end;
      date.setDate(date.getDate() + 1)
    )
      result.push(date.toISOString().slice(0, 10))
    return result
  }, [currentPeriod.from, currentPeriod.to])
  const filtered = useMemo(
    () =>
      employees
        .filter((employee) => outlet === "all" || employee.outlet === outlet)
        .filter((employee) =>
          employee.name.toLowerCase().includes(query.toLowerCase())
        )
        .filter(
          (employee) =>
            !issuesOnly ||
            employeeTotals(employee, currentPeriod.from, currentPeriod.to)
              .issues > 0
        )
        .sort((a, b) =>
          sort === "name"
            ? a.name.localeCompare(b.name)
            : sort === "days"
              ? employeeTotals(b, currentPeriod.from, currentPeriod.to).days -
                employeeTotals(a, currentPeriod.from, currentPeriod.to).days
              : employeeTotals(b, currentPeriod.from, currentPeriod.to)
                  .minutes -
                employeeTotals(a, currentPeriod.from, currentPeriod.to).minutes
        ),
    [employees, outlet, query, issuesOnly, sort, currentPeriod]
  )
  const selected = filtered.find(({ id }) => id === selectedId) ?? filtered[0]
  const totals = employees.reduce(
    (acc, employee) => {
      const value = employeeTotals(
        employee,
        currentPeriod.from,
        currentPeriod.to
      )
      return {
        days: acc.days + value.days,
        minutes: acc.minutes + value.minutes,
        issues: acc.issues + value.issues,
      }
    },
    { days: 0, minutes: 0, issues: 0 }
  )
  const selectedTotals = selected
    ? employeeTotals(selected, currentPeriod.from, currentPeriod.to)
    : { days: 0, minutes: 0, issues: 0 }

  function openEditor(employee: Employee, day: string, session?: Session) {
    const kind = session ? "close" : "record"
    setEditing({
      employeeId: employee.id,
      sessionId: session?.id ?? `${employee.id}-${day}`,
      kind,
    })
    setTimeIn(session?.checkIn ?? "08:00")
    setTimeOut(session?.checkOut || "17:00")
    setReason("")
    setError("")
  }
  function saveCorrection(session: Session) {
    if (!reason.trim()) {
      setError("Alasan wajib diisi.")
      return
    }
    if (timeOut <= timeIn) {
      setError("Waktu keluar harus setelah waktu masuk.")
      return
    }
    const owner = employees.find(({ id }) => id === editing?.employeeId)
    if (!owner || !editing) return
    setUndo({ employeeId: owner.id, before: owner.sessions })
    const updated: Session = {
      ...session,
      checkIn: timeIn,
      checkOut: timeOut,
      reason: reason.trim(),
    }
    setEmployees((current) =>
      current.map((employee) =>
        employee.id !== owner.id
          ? employee
          : {
              ...employee,
              sessions: [
                ...employee.sessions.filter(({ id }) => id !== session.id),
                updated,
              ].sort((a, b) => a.date.localeCompare(b.date)),
            }
      )
    )
    setEditing(null)
    setToast("Catatan presensi diperbarui oleh Owner")
    window.setTimeout(() => setToast(""), 5000)
  }
  function downloadCsv() {
    const rows = [
      ["Nama", "Outlet", "Hari masuk", "Total menit"],
      ...filtered.map((employee) => {
        const value = employeeTotals(
          employee,
          currentPeriod.from,
          currentPeriod.to
        )
        return [
          employee.name,
          employee.outlet,
          String(value.days),
          String(value.minutes),
        ]
      }),
    ]
    const csv = rows
      .map((row) =>
        row.map((value) => `"${value.replaceAll('"', '""')}"`).join(",")
      )
      .join("\r\n")
    const link = document.createElement("a")
    link.href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" })
    )
    link.download = "rekap-presensi.csv"
    link.click()
    URL.revokeObjectURL(link.href)
  }
  const issueEmployees = filtered.filter(
    (employee) =>
      employeeTotals(employee, currentPeriod.from, currentPeriod.to).issues
  )

  return (
    <BackofficePreviewShell
      activeRoute="rekap"
      popover={
        <>
          <label className="text-label" htmlFor="rekap-state">
            Keadaan rekap
          </label>
          <select
            className="h-8 rounded-md border bg-card px-2 text-caption"
            id="rekap-state"
            value={preview}
            onChange={(event) => setPreview(event.target.value as PreviewState)}
          >
            <option value="berisi">Berisi</option>
            <option value="memuat">Memuat</option>
            <option value="kosong">Kosong</option>
            <option value="gagal">Gagal</option>
            <option value="tidak-berwenang">Tidak berwenang</option>
          </select>
          <label className="text-label" htmlFor="rekap-role">
            Peran pratinjau
          </label>
          <select
            className="h-8 rounded-md border bg-card px-2 text-caption"
            id="rekap-role"
            value={role}
            onChange={(event) => setRole(event.target.value as typeof role)}
          >
            <option value="owner">Owner</option>
            <option value="supervisor">Supervisor</option>
          </select>
        </>
      }
    >
      <main className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-1 flex-col gap-4 p-5 lg:h-[calc(100dvh-64px)] lg:min-h-0 lg:overflow-hidden">
        <header className="flex shrink-0 items-center justify-between gap-4">
          <div>
            <h1 className="text-title">Rekap</h1>
            <p className="mt-1 text-caption text-muted-foreground">
              Hari masuk dan total jam per karyawan
            </p>
          </div>
          <Button onClick={downloadCsv} variant="outline">
            <Download data-icon="inline-start" />
            Unduh CSV
          </Button>
        </header>
        <section
          aria-label="Filter rekap"
          className="flex shrink-0 flex-wrap items-center gap-2"
        >
          {(["week", "month", "last-month"] as const).map((item) => (
            <Button
              key={item}
              onClick={() => {
                setPeriod(item)
                setIssuesOnly(false)
              }}
              size="sm"
              variant={period === item ? "default" : "outline"}
            >
              {PERIODS[item].label}
            </Button>
          ))}
          <Button
            onClick={() => setPeriod("custom")}
            size="sm"
            variant={period === "custom" ? "default" : "outline"}
          >
            Pilih tanggal
          </Button>
          {period === "custom" && (
            <>
              <Input
                aria-label="Dari tanggal"
                className="w-36"
                type="date"
                value={customFrom}
                onChange={(event) => setCustomFrom(event.target.value)}
              />
              <Input
                aria-label="Sampai tanggal"
                className="w-36"
                type="date"
                value={customTo}
                onChange={(event) => setCustomTo(event.target.value)}
              />
            </>
          )}
          <select
            aria-label="Outlet"
            className="h-9 rounded-md border border-input bg-background px-3 text-body"
            value={outlet}
            onChange={(event) => setOutlet(event.target.value)}
          >
            <option value="all">Semua outlet</option>
            <option>Kaliceret</option>
            <option>Karangawen</option>
          </select>
          <label className="relative ml-auto flex min-w-48 items-center">
            <Search
              aria-hidden="true"
              className="absolute left-3 size-4 text-muted-foreground"
            />
            <Input
              aria-label="Cari karyawan"
              className="pl-9"
              placeholder="Cari karyawan"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </section>
        <section
          aria-label="Ringkasan periode"
          className="grid shrink-0 grid-cols-3 gap-4"
        >
          <Card>
            <CardContent className="p-4">
              <p className="text-caption text-muted-foreground">Hari masuk</p>
              <p className="mt-1 text-title tabular-nums">{totals.days}</p>
              <p className="text-caption text-muted-foreground">
                akumulasi karyawan
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-caption text-muted-foreground">Total jam</p>
              <p className="mt-1 text-title tabular-nums">
                {Math.floor(totals.minutes / 60).toLocaleString("id-ID")}j
              </p>
              <p className="text-caption text-muted-foreground">
                durasi tercatat
              </p>
            </CardContent>
          </Card>
          <button
            aria-pressed={issuesOnly}
            className={`rounded-lg text-left ${issuesOnly ? "ring-2 ring-primary" : ""}`}
            onClick={() => {
              const next = !issuesOnly
              setIssuesOnly(next)
              if (next && issueEmployees.length)
                setSelectedId(issueEmployees[0].id)
            }}
            type="button"
          >
            <Card className="h-full">
              <CardContent className="p-4">
                <p className="text-caption text-muted-foreground">
                  Perlu dicek
                </p>
                <p className="mt-1 text-title tabular-nums">{totals.issues}</p>
                <p className="text-caption text-muted-foreground">
                  sesi belum absen keluar · pilih untuk saring
                </p>
              </CardContent>
            </Card>
          </button>
        </section>
        {preview === "memuat" ? (
          <Card>
            <CardContent className="p-8 text-caption text-muted-foreground">
              Memuat rekap…
            </CardContent>
          </Card>
        ) : preview !== "berisi" ? (
          <Card>
            <CardContent className="p-10 text-center text-body">
              {preview === "kosong"
                ? "Belum ada presensi di periode ini"
                : preview === "gagal"
                  ? "Rekap gagal dimuat. Coba lagi."
                  : "Supervisor dapat melihat rekap, tetapi tidak dapat melakukan koreksi."}
            </CardContent>
          </Card>
        ) : (
          <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-12">
            <Card
              className={`${selected ? "lg:col-span-7" : "lg:col-span-12"} flex min-h-0 flex-col overflow-hidden`}
            >
              <CardHeader className="border-b py-3">
                <CardTitle className="text-label">
                  Kehadiran karyawan{" "}
                  <span className="font-normal text-muted-foreground">
                    · {currentPeriod.from}—{currentPeriod.to}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="min-h-0 flex-1 overflow-auto p-0">
                {!filtered.some(
                  (employee) =>
                    employeeTotals(
                      employee,
                      currentPeriod.from,
                      currentPeriod.to
                    ).days > 0
                ) && (
                  <p className="p-8 text-center text-caption text-muted-foreground">
                    Belum ada presensi di periode ini
                  </p>
                )}
                <table className="w-full min-w-[880px] text-left text-caption">
                  <thead className="sticky top-0 bg-card">
                    <tr className="border-b text-muted-foreground">
                      {(["name", "days", "minutes"] as const).map((key) => (
                        <th
                          aria-sort={sort === key ? "ascending" : "none"}
                          className="px-3 py-3"
                          key={key}
                        >
                          <button onClick={() => setSort(key)} type="button">
                            {key === "name"
                              ? "Nama"
                              : key === "days"
                                ? "Hari masuk"
                                : "Total jam"}
                            {sort === key ? " ↑" : ""}
                          </button>
                        </th>
                      ))}
                      <th className="px-3 py-3">Rata-rata/hari</th>
                      <th className="px-3 py-3">Harian · {days.length} hari</th>
                      <th className="px-3 py-3">Catatan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((employee) => {
                      const value = employeeTotals(
                        employee,
                        currentPeriod.from,
                        currentPeriod.to
                      )
                      return (
                        <tr
                          className={`cursor-pointer border-b transition-colors duration-150 hover:bg-muted/50 ${selected?.id === employee.id ? "bg-primary/5" : ""}`}
                          key={employee.id}
                          onClick={() => setSelectedId(employee.id)}
                        >
                          <td className="px-3 py-3">
                            <span className="font-medium">{employee.name}</span>
                            <span className="block text-muted-foreground">
                              {employee.outlet}
                            </span>
                          </td>
                          <td className="px-3 py-3 tabular-nums">
                            {value.days}
                          </td>
                          <td className="px-3 py-3 tabular-nums">
                            {fmtHours(value.minutes)}
                          </td>
                          <td className="px-3 py-3 tabular-nums">
                            {value.days
                              ? fmtHours(Math.round(value.minutes / value.days))
                              : "—"}
                          </td>
                          <td className="px-3 py-3">
                            <div
                              className="flex gap-0.5"
                              aria-label={`Strip presensi ${employee.name}`}
                              role="group"
                            >
                              {days.map((day) => {
                                const session = employee.sessions.find(
                                  (item) => item.date === day
                                )
                                return (
                                  <button
                                    aria-label={
                                      session
                                        ? `${fmtDate(day)} · ${session.checkIn}–${session.checkOut || "belum absen keluar"} · ${fmtHours(sessionMinutes(session))}`
                                        : `${fmtDate(day)} · tidak ada sesi`
                                    }
                                    className={`h-5 min-w-1.5 flex-1 rounded-[2px] ${session && !session.checkOut ? "bg-warning/50" : session ? "bg-primary/60" : "bg-muted/50"}`}
                                    key={day}
                                    onClick={(event) => {
                                      event.stopPropagation()
                                      setSelectedId(employee.id)
                                    }}
                                    title={
                                      session
                                        ? `${fmtDate(day)} · ${session.checkIn}–${session.checkOut || "belum absen keluar"} · ${fmtHours(sessionMinutes(session))}`
                                        : `${fmtDate(day)} · tidak ada sesi`
                                    }
                                    type="button"
                                  />
                                )
                              })}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            {value.issues ? (
                              <Badge variant="outline">
                                {value.issues} lupa keluar
                              </Badge>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </CardContent>
            </Card>
            {selected && (
              <Card
                aria-label="Rincian harian"
                className="flex min-h-0 flex-col overflow-hidden lg:col-span-5"
                role="region"
              >
                <CardHeader className="border-b py-4">
                  <CardTitle className="text-subtitle">
                    {selected.name}
                  </CardTitle>
                  <p className="text-caption text-muted-foreground">
                    {selected.outlet} · {currentPeriod.from}—{currentPeriod.to}{" "}
                    · {selectedTotals.days} hari ·{" "}
                    {fmtHours(selectedTotals.minutes)}
                  </p>
                </CardHeader>
                <CardContent className="min-h-0 flex-1 overflow-auto p-0">
                  {days.map((day) => {
                    const session = selected.sessions.find(
                      (item) => item.date === day
                    )
                    const active =
                      editing?.employeeId === selected.id &&
                      editing.sessionId ===
                        (session?.id ?? `${selected.id}-${day}`)
                    return (
                      <div className="border-b px-4 py-3" key={day}>
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-label">{fmtDate(day)}</p>
                            <p className="mt-1 text-caption text-muted-foreground">
                              {session
                                ? `${session.checkIn} · ${session.checkOut || "Belum absen keluar"} · ${fmtHours(sessionMinutes(session))}`
                                : "Tidak ada sesi"}
                            </p>
                            {session?.reason && (
                              <p className="mt-1 text-caption text-primary">
                                Diperbarui oleh Owner
                              </p>
                            )}
                          </div>
                          {role === "owner" &&
                            (session && !session.checkOut ? (
                              <Button
                                onClick={() =>
                                  openEditor(selected, day, session)
                                }
                                size="sm"
                                variant="outline"
                              >
                                Tutup absen keluar
                              </Button>
                            ) : !session ? (
                              <Button
                                className="opacity-70 hover:opacity-100 focus-visible:opacity-100"
                                onClick={() => openEditor(selected, day)}
                                size="sm"
                                variant="ghost"
                              >
                                Catat presensi
                              </Button>
                            ) : null)}
                        </div>
                        {active && (
                          <form
                            className="mt-3 flex flex-col gap-2 rounded-md bg-muted/40 p-3"
                            onSubmit={(event) => {
                              event.preventDefault()
                              if (!reason.trim()) {
                                setError("Alasan wajib diisi.")
                                return
                              }
                              if (!session && timeOut <= timeIn) {
                                setError(
                                  "Waktu keluar harus setelah waktu masuk."
                                )
                                return
                              }
                              const proposed = session ?? {
                                id: `${selected.id}-${day}`,
                                date: day,
                                checkIn: timeIn,
                                checkOut: "",
                              }
                              if (!session) {
                                setEmployees((current) =>
                                  current.map((employee) =>
                                    employee.id === selected.id
                                      ? {
                                          ...employee,
                                          sessions: [
                                            ...employee.sessions,
                                            {
                                              ...proposed,
                                              checkOut: timeOut,
                                              reason: reason.trim(),
                                            },
                                          ],
                                        }
                                      : employee
                                  )
                                )
                                setUndo({
                                  employeeId: selected.id,
                                  before: selected.sessions,
                                })
                                setEditing(null)
                                setToast(
                                  "Catatan presensi diperbarui oleh Owner"
                                )
                                window.setTimeout(() => setToast(""), 5000)
                              } else saveCorrection(proposed)
                            }}
                          >
                            <div className="flex gap-2">
                              <label className="flex flex-1 flex-col gap-1 text-caption">
                                Masuk
                                <Input
                                  aria-label="Waktu masuk"
                                  type="time"
                                  value={timeIn}
                                  onChange={(event) =>
                                    setTimeIn(event.target.value)
                                  }
                                />
                              </label>
                              <label className="flex flex-1 flex-col gap-1 text-caption">
                                Keluar
                                <Input
                                  aria-label="Waktu keluar"
                                  type="time"
                                  value={timeOut}
                                  onChange={(event) =>
                                    setTimeOut(event.target.value)
                                  }
                                />
                              </label>
                            </div>
                            <AttendanceTimeline
                              item={{
                                id: session?.id ?? `${selected.id}-${day}`,
                                type: "correction",
                                title: "Koreksi administratif Owner",
                                employee: selected.name,
                                outlet: selected.outlet,
                                date: fmtDate(day),
                                age: "",
                                reason: reason,
                                recordedIn: session?.checkIn ?? "—",
                                recordedOut: session?.checkOut || "—",
                                proposedIn: timeIn,
                                proposedOut: timeOut,
                                permission: true,
                                employeeRequest: false,
                                status: "pending",
                                finalized: false,
                              }}
                            />
                            <label className="flex flex-col gap-1 text-caption">
                              Alasan wajib
                              <Input
                                aria-label="Alasan koreksi"
                                value={reason}
                                onChange={(event) =>
                                  setReason(event.target.value)
                                }
                              />
                            </label>
                            {error && (
                              <p
                                className="text-caption text-danger-strong"
                                role="alert"
                              >
                                {error}
                              </p>
                            )}
                            <div className="flex justify-end gap-2">
                              <Button
                                onClick={() => setEditing(null)}
                                size="sm"
                                type="button"
                                variant="ghost"
                              >
                                Batal
                              </Button>
                              <Button size="sm" type="submit">
                                Simpan koreksi
                              </Button>
                            </div>
                          </form>
                        )}
                      </div>
                    )
                  })}
                </CardContent>
              </Card>
            )}
          </div>
        )}
        {toast && (
          <div
            aria-live="polite"
            className="fixed top-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-md border bg-card px-4 py-3 shadow-sm"
            role="status"
          >
            <span className="text-label">{toast}</span>
            {undo && (
              <Button
                onClick={() => {
                  setEmployees((current) =>
                    current.map((employee) =>
                      employee.id === undo.employeeId
                        ? { ...employee, sessions: undo.before }
                        : employee
                    )
                  )
                  setUndo(null)
                  setToast("")
                }}
                size="sm"
                variant="ghost"
              >
                <Undo2 data-icon="inline-start" />
                Batalkan
              </Button>
            )}
          </div>
        )}
      </main>
    </BackofficePreviewShell>
  )
}

export const Route = createFileRoute("/dev-backoffice-rekap")({
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({ meta: [{ title: "Pratinjau Rekap | HadirinAja" }] }),
  component: RekapPreview,
})
