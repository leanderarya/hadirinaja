import { OutletGeofenceMap } from "@/components/outlet-geofence-map"
import type { Outlet } from "./-types"

/**
 * Read-only outlet map: the Outlet pin and the attendance radius circle drawn
 * on the shared Leaflet component. The editor lives in `-point-editor.tsx`.
 */
export function RadiusMap({
  outlet,
  radiusMeters,
}: {
  outlet: Outlet
  radiusMeters: number
}) {
  if (outlet.latitude === null || outlet.longitude === null)
    return (
      <figure className="m-0 flex min-h-[240px] flex-col items-center justify-center gap-1 rounded-[8px] border border-dashed border-border bg-canvas p-5 text-center">
        <figcaption className="text-label">Titik lokasi belum diisi</figcaption>
        <p className="text-caption">
          Titik dan radius diperiksa saat karyawan presensi. Isi titik outlet
          agar peta dapat ditampilkan.
        </p>
      </figure>
    )

  return (
    <div className="[&_.outlet-geofence-map]:!h-[240px] md:[&_.outlet-geofence-map]:!h-[280px]">
      <OutletGeofenceMap
        description={`Titik dan radius ${radiusMeters} m outlet ${outlet.name}. Karyawan harus berada di dalam lingkaran saat presensi.`}
        latitude={outlet.latitude}
        longitude={outlet.longitude}
        outletName={outlet.name}
        radiusMeters={radiusMeters}
      />
    </div>
  )
}
