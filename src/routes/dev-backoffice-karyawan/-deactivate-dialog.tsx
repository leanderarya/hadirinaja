import { useState } from "react"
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
import { Textarea } from "@/components/ui/textarea"

/** Deactivation keeps history; the reason is required before confirming. */
export function DeactivateDialog({
  name,
  open,
  onConfirm,
  onOpenChange,
}: {
  name: string
  open: boolean
  onConfirm: (reason: string) => void
  onOpenChange: (open: boolean) => void
}) {
  const [reason, setReason] = useState("")
  return (
    <AlertDialog
      onOpenChange={(next) => {
        if (!next) setReason("")
        onOpenChange(next)
      }}
      open={open}
    >
      <AlertDialogContent data-backoffice-motion="">
        <AlertDialogHeader>
          <AlertDialogTitle>Nonaktifkan akses {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Tidak bisa masuk aplikasi. Riwayat presensi tetap tersimpan.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <label className="flex flex-col gap-1.5" htmlFor="deactivate-reason">
          <span className="text-label">Alasan</span>
          <Textarea
            id="deactivate-reason"
            onChange={(event) => setReason(event.target.value)}
            placeholder="Contoh: kontrak selesai"
            value={reason}
          />
        </label>
        <AlertDialogFooter>
          <AlertDialogCancel>Batal</AlertDialogCancel>
          <AlertDialogAction
            disabled={!reason.trim()}
            onClick={() => {
              onConfirm(reason.trim())
              setReason("")
            }}
            variant="destructive"
          >
            Nonaktifkan akses
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
