import { useEffect, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { ApiError } from "@/lib/api"
import {
  formatShortDay,
  ISO_WEEKDAY_LABELS,
} from "./-adapter"
import {
  createHoliday,
  saveCalendarException,
  saveCalendarVersion,
} from "./-api"
import type { CalendarData, CalendarDay, HolidayListItem } from "./-types"

function messageOf(caught: unknown, fallback: string) {
  if (caught instanceof ApiError) {
    const first = caught.errors
      ? Object.values(caught.errors).flat()[0]
      : undefined
    return first ?? caught.message
  }
  return caught instanceof Error ? caught.message : fallback
}

export function HolidayPanelSheet({
  open,
  onOpenChange,
  outletId,
  outletName,
  calendar,
  holidays,
  today,
  isOwner,
  onChanged,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  outletId: number
  outletName: string
  calendar: CalendarData | null
  holidays: readonly HolidayListItem[]
  today: string
  isOwner: boolean
  onChanged: (message: string) => Promise<void> | void
}) {
  const latestVersion = calendar?.versions?.at(-1)
  const [weekdays, setWeekdays] = useState<number[]>(
    latestVersion?.operating_weekdays ?? [1, 2, 3, 4, 5, 6, 7]
  )
  const [effectiveFrom, setEffectiveFrom] = useState(today)
  const [holidayDate, setHolidayDate] = useState(today)
  const [holidayName, setHolidayName] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!open) {
      setError("")
      return
    }
    const version = calendar?.versions?.at(-1)
    setWeekdays(version?.operating_weekdays ?? [1, 2, 3, 4, 5, 6, 7])
    setEffectiveFrom(today)
    setHolidayDate(today)
    setHolidayName("")
  }, [open, calendar, today])

  const timezone =
    latestVersion?.timezone ?? calendar?.days[0]?.timezone ?? "Asia/Jakarta"

  const mergedHolidays = (() => {
    const map = new Map<string, HolidayListItem>()
    for (const item of holidays) {
      map.set(`${item.holiday_date}|${item.name}`, item)
    }
    for (const day of calendar?.days ?? []) {
      for (const ref of day.holiday_references) {
        const key = `${day.date}|${ref.name}`
        if (!map.has(key)) {
          map.set(key, {
            id: ref.id,
            holiday_date: day.date,
            name: ref.name,
            region: ref.region,
          })
        }
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.holiday_date.localeCompare(b.holiday_date)
    )
  })()

  async function handleSaveOperatingDays(event: React.FormEvent) {
    event.preventDefault()
    if (!isOwner || busy) return
    if (!weekdays.length) {
      setError("Pilih minimal satu hari buka.")
      return
    }
    setBusy(true)
    setError("")
    try {
      await saveCalendarVersion(
        {
          outlet_id: outletId,
          effective_from: effectiveFrom,
          timezone,
          operating_weekdays: weekdays,
          reason: "Perbarui hari buka outlet",
        },
        crypto.randomUUID()
      )
      await onChanged("Hari buka outlet diperbarui.")
    } catch (caught) {
      setError(messageOf(caught, "Hari buka belum berhasil disimpan."))
    } finally {
      setBusy(false)
    }
  }

  async function handleToggleDay(day: CalendarDay) {
    if (!isOwner || busy) return
    const nextStatus = day.status === "open" ? "closed" : "open"
    setBusy(true)
    setError("")
    try {
      await saveCalendarException(
        {
          outlet_id: outletId,
          calendar_date: day.date,
          status: nextStatus,
          holiday_reference_id: day.holiday_references[0]?.id ?? null,
          reason:
            nextStatus === "closed"
              ? "Tutup outlet pada tanggal ini"
              : "Buka outlet pada tanggal ini",
        },
        crypto.randomUUID()
      )
      await onChanged(
        `${formatShortDay(day.date)} ditandai ${nextStatus === "closed" ? "tutup" : "buka"}.`
      )
    } catch (caught) {
      setError(messageOf(caught, "Status tanggal belum berhasil disimpan."))
    } finally {
      setBusy(false)
    }
  }

  async function handleAddHoliday(event: React.FormEvent) {
    event.preventDefault()
    if (!isOwner || busy) return
    if (holidayName.trim().length < 2) {
      setError("Nama hari libur minimal 2 karakter.")
      return
    }
    setBusy(true)
    setError("")
    try {
      await createHoliday(
        {
          holiday_date: holidayDate,
          name: holidayName.trim(),
          region: null,
        },
        crypto.randomUUID()
      )
      setHolidayName("")
      await onChanged("Hari libur dicatat.")
    } catch (caught) {
      setError(messageOf(caught, "Hari libur belum berhasil dicatat."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet onOpenChange={(next) => !busy && onOpenChange(next)} open={open}>
      <SheetContent
        className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
        data-backoffice-motion=""
        side="right"
      >
        <SheetHeader className="shrink-0 border-b border-border px-5 py-4 pr-14">
          <SheetTitle className="text-subtitle">Hari libur</SheetTitle>
          <SheetDescription className="text-caption">
            {outletName} · {timezone}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <section className="flex flex-col gap-3">
            <h3 className="text-lead">Hari buka outlet</h3>
            {isOwner ? (
              <form
                className="flex flex-col gap-3 rounded-[12px] border border-border bg-surface-wash p-3.5"
                onSubmit={(event) => void handleSaveOperatingDays(event)}
              >
                <FieldSet className="gap-2">
                  <FieldLegend variant="label">Hari operasional</FieldLegend>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {ISO_WEEKDAY_LABELS.map((item) => {
                      const num = Number(item.key)
                      const checked = weekdays.includes(num)
                      return (
                        <Field
                          className="min-h-10 items-center gap-2"
                          key={item.key}
                          orientation="horizontal"
                        >
                          <Checkbox
                            checked={checked}
                            disabled={busy}
                            id={`cal-day-${item.key}`}
                            onCheckedChange={(next) => {
                              setWeekdays((current) =>
                                next
                                  ? [...current, num].sort((a, b) => a - b)
                                  : current.filter((v) => v !== num)
                              )
                            }}
                          />
                          <FieldLabel
                            className="cursor-pointer"
                            htmlFor={`cal-day-${item.key}`}
                          >
                            {item.label}
                          </FieldLabel>
                        </Field>
                      )
                    })}
                  </div>
                </FieldSet>
                <div className="flex flex-wrap items-end gap-2">
                  <Field className="min-w-[160px] flex-1">
                    <FieldLabel htmlFor="cal-effective">
                      Berlaku mulai (UTC)
                    </FieldLabel>
                    <Input
                      className="tabular-nums"
                      disabled={busy}
                      id="cal-effective"
                      min={today}
                      onChange={(event) => setEffectiveFrom(event.target.value)}
                      required
                      type="date"
                      value={effectiveFrom}
                    />
                  </Field>
                  <Button
                    className="min-h-11 sm:min-h-9"
                    disabled={busy || weekdays.length === 0}
                    isLoading={busy}
                    size="sm"
                    type="submit"
                  >
                    Simpan hari buka
                  </Button>
                </div>
              </form>
            ) : null}

            {calendar?.days.length ? (
              <ul className="divide-y divide-border rounded-[10px] border border-border bg-card">
                {calendar.days.map((day) => (
                  <li
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    key={day.date}
                  >
                    <div className="min-w-0">
                      <p className="text-label text-foreground">
                        {formatShortDay(day.date)}
                      </p>
                      {day.holiday_references.length > 0 ? (
                        <p className="truncate text-caption text-warning-strong">
                          {day.holiday_references.map((h) => h.name).join(", ")}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge
                        variant={
                          day.status === "open" ? "secondary" : "outline"
                        }
                      >
                        {day.status === "open" ? "Buka" : "Tutup"}
                      </Badge>
                      {isOwner && day.date >= today ? (
                        <Button
                          className="max-md:min-h-11"
                          disabled={busy}
                          onClick={() => void handleToggleDay(day)}
                          size="xs"
                          type="button"
                          variant="outline"
                        >
                          {day.status === "open" ? "Tutup" : "Buka"}
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <Separator />

          <section className="flex flex-col gap-3">
            <div>
              <h3 className="text-lead">Catatan hari libur</h3>
              <p className="mt-0.5 text-caption text-muted-foreground">
                Referensi libur hanya catatan dan tidak otomatis menutup outlet.
              </p>
            </div>

            {isOwner ? (
              <form
                className="flex flex-col gap-3 rounded-[12px] border border-border bg-surface-wash p-3.5"
                onSubmit={(event) => void handleAddHoliday(event)}
              >
                <FieldGroup className="grid gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="holiday-date">Tanggal</FieldLabel>
                    <Input
                      className="tabular-nums"
                      disabled={busy}
                      id="holiday-date"
                      onChange={(event) => setHolidayDate(event.target.value)}
                      required
                      type="date"
                      value={holidayDate}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="holiday-name">Nama libur</FieldLabel>
                    <Input
                      disabled={busy}
                      id="holiday-name"
                      maxLength={160}
                      minLength={2}
                      onChange={(event) => setHolidayName(event.target.value)}
                      placeholder="Contoh: Hari Natal"
                      required
                      value={holidayName}
                    />
                  </Field>
                </FieldGroup>
                <Button
                  className="min-h-11 w-full sm:min-h-8 sm:w-fit"
                  disabled={busy}
                  isLoading={busy}
                  size="sm"
                  type="submit"
                  variant="outline"
                >
                  Catat hari libur
                </Button>
              </form>
            ) : null}

            {mergedHolidays.length > 0 ? (
              <ul className="divide-y divide-border rounded-[10px] border border-border bg-card">
                {mergedHolidays.map((holiday) => (
                  <li
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                    key={`${holiday.id}-${holiday.holiday_date}`}
                  >
                    <span className="truncate text-label text-foreground">
                      {holiday.name}
                    </span>
                    <span className="shrink-0 text-caption text-muted-foreground tabular-nums">
                      {formatShortDay(holiday.holiday_date)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <FieldDescription>
                Belum ada catatan hari libur untuk periode ini.
              </FieldDescription>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  )
}
