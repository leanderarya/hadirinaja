import { useEffect, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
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
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { ApiError } from "@/lib/api"
import { buildMinStaffPayload, ISO_WEEKDAY_LABELS } from "./-adapter"
import { updateMinStaff } from "./-api"
import type { MinStaffMap } from "./-types"

type InputsState = Record<keyof MinStaffMap, string>

function toInputs(minStaff: MinStaffMap | null): InputsState {
  return {
    "1": minStaff?.["1"] ? String(minStaff["1"]) : "",
    "2": minStaff?.["2"] ? String(minStaff["2"]) : "",
    "3": minStaff?.["3"] ? String(minStaff["3"]) : "",
    "4": minStaff?.["4"] ? String(minStaff["4"]) : "",
    "5": minStaff?.["5"] ? String(minStaff["5"]) : "",
    "6": minStaff?.["6"] ? String(minStaff["6"]) : "",
    "7": minStaff?.["7"] ? String(minStaff["7"]) : "",
  }
}

export function MinStaffPanelSheet({
  open,
  onOpenChange,
  outletId,
  outletName,
  minStaff,
  isOwner,
  onChanged,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  outletId: number
  outletName: string
  minStaff: MinStaffMap | null
  isOwner: boolean
  onChanged: (message: string) => Promise<void> | void
}) {
  const [inputs, setInputs] = useState<InputsState>(() => toInputs(minStaff))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (open) {
      setInputs(toInputs(minStaff))
      setError("")
    }
  }, [open, minStaff])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!isOwner || busy) return
    setError("")
    for (const { key, label } of ISO_WEEKDAY_LABELS) {
      const raw = inputs[key].trim()
      if (!raw) continue
      const parsed = Number(raw)
      if (!Number.isInteger(parsed) || parsed < 0) {
        setError(`Target ${label} harus angka bulat 0 atau lebih.`)
        return
      }
    }

    setBusy(true)
    try {
      const payload = buildMinStaffPayload(inputs)
      await updateMinStaff(outletId, payload, crypto.randomUUID())
      onOpenChange(false)
      await onChanged("Target staf disimpan.")
    } catch (caught) {
      const msg =
        caught instanceof ApiError
          ? caught.message
          : "Target staf belum berhasil disimpan."
      setError(msg)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet onOpenChange={(next) => !busy && onOpenChange(next)} open={open}>
      <SheetContent
        className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md"
        data-backoffice-motion=""
        side="right"
      >
        <SheetHeader className="shrink-0 border-b border-border px-5 py-4 pr-14">
          <SheetTitle className="text-subtitle">Target staf</SheetTitle>
          <SheetDescription className="text-caption">
            {outletName} · Kosongkan jika tanpa target harian.
          </SheetDescription>
        </SheetHeader>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => void handleSubmit(event)}
        >
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            <FieldGroup className="gap-3">
              {ISO_WEEKDAY_LABELS.map(({ key, label }) => (
                <Field
                  className="grid grid-cols-[1fr_110px] items-center gap-3"
                  key={key}
                >
                  <FieldLabel htmlFor={`min-staff-${key}`}>{label}</FieldLabel>
                  <Input
                    className="text-right tabular-nums"
                    disabled={!isOwner || busy}
                    id={`min-staff-${key}`}
                    inputMode="numeric"
                    min={0}
                    onChange={(event) =>
                      setInputs((prev) => ({
                        ...prev,
                        [key]: event.target.value,
                      }))
                    }
                    placeholder="Tanpa target"
                    step={1}
                    type="number"
                    value={inputs[key]}
                  />
                </Field>
              ))}
            </FieldGroup>

            <FieldDescription>
              Kekurangan staf hanya menampilkan peringatan saat menerbitkan
              jadwal.
            </FieldDescription>
          </div>

          {isOwner ? (
            <SheetFooter className="shrink-0 flex-row justify-end gap-2 border-t border-border bg-surface-wash px-5 py-3">
              <Button
                className="max-md:min-h-11"
                disabled={busy}
                onClick={() => onOpenChange(false)}
                type="button"
                variant="outline"
              >
                Batal
              </Button>
              <Button
                className="max-md:min-h-11"
                disabled={busy}
                isLoading={busy}
                type="submit"
              >
                Simpan target
              </Button>
            </SheetFooter>
          ) : null}
        </form>
      </SheetContent>
    </Sheet>
  )
}
