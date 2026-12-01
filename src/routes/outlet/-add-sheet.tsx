import { LocateFixed } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { OutletGeofenceMap } from "@/components/outlet-geofence-map"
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
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { currentPosition } from "@/lib/geolocation"
import { RADIUS_MAX, RADIUS_MIN, RADIUS_STEP } from "./-rules"

export type NewOutletInput = {
  name: string
  address: string
  coordinates: string
  radiusMeters: string
  radiusFollowsOrganization?: boolean
  photoRule?: "inherit" | "required" | "optional"
  autoCheckoutHours?: string
}

type Errors = Partial<Record<keyof NewOutletInput, string>>
type TextField = "name" | "address" | "coordinates" | "radiusMeters"

/** Parses "-6.9667, 110.4167" into a coordinate pair. */
export function parseCoordinates(value: string) {
  const parts = value.split(",").map((part) => Number(part.trim()))
  if (parts.length !== 2 || parts.some((part) => !Number.isFinite(part)))
    return null
  const [latitude, longitude] = parts
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
  return { latitude, longitude }
}

export function validateOutlet(input: NewOutletInput): Errors {
  const errors: Errors = {}
  if (!input.name.trim()) errors.name = "Isi nama outlet."
  if (input.address.length > 500)
    errors.address = "Alamat maksimal 500 karakter."
  if (!parseCoordinates(input.coordinates))
    errors.coordinates = "Tempel koordinat dengan format -6.9667, 110.4167."
  if (!input.radiusFollowsOrganization) {
    const radius = Number(input.radiusMeters)
    if (!Number.isFinite(radius) || radius < RADIUS_MIN)
      errors.radiusMeters = `Radius minimal ${RADIUS_MIN} m.`
    else if (radius > RADIUS_MAX)
      errors.radiusMeters = `Radius maksimal ${RADIUS_MAX} m.`
  }
  return errors
}

export function AddOutletSheet({
  defaultRadius,
  error,
  open,
  pending = false,
  onOpenChange,
  onSubmit,
}: {
  defaultRadius: number
  /** Message from the API (422), shown above the footer. */
  error?: string
  open: boolean
  pending?: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (input: NewOutletInput) => void
}) {
  const empty: NewOutletInput = {
    name: "",
    address: "",
    coordinates: "",
    radiusMeters: String(defaultRadius),
    radiusFollowsOrganization: true,
    photoRule: "inherit",
    autoCheckoutHours: "inherit",
  }
  const [input, setInput] = useState(empty)
  const [errors, setErrors] = useState<Errors>({})
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [locating, setLocating] = useState(false)
  const [locationError, setLocationError] = useState("")
  const [accuracy, setAccuracy] = useState<number | null>(null)
  const wasOpen = useRef(false)
  const point = parseCoordinates(input.coordinates)
  const filled =
    input.name.trim() !== "" ||
    input.address.trim() !== "" ||
    input.coordinates.trim() !== ""

  const reset = useCallback(() => {
    setInput({
      name: "",
      address: "",
      coordinates: "",
      radiusMeters: String(defaultRadius),
      radiusFollowsOrganization: true,
      photoRule: "inherit",
      autoCheckoutHours: "inherit",
    })
    setErrors({})
    setLocationError("")
    setAccuracy(null)
  }, [defaultRadius])
  useEffect(() => {
    if (open !== wasOpen.current) reset()
    wasOpen.current = open
  }, [open, reset])
  function requestClose() {
    if (pending) return
    if (filled) setConfirmDiscard(true)
    else {
      reset()
      onOpenChange(false)
    }
  }
  function update(
    key: Exclude<keyof NewOutletInput, "radiusFollowsOrganization">,
    value: string | undefined
  ) {
    setInput((current) => ({ ...current, [key]: value }))
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }))
  }
  async function locateMe() {
    setLocating(true)
    setLocationError("")
    try {
      const found = await currentPosition()
      if (!found) {
        setLocationError(
          "Lokasi belum dapat diambil. Periksa izin lokasi dan koneksi, lalu coba lagi."
        )
        return
      }
      setAccuracy(found.accuracy_meters)
      update(
        "coordinates",
        `${found.latitude.toFixed(7)}, ${found.longitude.toFixed(7)}`
      )
    } finally {
      setLocating(false)
    }
  }
  function submit() {
    if (pending) return
    const next = validateOutlet(input)
    setErrors(next)
    if (Object.keys(next).length > 0) {
      document.getElementById(`new-${Object.keys(next)[0]}`)?.focus()
      return
    }
    onSubmit(input)
  }

  const field = (
    key: TextField,
    label: string,
    props: React.ComponentProps<typeof Input> = {}
  ) => (
    <div className="flex flex-col gap-1">
      <label className="text-caption" htmlFor={`new-${key}`}>
        {label}
      </label>
      <Input
        aria-describedby={errors[key] ? `new-${key}-error` : undefined}
        aria-invalid={errors[key] ? true : undefined}
        className="h-9 text-[13px]"
        id={`new-${key}`}
        onChange={(event) => update(key, event.target.value)}
        value={input[key]}
        {...props}
      />
      {errors[key] && (
        <p className="text-caption text-destructive" id={`new-${key}-error`}>
          {errors[key]}
        </p>
      )}
    </div>
  )

  return (
    <>
      <Sheet
        onOpenChange={(next) => (next ? onOpenChange(true) : requestClose())}
        open={open}
      >
        <SheetContent
          className="w-[420px] gap-0 sm:max-w-[420px]"
          data-backoffice-motion=""
          side="right"
        >
          <SheetHeader className="border-b border-border p-5">
            <SheetTitle>Tambah outlet</SheetTitle>
            <SheetDescription>
              Outlet baru mengikuti aturan presensi organisasi.
            </SheetDescription>
          </SheetHeader>
          <form
            className="flex flex-1 flex-col gap-4 overflow-y-auto p-5"
            id="add-outlet-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault()
              submit()
            }}
          >
            {field("name", "Nama outlet", { autoComplete: "off" })}
            <div className="flex flex-col gap-1">
              <label className="text-caption" htmlFor="new-address">
                Alamat (opsional)
              </label>
              <Textarea
                aria-describedby={
                  errors.address ? "new-address-error" : undefined
                }
                aria-invalid={errors.address ? true : undefined}
                id="new-address"
                maxLength={500}
                onChange={(event) => update("address", event.target.value)}
                rows={3}
                value={input.address}
              />
              <p className="text-caption">
                {input.address.length}/500 karakter
              </p>
              {errors.address && (
                <p
                  className="text-caption text-destructive"
                  id="new-address-error"
                >
                  {errors.address}
                </p>
              )}
            </div>
            {field("coordinates", "Titik lokasi", {
              inputMode: "decimal",
              placeholder: "-6.9667, 110.4167",
            })}
            <div className="flex flex-col gap-2">
              <Button
                disabled={locating}
                onClick={() => void locateMe()}
                size="sm"
                type="button"
                variant="outline"
              >
                <LocateFixed aria-hidden="true" data-icon="inline-start" />
                {locating ? "Mengambil lokasi…" : "Pakai lokasi saya"}
              </Button>
              {accuracy != null && (
                <p className="text-caption" data-testid="add-locate-accuracy">
                  Akurasi lokasi ±{Math.ceil(accuracy)} m.
                </p>
              )}
              {locationError && (
                <p className="text-caption text-destructive" role="alert">
                  {locationError}
                </p>
              )}
            </div>
            {point && (
              <OutletGeofenceMap
                description="Klik peta untuk menyesuaikan titik outlet baru."
                latitude={point.latitude}
                longitude={point.longitude}
                onChange={(next) =>
                  update("coordinates", `${next.latitude}, ${next.longitude}`)
                }
                outletName={input.name.trim() || "outlet baru"}
                radiusMeters={
                  input.radiusFollowsOrganization
                    ? defaultRadius
                    : Number(input.radiusMeters)
                }
              />
            )}
            <details className="rounded-lg border border-border p-3">
              <summary className="cursor-pointer text-label">
                Aturan presensi
              </summary>
              <div className="mt-3 flex flex-col gap-3">
                <label
                  className="flex flex-col gap-1 text-caption"
                  htmlFor="new-radius-source"
                >
                  Radius absen
                  <NativeSelect
                    id="new-radius-source"
                    onChange={(event) =>
                      setInput((current) => ({
                        ...current,
                        radiusFollowsOrganization:
                          event.target.value === "organization",
                      }))
                    }
                    value={
                      input.radiusFollowsOrganization
                        ? "organization"
                        : "custom"
                    }
                  >
                    <NativeSelectOption value="organization">
                      Ikuti organisasi
                    </NativeSelectOption>
                    <NativeSelectOption value="custom">
                      Atur khusus
                    </NativeSelectOption>
                  </NativeSelect>
                </label>
                {!input.radiusFollowsOrganization &&
                  field("radiusMeters", "Radius absen (m)", {
                    inputMode: "numeric",
                    max: RADIUS_MAX,
                    min: RADIUS_MIN,
                    step: RADIUS_STEP,
                    type: "number",
                  })}
                <label
                  className="flex flex-col gap-1 text-caption"
                  htmlFor="new-photo-rule"
                >
                  Foto saat absen
                  <NativeSelect
                    id="new-photo-rule"
                    onChange={(event) =>
                      update(
                        "photoRule",
                        event.target.value as NewOutletInput["photoRule"]
                      )
                    }
                    value={input.photoRule}
                  >
                    <NativeSelectOption value="inherit">
                      Ikuti organisasi
                    </NativeSelectOption>
                    <NativeSelectOption value="required">
                      Wajib
                    </NativeSelectOption>
                    <NativeSelectOption value="optional">
                      Tidak wajib
                    </NativeSelectOption>
                  </NativeSelect>
                </label>
                <label
                  className="flex flex-col gap-1 text-caption"
                  htmlFor="new-auto-checkout"
                >
                  Absen keluar otomatis
                  <NativeSelect
                    id="new-auto-checkout"
                    onChange={(event) =>
                      update("autoCheckoutHours", event.target.value)
                    }
                    value={input.autoCheckoutHours}
                  >
                    <NativeSelectOption value="inherit">
                      Ikuti organisasi
                    </NativeSelectOption>
                    {[8, 10, 12, 14, 16].map((hours) => (
                      <NativeSelectOption key={hours} value={String(hours)}>
                        {hours} jam
                      </NativeSelectOption>
                    ))}
                    <NativeSelectOption value="off">Mati</NativeSelectOption>
                  </NativeSelect>
                </label>
              </div>
            </details>
            <p className="text-caption">
              Salin titik dari aplikasi peta di ponsel saat berada di outlet,
              atau ketuk peta untuk menyesuaikan titik.
            </p>
          </form>
          {error && (
            <p
              className="border-t border-border px-5 py-3 text-caption text-destructive"
              role="alert"
            >
              {error}
            </p>
          )}
          <SheetFooter className="flex-row justify-end gap-2 border-t border-border p-5">
            <Button
              disabled={pending}
              onClick={requestClose}
              type="button"
              variant="outline"
            >
              Batal
            </Button>
            <Button disabled={pending} form="add-outlet-form" type="submit">
              {pending ? "Menyimpan…" : "Tambah outlet"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
      <AlertDialog onOpenChange={setConfirmDiscard} open={confirmDiscard}>
        <AlertDialogContent data-backoffice-motion="">
          <AlertDialogHeader>
            <AlertDialogTitle>Buang data outlet baru?</AlertDialogTitle>
            <AlertDialogDescription>
              Data yang sudah diisi tidak disimpan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Lanjut mengisi</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmDiscard(false)
                reset()
                onOpenChange(false)
              }}
              variant="destructive"
            >
              Buang data
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
