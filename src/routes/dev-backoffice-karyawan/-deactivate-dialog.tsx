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
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"

/**
 * Deactivation keeps attendance history. The API stores no reason, so the
 * production page shows a plain confirmation; the preview keeps the reason box.
 */
export function DeactivateDialog({
  error,
  name,
  open,
  pending,
  requireReason,
  onConfirm,
  onOpenChange,
}: {
  error?: string
  name: string
  open: boolean
  pending?: boolean
  requireReason: boolean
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
            {requireReason
              ? "Tidak bisa masuk aplikasi. Riwayat presensi tetap tersimpan."
              : "Akun tidak bisa masuk lagi. Riwayat presensi tetap tersimpan."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {requireReason ? (
          <label className="flex flex-col gap-1.5" htmlFor="deactivate-reason">
            <span className="text-label">Alasan</span>
            <Textarea
              id="deactivate-reason"
              onChange={(event) => setReason(event.target.value)}
              placeholder="Contoh: kontrak selesai"
              value={reason}
            />
          </label>
        ) : null}
        {error ? (
          <p className="text-caption text-danger-strong" role="alert">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Batal</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending || (requireReason && !reason.trim())}
            onClick={() => {
              onConfirm(reason.trim())
              setReason("")
            }}
            variant="destructive"
          >
            {pending && <Spinner data-icon="inline-start" />}
            Nonaktifkan akses
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Reactivation is the same confirmation, with the opposite outcome. */
export function ReactivateDialog({
  error,
  name,
  open,
  pending,
  onConfirm,
  onOpenChange,
}: {
  error?: string
  name: string
  open: boolean
  pending?: boolean
  onConfirm: () => void
  onOpenChange: (open: boolean) => void
}) {
  return (
    <AlertDialog onOpenChange={onOpenChange} open={open}>
      <AlertDialogContent data-backoffice-motion="">
        <AlertDialogHeader>
          <AlertDialogTitle>Aktifkan kembali akses {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Akun bisa masuk lagi dengan peran dan Outlet yang sama.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error ? (
          <p className="text-caption text-danger-strong" role="alert">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Batal</AlertDialogCancel>
          <AlertDialogAction disabled={pending} onClick={onConfirm}>
            {pending && <Spinner data-icon="inline-start" />}
            Aktifkan akses
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
