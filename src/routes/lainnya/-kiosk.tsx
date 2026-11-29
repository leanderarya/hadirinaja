import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { ApiError } from "@/lib/api"
import { parseInstant, toInstantDate } from "@/lib/instant"
import type { KioskRow } from "@/routes/dev-backoffice-lainnya/-types"

function statusOf(device: KioskRow): string {
  if (device.revokedAt) return "Dicabut"
  if (!device.expiresAt || parseInstant(device.expiresAt) <= Date.now())
    return "Kedaluwarsa"
  return "Aktif"
}

function formatWib(value: string | null): string {
  if (!value) return "Belum tersedia"
  const date = toInstantDate(value)
  if (!date) return "Belum tersedia"
  return date.toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
  })
}

/**
 * Owner-only kiosk device sheet, mirroring the old settings page: issue a
 * one-time pairing code and revoke an existing device. Revoke takes no reason.
 */
export function KioskSheet({
  open,
  onOpenChange,
  devices,
  outlets,
  loading,
  loadError,
  pairing,
  onReload,
  onPair,
  onRevoke,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  devices: KioskRow[]
  outlets: Array<{ id: number; name: string }>
  loading: boolean
  loadError: string
  pairing: { code: string; expiresAt: string } | null
  onReload: () => Promise<void>
  onPair: (input: { outletId: number; name: string }) => Promise<void>
  onRevoke: (id: number) => Promise<void>
}) {
  const [outletId, setOutletId] = useState("")
  const [name, setName] = useState("")
  const [pending, setPending] = useState(false)
  const [revoking, setRevoking] = useState<number | null>(null)
  const [error, setError] = useState("")

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setError("")
    setPending(true)
    try {
      await onPair({ outletId: Number(outletId), name: name.trim() })
      setName("")
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.errors
            ? Object.values(caught.errors).flat().join(" ")
            : caught.message
          : "Kode pemasangan belum dapat dibuat."
      )
    } finally {
      setPending(false)
    }
  }

  async function revoke(id: number) {
    if (revoking !== null) return
    setError("")
    setRevoking(id)
    try {
      await onRevoke(id)
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Akses perangkat belum dapat dicabut."
      )
    } finally {
      setRevoking(null)
    }
  }

  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className="w-[480px] gap-0 sm:max-w-[480px]"
        data-backoffice-motion=""
        side="right"
      >
        <SheetHeader className="border-b border-border p-5">
          <SheetTitle>Perangkat kiosk</SheetTitle>
          <SheetDescription>
            Kode pemasangan berlaku 5 menit dan hanya dapat digunakan sekali.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5 pb-20">
          {loadError ? (
            <p className="text-caption text-danger-strong" role="alert">
              {loadError}
            </p>
          ) : null}

          {pairing ? (
            <div
              className="rounded-[var(--radius-card)] border border-border bg-muted/30 p-4"
              role="status"
            >
              <p className="text-caption">Kode pemasangan kiosk</p>
              <p className="text-title tabular-nums">{pairing.code}</p>
              <p className="text-caption">
                Berlaku sampai {formatWib(pairing.expiresAt)} WIB.
              </p>
            </div>
          ) : null}

          {error ? (
            <p className="text-caption text-danger-strong" role="alert">
              {error}
            </p>
          ) : null}

          <section
            aria-label="Perangkat terdaftar"
            className="flex flex-col gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-label">Perangkat terdaftar</h3>
              <Button
                disabled={loading}
                onClick={() => void onReload()}
                size="sm"
                type="button"
                variant="outline"
              >
                {loading ? "Memuat…" : "Muat ulang"}
              </Button>
            </div>
            {devices.length === 0 ? (
              <p className="text-body text-muted-foreground">
                Belum ada perangkat terdaftar.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {devices.map((device) => (
                  <li
                    className="rounded-[var(--radius-card)] border border-border p-3"
                    key={device.id}
                  >
                    <p className="text-label">
                      {device.name} · {device.outletName}
                    </p>
                    <p className="text-caption">
                      {statusOf(device)} · Dipasangkan{" "}
                      {formatWib(device.pairedAt)}
                    </p>
                    <p className="text-caption">
                      Terakhir terlihat {formatWib(device.lastSeenAt)}
                    </p>
                    {device.revokedAt ? (
                      <p className="mt-1 text-caption">
                        Dicabut {formatWib(device.revokedAt)}.
                      </p>
                    ) : (
                      <Button
                        className="mt-2"
                        disabled={revoking !== null}
                        onClick={() => void revoke(device.id)}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        {revoking === device.id
                          ? "Mencabut…"
                          : "Cabut akses perangkat"}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => void submit(event)}
          >
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="kiosk-outlet">Outlet</FieldLabel>
                <NativeSelect
                  disabled={pending || outlets.length === 0}
                  id="kiosk-outlet"
                  onChange={(event) => setOutletId(event.target.value)}
                  required
                  value={outletId}
                >
                  <NativeSelectOption value="">Pilih outlet</NativeSelectOption>
                  {outlets.map((outlet) => (
                    <NativeSelectOption
                      key={outlet.id}
                      value={String(outlet.id)}
                    >
                      {outlet.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
              <Field>
                <FieldLabel htmlFor="kiosk-name">Nama perangkat</FieldLabel>
                <Input
                  disabled={pending}
                  id="kiosk-name"
                  maxLength={120}
                  onChange={(event) => setName(event.target.value)}
                  required
                  value={name}
                />
                <FieldDescription>
                  Misalnya "Kiosk Outlet Utara".
                </FieldDescription>
              </Field>
              <Button
                disabled={
                  pending || !name.trim() || !outletId || outlets.length === 0
                }
                type="submit"
              >
                {pending ? "Membuat kode…" : "Buat kode pemasangan"}
              </Button>
            </FieldGroup>
          </form>
        </div>
      </SheetContent>
    </Sheet>
  )
}
