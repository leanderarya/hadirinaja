import { LocateFixed } from "lucide-react"
import { useState } from "react"
import { OutletGeofenceMap } from "@/components/outlet-geofence-map"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  type Coordinates,
  distanceMeters,
  validCoordinates,
} from "@/lib/geofence"
import { currentPosition } from "@/lib/geolocation"
import { parseCoordinates } from "./-add-sheet"

export function PointEditor({
  current,
  hideCancel = false,
  name,
  onCancel,
  onChange,
  point,
  radiusMeters,
}: {
  /** The point in force today; the distance moved is measured from here. */
  current: Coordinates | null
  /** Hide the nested cancel button when the parent section already provides Batal. */
  hideCancel?: boolean
  name: string
  onCancel: () => void
  onChange: (point: Coordinates) => void
  /** The draft point, or null while the outlet keeps the inherited point. */
  point: Coordinates | null
  radiusMeters: number
}) {
  const [position, setPosition] = useState<
    (Coordinates & { accuracy_meters: number }) | null
  >(null)
  const [locating, setLocating] = useState(false)
  const [locationError, setLocationError] = useState("")
  const [paste, setPaste] = useState(
    point ? `${point.latitude}, ${point.longitude}` : ""
  )
  const [pasteError, setPasteError] = useState("")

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
      setPosition(found)
      onChange({ latitude: found.latitude, longitude: found.longitude })
      setPaste(`${found.latitude.toFixed(7)}, ${found.longitude.toFixed(7)}`)
      setPasteError("")
    } finally {
      setLocating(false)
    }
  }

  function updatePaste(value: string) {
    setPaste(value)
    if (!value.trim()) {
      setPasteError("")
      return
    }
    const parsed = parseCoordinates(value)
    if (parsed) {
      setPasteError("")
      onChange(parsed)
    } else {
      setPasteError("Tempel koordinat dengan format -6.9667, 110.4167.")
    }
  }

  const moved = current && point ? distanceMeters(current, point) : 0
  const accuracyWeak =
    position !== null && position.accuracy_meters > radiusMeters

  return (
    <div className="flex flex-col gap-3">
      <div className="[&_.outlet-geofence-map]:!h-[240px] md:[&_.outlet-geofence-map]:!h-[280px]">
        <OutletGeofenceMap
          description="Klik peta atau isi koordinat untuk menentukan titik outlet."
          latitude={point?.latitude ?? null}
          longitude={point?.longitude ?? null}
          onChange={onChange}
          outletName={name}
          position={position}
          radiusMeters={radiusMeters}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label className="text-label" htmlFor="outlet-point-paste">
          Tempel koordinat dari Google Maps
        </label>
        <Input
          aria-describedby={pasteError ? "outlet-point-paste-error" : undefined}
          aria-invalid={pasteError ? true : undefined}
          id="outlet-point-paste"
          inputMode="decimal"
          onChange={(event) => updatePaste(event.target.value)}
          placeholder="-6.9667, 110.4167"
          value={paste}
        />
        {pasteError && (
          <p
            className="text-caption text-destructive"
            id="outlet-point-paste-error"
            role="alert"
          >
            {pasteError}
          </p>
        )}
      </div>

      {position && (
        <p className="text-caption" data-testid="locate-accuracy">
          Akurasi lokasi ±{Math.ceil(position.accuracy_meters)} m.
        </p>
      )}
      {accuracyWeak && (
        <Alert data-testid="accuracy-warning" variant="destructive">
          <AlertTitle>Akurasi lokasi rendah</AlertTitle>
          <AlertDescription>
            Akurasi ±{Math.ceil(position?.accuracy_meters ?? 0)} m lebih besar
            dari radius {radiusMeters} m. Titik yang dipakai mungkin bergeser;
            ambil lokasi di tempat terbuka atau isi koordinat manual.
          </AlertDescription>
        </Alert>
      )}
      {locationError && (
        <p className="text-caption text-destructive" role="alert">
          {locationError}
        </p>
      )}

      {current && point && moved >= 1 && (
        <p className="text-caption" data-testid="point-moved">
          Titik bergeser ±{Math.round(moved)} m dari titik saat ini.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          className="min-h-11 sm:min-h-8"
          disabled={locating}
          onClick={() => void locateMe()}
          size="sm"
          type="button"
          variant="outline"
        >
          <LocateFixed aria-hidden="true" data-icon="inline-start" />
          {locating ? "Mengambil lokasi…" : "Pakai lokasi saya"}
        </Button>
        {!hideCancel && (
          <Button onClick={onCancel} size="sm" type="button" variant="ghost">
            Batal ubah titik
          </Button>
        )}
      </div>
    </div>
  )
}

/** True when both coordinates point at the same spot. */
export function samePoint(
  a: Coordinates | null,
  b: Coordinates | null
): boolean {
  if (!a || !b) return a === b
  if (!validCoordinates(a) || !validCoordinates(b)) return false
  return distanceMeters(a, b) < 0.01
}
