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
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { ProfileDeletionPreview } from "./-data"
import type { Employee } from "./-types"
import { historySummary, identityBlockedText } from "./-workspace-copy"

export function ArchiveDialogs({
  archivePending,
  archivePreview,
  archiveTarget,
  identityConfirmName,
  identityDeleteError,
  identityDeleteOpen,
  onArchiveOpenChange,
  onCommitIdentityDelete,
  onCommitProfileAction,
  onIdentityConfirmNameChange,
  onIdentityDeleteOpenChange,
}: {
  archivePending: boolean
  archivePreview: ProfileDeletionPreview | null
  archiveTarget: Employee | null
  identityConfirmName: string
  identityDeleteError: string
  identityDeleteOpen: boolean
  onArchiveOpenChange: (open: boolean) => void
  onCommitIdentityDelete: () => void
  onCommitProfileAction: () => void
  onIdentityConfirmNameChange: (value: string) => void
  onIdentityDeleteOpenChange: (open: boolean) => void
}) {
  return (
    <>
      <AlertDialog
        onOpenChange={onArchiveOpenChange}
        open={Boolean(archiveTarget && archivePreview && !identityDeleteOpen)}
      >
        <AlertDialogContent className="w-[calc(100vw-32px)] max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {archivePreview?.mode === "archive"
                ? `Arsipkan ${archiveTarget?.name}?`
                : `Hapus ${archiveTarget?.name}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {archivePreview?.mode === "archive"
                ? `${historySummary(archivePreview.history, archivePreview.history_dates)}.`
                : "Karyawan ini belum punya riwayat absensi. Profilnya akan dihapus permanen."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {archivePreview?.mode === "archive" && (
            <ul className="list-disc pl-5 text-body">
              <li>Tidak bisa login atau absen</li>
              <li>Hilang dari daftar aktif</li>
              <li>Rekap lama tetap tersedia</li>
            </ul>
          )}
          {archivePreview?.blocked_reason && (
            <Alert variant="destructive">
              <AlertDescription>
                {archivePreview.blocked_reason}
              </AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter className="flex-col-reverse sm:flex-row">
            <AlertDialogCancel disabled={archivePending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={archivePending || !archivePreview?.can_proceed}
              onClick={onCommitProfileAction}
            >
              {archivePreview?.mode === "archive"
                ? "Arsipkan"
                : "Hapus permanen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        onOpenChange={onIdentityDeleteOpenChange}
        open={identityDeleteOpen}
      >
        <AlertDialogContent className="w-[calc(100vw-32px)] max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hapus permanen {archiveTarget?.name}?
            </AlertDialogTitle>
            {archivePreview?.identity_blocked_reason && (
              <Alert variant="destructive">
                <AlertDescription>
                  {identityBlockedText(archivePreview.identity_blocked_reason)}
                </AlertDescription>
              </Alert>
            )}
            <AlertDialogDescription>
              Riwayat yang tetap tercatat tanpa nama:{" "}
              {historySummary(
                archivePreview?.identity_history ?? {},
                archivePreview?.history_dates
              )}
              .
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col gap-3 text-body">
            <p className="text-label">Yang dihapus selamanya</p>
            <ul className="list-disc pl-5">
              <li>
                Nama dan profil, akses login organisasi ini, PIN, dan undangan.
              </li>
              <li>Jadwal mulai hari ini dan semua foto bukti absen.</li>
            </ul>
            <p>
              Hari dan jam absen tetap dihitung di Rekap dengan nama “Karyawan
              terhapus”. Tidak bisa dipulihkan.
            </p>
            {!archivePreview?.identity_blocked_reason && (
              <label
                className="flex flex-col gap-1 text-caption"
                htmlFor="identity-delete-confirm"
              >
                Ketik nama karyawan untuk mengonfirmasi
                <Input
                  autoComplete="off"
                  autoFocus
                  className="h-11"
                  disabled={archivePending}
                  id="identity-delete-confirm"
                  onChange={(event) =>
                    onIdentityConfirmNameChange(event.target.value)
                  }
                  value={identityConfirmName}
                />
              </label>
            )}
            {identityDeleteError && (
              <Alert variant="destructive">
                <AlertDescription role="alert">
                  {identityDeleteError}
                </AlertDescription>
              </Alert>
            )}
          </div>
          <AlertDialogFooter className="flex-col-reverse sm:flex-row">
            <AlertDialogCancel disabled={archivePending}>
              {archivePreview?.identity_blocked_reason ? "Tutup" : "Batal"}
            </AlertDialogCancel>
            {!archivePreview?.identity_blocked_reason && (
              <Button
                disabled={
                  archivePending ||
                  !archivePreview?.can_delete_identity ||
                  identityConfirmName.trim().toLocaleLowerCase("id-ID") !==
                    (archiveTarget?.name.trim().toLocaleLowerCase("id-ID") ??
                      "")
                }
                onClick={onCommitIdentityDelete}
                type="button"
                variant="destructive"
              >
                {archivePending ? "Menghapus…" : "Hapus permanen"}
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
