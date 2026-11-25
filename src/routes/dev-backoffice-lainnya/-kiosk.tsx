import { Copy, MonitorSmartphone, Plus, RefreshCw } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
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
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import {
  formatDay,
  kioskStatus,
  lastSeenLabel,
  OUTLETS,
  PAIRING_TTL_MS,
  previewPairingCode,
  remainingLabel,
} from "./-fixture"
import { PanelFrame, PanelMessage } from "./-panel"
import type {
  KioskDevice,
  KioskStatus,
  PairingCode,
  Simulation,
} from "./-types"

export const ISSUE_DELAY_MS = 400

const STATUS: Record<
  KioskStatus,
  { label: string; variant: "success" | "warning" | "outline" }
> = {
  active: { label: "Aktif", variant: "success" },
  expired: { label: "Perlu diperbarui", variant: "warning" },
  revoked: { label: "Dicabut", variant: "outline" },
}

export function KioskPanel({
  devices,
  simulation,
  onRetry,
  onRevoke,
  onIssued,
}: {
  devices: KioskDevice[]
  simulation: Simulation
  onRetry: () => void
  onRevoke: (device: KioskDevice, reason: string) => void
  onIssued: (name: string, renewal: boolean) => void
}) {
  const [pairing, setPairing] = useState<{ device: KioskDevice | null } | null>(
    null
  )
  const [revoking, setRevoking] = useState<KioskDevice | null>(null)
  const readOnly = simulation === "tidak-berwenang"
  const ready = simulation === "berisi" || simulation === "kosong"

  return (
    <PanelFrame
      action={
        ready &&
        devices.length > 0 && (
          <Button onClick={() => setPairing({ device: null })} type="button">
            <Plus aria-hidden="true" data-icon="inline-start" />
            Pasang kiosk
          </Button>
        )
      }
      caption={
        readOnly
          ? "Hanya Owner yang mengelola perangkat kiosk"
          : "Perangkat bersama untuk absen dengan PIN di outlet"
      }
      title="Kiosk"
    >
      {simulation === "memuat" ? (
        <div
          aria-label="Memuat perangkat…"
          className="flex flex-col gap-3 p-5"
          role="status"
        >
          {[0, 1, 2].map((key) => (
            <Skeleton className="h-12 motion-reduce:animate-none" key={key} />
          ))}
        </div>
      ) : simulation === "gagal" ? (
        <PanelMessage
          action={
            <Button onClick={onRetry} type="button" variant="outline">
              <RefreshCw aria-hidden="true" data-icon="inline-start" />
              Coba lagi
            </Button>
          }
          title="Daftar kiosk belum dapat dimuat. Coba lagi."
        />
      ) : readOnly ? (
        <PanelMessage
          description="Minta Owner bila kiosk di outlet Anda bermasalah."
          icon={<MonitorSmartphone aria-hidden="true" className="size-5" />}
          title="Perangkat kiosk dikelola Owner"
        />
      ) : devices.length === 0 ? (
        <PanelMessage
          action={
            <Button onClick={() => setPairing({ device: null })} type="button">
              <Plus aria-hidden="true" data-icon="inline-start" />
              Pasang kiosk
            </Button>
          }
          description="Pasang kiosk bila karyawan absen dari satu perangkat bersama di outlet. Tanpa kiosk, karyawan absen dari HP masing-masing."
          icon={<MonitorSmartphone aria-hidden="true" className="size-5" />}
          title="Belum ada kiosk"
        />
      ) : (
        <table className="w-full table-fixed text-left">
          <thead className="sticky top-0 z-10 bg-muted">
            <tr className="h-10 text-overline">
              <th className="px-5 font-semibold" scope="col">
                Perangkat
              </th>
              <th className="w-[150px] px-3 font-semibold" scope="col">
                Outlet
              </th>
              <th className="w-[140px] px-3 font-semibold" scope="col">
                Terakhir aktif
              </th>
              <th className="w-[130px] px-3 font-semibold" scope="col">
                Status
              </th>
              <th className="w-[200px] px-5" scope="col">
                <span className="sr-only">Tindakan</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {devices.map((device) => {
              const status = kioskStatus(device)
              return (
                <tr
                  className="h-14 border-b border-border last:border-b-0"
                  data-kiosk-row={device.id}
                  key={device.id}
                >
                  <td className="truncate px-5 text-label">{device.name}</td>
                  <td className="truncate px-3 text-body">
                    {device.outlet_name}
                  </td>
                  <td className="truncate px-3 text-body tabular-nums">
                    {lastSeenLabel(device.last_seen_at)}
                  </td>
                  <td className="px-3">
                    <Badge
                      className={
                        status === "revoked" ? "text-muted-foreground" : ""
                      }
                      variant={STATUS[status].variant}
                    >
                      {STATUS[status].label}
                    </Badge>
                  </td>
                  <td className="px-5">
                    <span className="flex items-center justify-end gap-2">
                      {status === "revoked" ? (
                        <span className="text-caption">
                          {device.revoked_at &&
                            `Dicabut ${formatDay(device.revoked_at)}`}
                        </span>
                      ) : (
                        <>
                          {status === "expired" && (
                            <Button
                              onClick={() => setPairing({ device })}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              Perbarui akses
                            </Button>
                          )}
                          <Button
                            aria-label={`Cabut ${device.name}`}
                            onClick={() => setRevoking(device)}
                            size="sm"
                            type="button"
                            variant="ghost"
                          >
                            Cabut
                          </Button>
                        </>
                      )}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      {!readOnly && (
        <>
          <PairingDialog
            key={pairing?.device?.id ?? (pairing ? "new" : "closed")}
            onClose={(issuedFor) => {
              if (issuedFor) onIssued(issuedFor, Boolean(pairing?.device))
              setPairing(null)
            }}
            open={pairing !== null}
            renewal={pairing?.device ?? null}
          />
          <RevokeDialog
            device={revoking}
            onClose={() => setRevoking(null)}
            onConfirm={(reason) => {
              if (revoking) onRevoke(revoking, reason)
              setRevoking(null)
            }}
          />
        </>
      )}
    </PanelFrame>
  )
}

/**
 * Two steps: name + outlet, then the one-time code with a live countdown.
 * Real backend: 12 characters, valid 5 minutes, shown once.
 */
export function PairingDialog({
  open,
  renewal,
  onClose,
}: {
  open: boolean
  renewal: KioskDevice | null
  /** Called with the device name when a code was issued, otherwise null. */
  onClose: (issuedFor: string | null) => void
}) {
  const [name, setName] = useState(renewal?.name ?? "")
  const [outletId, setOutletId] = useState(
    renewal ? String(renewal.outlet_id) : ""
  )
  const [errors, setErrors] = useState<{ name?: string; outlet?: string }>({})
  const [pending, setPending] = useState(false)
  const [code, setCode] = useState<PairingCode | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [copied, setCopied] = useState(false)
  const sequence = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const nameId = useId()
  const outletFieldId = useId()

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    []
  )

  useEffect(() => {
    if (!code) return
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [code])

  const remaining = code ? Date.parse(code.expires_at) - now : 0
  const expired = code !== null && remaining <= 0

  function issue() {
    const next: typeof errors = {}
    if (!name.trim()) next.name = "Isi nama perangkat."
    if (!outletId) next.outlet = "Pilih outlet tempat kiosk dipasang."
    setErrors(next)
    if (next.name || next.outlet) {
      document.getElementById(next.name ? nameId : outletFieldId)?.focus()
      return
    }
    setPending(true)
    timer.current = setTimeout(() => {
      sequence.current += 1
      const issuedAt = Date.now()
      setCode({
        pairing_code: previewPairingCode(sequence.current + name.length),
        expires_at: new Date(issuedAt + PAIRING_TTL_MS).toISOString(),
      })
      setNow(issuedAt)
      setCopied(false)
      setPending(false)
    }, ISSUE_DELAY_MS)
  }

  async function copy() {
    if (!code) return
    try {
      await navigator.clipboard?.writeText(code.pairing_code)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  const outletName = OUTLETS.find(({ id }) => String(id) === outletId)?.name

  return (
    <Dialog
      onOpenChange={(next) => {
        if (!next) onClose(code ? name.trim() : null)
      }}
      open={open}
    >
      <DialogContent className="sm:max-w-[440px]" data-lainnya-motion="">
        <DialogHeader>
          <DialogTitle>
            {renewal ? `Perbarui akses ${renewal.name}` : "Pasang kiosk"}
          </DialogTitle>
          <DialogDescription>
            {code
              ? `Masukkan kode ini di layar kiosk ${outletName ?? ""}. Kode hanya ditampilkan sekali.`
              : "Beri nama perangkat, lalu buat kode pemasangan untuk dimasukkan di kiosk."}
          </DialogDescription>
        </DialogHeader>

        {code ? (
          <div className="flex flex-col gap-3" data-pairing-code-step="">
            <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-muted/40 px-4 py-3">
              <p
                className={`flex gap-2 text-mono text-[22px] font-semibold tracking-[0.08em] ${expired ? "text-muted-foreground line-through" : ""}`}
                data-pairing-code={code.pairing_code}
                data-sensitive-pairing=""
              >
                <span className="sr-only">
                  {`Kode pemasangan ${code.pairing_code.split("").join(" ")}`}
                </span>
                {[0, 4, 8].map((start) => (
                  <span aria-hidden="true" key={start}>
                    {code.pairing_code.slice(start, start + 4)}
                  </span>
                ))}
              </p>
              <Button
                disabled={expired}
                onClick={copy}
                size="sm"
                type="button"
                variant="outline"
              >
                <Copy aria-hidden="true" data-icon="inline-start" />
                {copied ? "Disalin" : "Salin kode"}
              </Button>
            </div>
            {expired ? (
              <p className="text-caption text-destructive" role="alert">
                Kode kedaluwarsa. Buat kode baru.
              </p>
            ) : (
              <p className="text-caption tabular-nums" data-testid="countdown">
                {`Berlaku ${remainingLabel(remaining)} lagi`}
              </p>
            )}
            <span aria-live="polite" className="sr-only">
              {copied ? "Kode disalin" : ""}
            </span>
          </div>
        ) : (
          <form
            className="flex flex-col gap-4"
            id="pairing-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault()
              issue()
            }}
          >
            <div className="flex flex-col gap-1">
              <label className="text-caption" htmlFor={nameId}>
                Nama perangkat
              </label>
              <Input
                aria-describedby={errors.name ? `${nameId}-error` : undefined}
                aria-invalid={errors.name ? true : undefined}
                autoComplete="off"
                disabled={Boolean(renewal)}
                id={nameId}
                onChange={(event) => {
                  setName(event.target.value)
                  if (errors.name) setErrors({ ...errors, name: undefined })
                }}
                placeholder="Tablet kasir"
                value={name}
              />
              {errors.name && (
                <p
                  className="text-caption text-destructive"
                  id={`${nameId}-error`}
                >
                  {errors.name}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-caption" htmlFor={outletFieldId}>
                Outlet
              </label>
              <NativeSelect
                aria-describedby={
                  errors.outlet ? `${outletFieldId}-error` : undefined
                }
                aria-invalid={errors.outlet ? true : undefined}
                className="w-full"
                disabled={Boolean(renewal)}
                id={outletFieldId}
                onChange={(event) => {
                  setOutletId(event.target.value)
                  if (errors.outlet) setErrors({ ...errors, outlet: undefined })
                }}
                value={outletId}
              >
                <NativeSelectOption value="">Pilih outlet</NativeSelectOption>
                {OUTLETS.map((outlet) => (
                  <NativeSelectOption key={outlet.id} value={String(outlet.id)}>
                    {outlet.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {errors.outlet && (
                <p
                  className="text-caption text-destructive"
                  id={`${outletFieldId}-error`}
                >
                  {errors.outlet}
                </p>
              )}
            </div>
          </form>
        )}

        <DialogFooter>
          {code ? (
            expired ? (
              <Button onClick={issue} type="button">
                Buat kode baru
              </Button>
            ) : (
              <Button onClick={() => onClose(name.trim())} type="button">
                Selesai
              </Button>
            )
          ) : (
            <>
              <Button
                onClick={() => onClose(null)}
                type="button"
                variant="outline"
              >
                Batal
              </Button>
              <Button disabled={pending} form="pairing-form" type="submit">
                {pending && <Spinner data-icon="inline-start" />}
                Buat kode
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Revocation needs a written reason before the destructive action runs. */
export function RevokeDialog({
  device,
  onClose,
  onConfirm,
}: {
  device: KioskDevice | null
  onClose: () => void
  onConfirm: (reason: string) => void
}) {
  const [reason, setReason] = useState("")
  const [error, setError] = useState("")
  const fieldId = useId()

  function close() {
    setReason("")
    setError("")
    onClose()
  }

  function confirm() {
    if (reason.trim().length < 3) {
      setError("Tulis alasan pencabutan, minimal 3 karakter.")
      document.getElementById(fieldId)?.focus()
      return
    }
    onConfirm(reason.trim())
    setReason("")
    setError("")
  }

  return (
    <AlertDialog
      onOpenChange={(open) => !open && close()}
      open={device !== null}
    >
      <AlertDialogContent data-lainnya-motion="">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {device ? `Cabut akses ${device.name}?` : "Cabut akses"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            Kiosk langsung keluar dan tidak bisa dipakai absen. Akses tidak
            dapat dipulihkan; pasang ulang bila perlu.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex flex-col gap-1">
          <label className="text-caption" htmlFor={fieldId}>
            Alasan pencabutan
          </label>
          <Textarea
            aria-describedby={error ? `${fieldId}-error` : `${fieldId}-hint`}
            aria-invalid={error ? true : undefined}
            id={fieldId}
            onChange={(event) => {
              setReason(event.target.value)
              if (error) setError("")
            }}
            placeholder="Contoh: perangkat hilang"
            rows={3}
            value={reason}
          />
          {error ? (
            <p
              className="text-caption text-destructive"
              id={`${fieldId}-error`}
            >
              {error}
            </p>
          ) : (
            <p className="text-caption" id={`${fieldId}-hint`}>
              Catatan pratinjau: API pencabutan belum menyimpan alasan.
            </p>
          )}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Batal</AlertDialogCancel>
          <Button onClick={confirm} type="button" variant="destructive">
            Cabut akses
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
