import { Archive, Clock, Pencil, Plus } from "lucide-react"
import { useEffect, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { ApiError } from "@/lib/api"
import {
  activeShiftTemplates,
  formatShiftTimeRange,
  formatShortDay,
  latestShiftVersion,
} from "./-adapter"
import {
  archiveShift,
  createShift,
  renameShift,
  reviseShift,
} from "./-api"
import type { ShiftTemplate } from "./-types"

type EditAction =
  | { kind: "create" }
  | { kind: "rename"; template: ShiftTemplate }
  | { kind: "hours"; template: ShiftTemplate }
  | null

function errorMessage(caught: unknown, fallback: string) {
  if (caught instanceof ApiError) {
    const first = caught.errors
      ? Object.values(caught.errors).flat()[0]
      : undefined
    return first ?? caught.message
  }
  return caught instanceof Error ? caught.message : fallback
}

function validateHours(
  startTime: string,
  endTime: string,
  crossesMidnight: boolean
): string | null {
  const validTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
  if (!validTime(startTime) || !validTime(endTime)) {
    return "Isi jam mulai dan selesai dalam format 24 jam."
  }
  const toMin = (value: string) =>
    Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
  const start = toMin(startTime)
  const end = toMin(endTime)
  const duration = crossesMidnight ? (end - start + 1440) % 1440 : end - start
  if (
    duration < 15 ||
    duration > 1080 ||
    (crossesMidnight ? end >= start : end <= start)
  ) {
    return "Durasi 15 menit–18 jam. Centang lintas tengah malam jika melewati 00:00."
  }
  return null
}

export function ShiftPanelSheet({
  open,
  onOpenChange,
  templates,
  isOwner,
  today,
  initialCreate = false,
  onChanged,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  templates: readonly ShiftTemplate[]
  isOwner: boolean
  today: string
  initialCreate?: boolean
  onChanged: (message: string) => Promise<void> | void
}) {
  const [action, setAction] = useState<EditAction>(null)
  const [archiveTarget, setArchiveTarget] = useState<ShiftTemplate | null>(null)
  const [name, setName] = useState("")
  const [startTime, setStartTime] = useState("08:00")
  const [endTime, setEndTime] = useState("16:00")
  const [crossesMidnight, setCrossesMidnight] = useState(false)
  const [effectiveFrom, setEffectiveFrom] = useState(today)
  const [formError, setFormError] = useState("")
  const [busy, setBusy] = useState(false)

  const active = activeShiftTemplates(templates)
  const archived = templates.filter((item) => Boolean(item.archived_at))

  useEffect(() => {
    if (!open) {
      setAction(null)
      setArchiveTarget(null)
      setFormError("")
      return
    }
    if (initialCreate && isOwner) {
      startCreate()
    }
  }, [open, initialCreate, isOwner])

  function startCreate() {
    setAction({ kind: "create" })
    setName("")
    setStartTime("08:00")
    setEndTime("16:00")
    setCrossesMidnight(false)
    setEffectiveFrom(today)
    setFormError("")
  }

  function startRename(template: ShiftTemplate) {
    setAction({ kind: "rename", template })
    setName(template.name)
    setFormError("")
  }

  function startHours(template: ShiftTemplate) {
    const latest = latestShiftVersion(template)
    setAction({ kind: "hours", template })
    setStartTime(latest?.start_time.slice(0, 5) ?? "08:00")
    setEndTime(latest?.end_time.slice(0, 5) ?? "16:00")
    setCrossesMidnight(latest?.crosses_midnight ?? false)
    setEffectiveFrom(today)
    setFormError("")
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!action || !isOwner || busy) return
    setFormError("")

    if (action.kind === "create" || action.kind === "rename") {
      const trimmed = name.trim()
      if (trimmed.length < 2 || trimmed.length > 120) {
        setFormError("Nama shift wajib 2–120 karakter.")
        return
      }
    }

    if (action.kind === "create" || action.kind === "hours") {
      const timeErr = validateHours(startTime, endTime, crossesMidnight)
      if (timeErr) {
        setFormError(timeErr)
        return
      }
      if (!effectiveFrom || effectiveFrom < today) {
        setFormError("Tanggal berlaku minimal hari ini.")
        return
      }
    }

    setBusy(true)
    const key = crypto.randomUUID()
    try {
      if (action.kind === "create") {
        await createShift(
          {
            name: name.trim(),
            start_time: startTime,
            end_time: endTime,
            crosses_midnight: crossesMidnight,
            effective_from: effectiveFrom,
            reason: "Buat template shift baru",
          },
          key
        )
        setAction(null)
        await onChanged("Shift baru ditambahkan.")
      } else if (action.kind === "rename") {
        await renameShift(
          action.template.id,
          { name: name.trim(), reason: "Ubah nama shift" },
          key
        )
        setAction(null)
        await onChanged("Nama shift diperbarui.")
      } else if (action.kind === "hours") {
        await reviseShift(
          action.template.id,
          {
            start_time: startTime,
            end_time: endTime,
            crosses_midnight: crossesMidnight,
            effective_from: effectiveFrom,
            reason: "Perbarui jam shift",
          },
          key
        )
        setAction(null)
        await onChanged("Jam shift diperbarui.")
      }
    } catch (caught) {
      setFormError(errorMessage(caught, "Perubahan shift belum berhasil."))
    } finally {
      setBusy(false)
    }
  }

  async function confirmArchive() {
    if (!archiveTarget || !isOwner || busy) return
    setBusy(true)
    setFormError("")
    try {
      await archiveShift(
        archiveTarget.id,
        { reason: "Arsipkan template shift" },
        crypto.randomUUID()
      )
      setArchiveTarget(null)
      await onChanged("Shift diarsipkan.")
    } catch (caught) {
      setFormError(errorMessage(caught, "Shift belum dapat diarsipkan."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Sheet onOpenChange={(next) => !busy && onOpenChange(next)} open={open}>
        <SheetContent
          className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
          data-backoffice-motion=""
          side="right"
        >
          <SheetHeader className="shrink-0 border-b border-border px-5 py-4 pr-14">
            <SheetTitle className="text-subtitle">Shift</SheetTitle>
            {!isOwner ? (
              <SheetDescription className="text-caption">
                Hanya Owner yang dapat mengubah.
              </SheetDescription>
            ) : null}
          </SheetHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
            {formError && !action ? (
              <Alert variant="destructive">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}

            {isOwner && action === null ? (
              <Button
                className="min-h-11 w-full sm:min-h-9 sm:w-fit"
                onClick={startCreate}
                type="button"
              >
                <Plus aria-hidden="true" data-icon="inline-start" />
                Shift baru
              </Button>
            ) : null}

            {action ? (
              <form
                className="flex flex-col gap-4 rounded-[12px] border border-border bg-surface-wash p-4"
                onSubmit={(event) => void handleSubmit(event)}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lead">
                    {action.kind === "create"
                      ? "Shift baru"
                      : action.kind === "rename"
                        ? `Ubah nama: ${action.template.name}`
                        : `Ubah jam: ${action.template.name}`}
                  </h3>
                </div>

                {formError ? (
                  <Alert variant="destructive">
                    <AlertDescription>{formError}</AlertDescription>
                  </Alert>
                ) : null}

                <FieldGroup className="gap-3">
                  {action.kind === "create" || action.kind === "rename" ? (
                    <Field>
                      <FieldLabel htmlFor="shift-name">Nama shift</FieldLabel>
                      <Input
                        disabled={busy}
                        id="shift-name"
                        maxLength={120}
                        minLength={2}
                        onChange={(event) => setName(event.target.value)}
                        placeholder="Contoh: Pagi"
                        required
                        value={name}
                      />
                    </Field>
                  ) : null}

                  {action.kind === "create" || action.kind === "hours" ? (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <Field>
                          <FieldLabel htmlFor="shift-start">
                            Jam mulai
                          </FieldLabel>
                          <Input
                            className="tabular-nums"
                            disabled={busy}
                            id="shift-start"
                            onChange={(event) => {
                              const nextStart = event.target.value
                              setStartTime(nextStart)
                              if (nextStart && endTime && endTime <= nextStart) {
                                setCrossesMidnight(true)
                              }
                            }}
                            required
                            type="time"
                            value={startTime}
                          />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor="shift-end">
                            Jam selesai
                          </FieldLabel>
                          <Input
                            className="tabular-nums"
                            disabled={busy}
                            id="shift-end"
                            onChange={(event) => {
                              const nextEnd = event.target.value
                              setEndTime(nextEnd)
                              if (startTime && nextEnd && nextEnd <= startTime) {
                                setCrossesMidnight(true)
                              }
                            }}
                            required
                            type="time"
                            value={endTime}
                          />
                        </Field>
                      </div>

                      <Field orientation="horizontal">
                        <Checkbox
                          checked={crossesMidnight}
                          disabled={busy}
                          id="shift-midnight"
                          onCheckedChange={(checked) =>
                            setCrossesMidnight(checked === true)
                          }
                        />
                        <FieldLabel
                          className="cursor-pointer"
                          htmlFor="shift-midnight"
                        >
                          Lintas tengah malam (+1 hari)
                        </FieldLabel>
                      </Field>

                      <Field>
                        <FieldLabel htmlFor="shift-effective">
                          Berlaku mulai tanggal
                        </FieldLabel>
                        <Input
                          className="tabular-nums"
                          disabled={busy}
                          id="shift-effective"
                          min={today}
                          onChange={(event) =>
                            setEffectiveFrom(event.target.value)
                          }
                          required
                          type="date"
                          value={effectiveFrom}
                        />
                        {action.kind === "hours" ? (
                          <FieldDescription>
                            Jadwal terbit sebelumnya tetap memakai jam lama.
                          </FieldDescription>
                        ) : null}
                      </Field>
                    </>
                  ) : null}
                </FieldGroup>

                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    disabled={busy}
                    onClick={() => setAction(null)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    Batal
                  </Button>
                  <Button disabled={busy} isLoading={busy} size="sm" type="submit">
                    Simpan
                  </Button>
                </div>
              </form>
            ) : null}

            {active.length === 0 ? (
              <p className="text-body text-muted-foreground">
                Belum ada template shift aktif.
              </p>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {active.map((template) => {
                  const latest = latestShiftVersion(template)
                  const currentVersion =
                    [...template.versions]
                      .filter((v) => v.effective_from <= today)
                      .sort((a, b) => b.revision - a.revision)[0] ?? latest
                  const upcoming = template.versions
                    .filter((v) => v.effective_from > today)
                    .sort((a, b) =>
                      a.effective_from.localeCompare(b.effective_from)
                    )
                  return (
                    <li
                      className="flex flex-col gap-2 rounded-[10px] border border-border bg-card p-3.5"
                      key={template.id}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-label text-foreground">
                            {template.name}
                          </p>
                          {currentVersion ? (
                            <p className="mt-0.5 text-caption text-muted-foreground tabular-nums">
                              {formatShiftTimeRange(
                                currentVersion.start_time,
                                currentVersion.end_time,
                                currentVersion.crosses_midnight
                              )}
                            </p>
                          ) : null}
                        </div>
                        {isOwner ? (
                          <div className="flex shrink-0 items-center gap-1">
                            <Button
                              aria-label={`Ubah nama ${template.name}`}
                              className="max-md:min-h-11 max-md:min-w-11"
                              disabled={busy}
                              onClick={() => startRename(template)}
                              size="icon-sm"
                              title="Ubah nama"
                              type="button"
                              variant="ghost"
                            >
                              <Pencil aria-hidden="true" />
                            </Button>
                            <Button
                              aria-label={`Ubah jam ${template.name}`}
                              className="max-md:min-h-11 max-md:min-w-11"
                              disabled={busy}
                              onClick={() => startHours(template)}
                              size="icon-sm"
                              title="Ubah jam"
                              type="button"
                              variant="ghost"
                            >
                              <Clock aria-hidden="true" />
                            </Button>
                            <Button
                              aria-label={`Arsipkan ${template.name}`}
                              className="max-md:min-h-11 max-md:min-w-11"
                              disabled={busy}
                              onClick={() => setArchiveTarget(template)}
                              size="icon-sm"
                              title="Arsipkan"
                              type="button"
                              variant="ghost"
                            >
                              <Archive aria-hidden="true" />
                            </Button>
                          </div>
                        ) : null}
                      </div>
                      {upcoming.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {upcoming.map((version) => (
                            <Badge key={version.id} variant="outline">
                              Mulai {formatShortDay(version.effective_from)}:{" "}
                              {formatShiftTimeRange(
                                version.start_time,
                                version.end_time,
                                version.crosses_midnight
                              )}
                            </Badge>
                          ))}
                        </div>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            )}

            {archived.length > 0 ? (
              <details className="rounded-[10px] border border-border bg-surface-wash px-3.5 py-2">
                <summary className="cursor-pointer py-1 text-label text-muted-foreground">
                  Diarsipkan ({archived.length})
                </summary>
                <ul className="mt-2 flex flex-col gap-1.5 pb-1">
                  {archived.map((template) => {
                    const latest = latestShiftVersion(template)
                    return (
                      <li
                        className="flex items-center justify-between gap-2 text-caption text-muted-foreground"
                        key={template.id}
                      >
                        <span className="truncate">{template.name}</span>
                        {latest ? (
                          <span className="shrink-0 tabular-nums">
                            {formatShiftTimeRange(
                              latest.start_time,
                              latest.end_time,
                              latest.crosses_midnight
                            )}
                          </span>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              </details>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>

      <AlertDialog
        onOpenChange={(next) => !next && !busy && setArchiveTarget(null)}
        open={archiveTarget !== null}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Arsipkan {archiveTarget?.name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Shift tidak lagi muncul di pilihan jadwal baru. Jadwal yang sudah
              terbit tetap menyimpan riwayat jam shift ini.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Batal</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={() => void confirmArchive()}
            >
              Arsipkan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
