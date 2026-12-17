import { AlertTriangle } from "lucide-react"
import { useEffect, useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { formatShortDay } from "./-adapter"
import type { StaffingDeficit } from "./-types"

export function PublishDialog({
  open,
  onOpenChange,
  outletName,
  weekLabel,
  changedCellsCount,
  affectedEmployees,
  deficits,
  activateCutover,
  busy,
  conflictError,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  outletName: string
  weekLabel: string
  changedCellsCount: number
  affectedEmployees: Array<{ id: number; name: string }>
  deficits: StaffingDeficit[]
  activateCutover: boolean
  busy: boolean
  conflictError: string
  onConfirm: () => void
}) {
  const [acknowledged, setAcknowledged] = useState(false)

  useEffect(() => {
    if (!open || conflictError) {
      setAcknowledged(false)
    }
  }, [open, conflictError])

  const hasDeficits = deficits.length > 0
  const canConfirm = !busy && (!hasDeficits || acknowledged)

  return (
    <Dialog onOpenChange={(next) => !busy && onOpenChange(next)} open={open}>
      <DialogContent
        className="max-h-[85dvh] overflow-y-auto"
        data-backoffice-motion=""
      >
        <DialogHeader>
          <DialogTitle>
            {activateCutover
              ? "Terbitkan dan mulai pakai jadwal"
              : "Terbitkan jadwal"}
          </DialogTitle>
          <DialogDescription>
            {outletName} · {weekLabel}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          {conflictError ? (
            <Alert variant="destructive">
              <AlertTitle>Periksa ringkasan terbaru</AlertTitle>
              <AlertDescription>{conflictError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid grid-cols-2 gap-3 rounded-[10px] border border-border bg-surface-wash p-3">
            <div>
              <p className="text-caption text-muted-foreground">
                Kotak berubah
              </p>
              <p className="mt-0.5 text-subtitle tabular-nums">
                {changedCellsCount}
              </p>
            </div>
            <div>
              <p className="text-caption text-muted-foreground">
                Karyawan terdampak
              </p>
              <p className="mt-0.5 text-subtitle tabular-nums">
                {affectedEmployees.length}
              </p>
            </div>
          </div>

          {affectedEmployees.length > 0 ? (
            <div>
              <p className="mb-1.5 text-label text-foreground">
                Karyawan yang akan menerima jadwal
              </p>
              <p className="text-body text-muted-foreground">
                {affectedEmployees.map((employee) => employee.name).join(", ")}
              </p>
            </div>
          ) : null}

          {activateCutover ? (
            <p className="text-body text-foreground">
              Outlet ini akan mulai memakai jadwal mingguan sebagai dasar
              absen mulai {weekLabel}.
            </p>
          ) : null}

          {hasDeficits ? (
            <div className="flex flex-col gap-3 rounded-[10px] border border-warning-strong/30 bg-warning-soft p-3">
              <div className="flex items-start gap-2 text-warning-strong">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <div className="flex flex-col gap-1">
                  <p className="text-label text-warning-strong">
                    Kekurangan staf ({deficits.length} hari)
                  </p>
                  <ul className="flex flex-col gap-1 text-caption text-warning-strong tabular-nums">
                    {deficits.map((item) => (
                      <li key={item.work_date}>
                        {formatShortDay(item.work_date)}: {item.assigned}/
                        {item.required} staf (kurang {item.missing})
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <Field orientation="horizontal">
                <Checkbox
                  checked={acknowledged}
                  disabled={busy}
                  id="jadwal-ack-deficits"
                  onCheckedChange={(checked) =>
                    setAcknowledged(checked === true)
                  }
                />
                <FieldLabel
                  className="cursor-pointer text-label text-foreground"
                  htmlFor="jadwal-ack-deficits"
                >
                  Tetap terbitkan
                </FieldLabel>
              </Field>
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            disabled={busy}
            onClick={() => onOpenChange(false)}
            type="button"
            variant="outline"
          >
            Batal
          </Button>
          <Button
            disabled={!canConfirm}
            isLoading={busy}
            onClick={onConfirm}
            type="button"
          >
            {activateCutover
              ? "Terbitkan dan mulai pakai jadwal"
              : "Terbitkan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
