import type { Outlet } from "./-types"

const WIDTH = 360
const HEIGHT = 240
/** Meters represented by one SVG unit; check-ins up to ~170 m stay in view. */
const METERS_PER_UNIT = 1

/**
 * Offline placeholder for the radius map. The production map
 * (OutletGeofenceMap) needs network tiles, so this draws the Outlet pin, the
 * radius circle and (when the data exists) recent check-in points in SVG.
 */
export function RadiusMap({
  outlet,
  radiusMeters,
}: {
  outlet: Outlet
  radiusMeters: number
}) {
  const cx = WIDTH / 2
  const cy = HEIGHT / 2
  const r = radiusMeters / METERS_PER_UNIT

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
    <figure className="relative m-0 overflow-hidden rounded-[8px] border border-border bg-canvas">
      <svg
        aria-label={`Peta ${outlet.name}: radius absen ${radiusMeters} m dari titik Outlet`}
        className="block h-auto w-full"
        role="img"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      >
        <title>{`Radius absen ${outlet.name}`}</title>
        <g className="stroke-border" strokeWidth="10">
          <line x1="0" x2={WIDTH} y1="70" y2="58" />
          <line x1="0" x2={WIDTH} y1="182" y2="196" />
          <line x1="96" x2="120" y1="0" y2={HEIGHT} />
          <line x1="268" x2="250" y1="0" y2={HEIGHT} />
        </g>
        <g className="stroke-border" strokeWidth="3">
          <line x1="0" x2={WIDTH} y1="126" y2="122" />
          <line x1="184" x2="178" y1="0" y2={HEIGHT} />
        </g>
        <circle
          className="fill-primary/10 stroke-primary transition-[r] duration-150 ease-out motion-reduce:transition-none"
          cx={cx}
          cy={cy}
          data-testid="radius-circle"
          strokeWidth="1.5"
          style={{ r }}
        />
        {outlet.checkInDistances.map((distance, index) => {
          const angle = (index * 137.5 * Math.PI) / 180
          const d = distance / METERS_PER_UNIT
          const outside = distance > radiusMeters
          return (
            <circle
              className={
                outside
                  ? "fill-warning stroke-card transition-[fill] duration-150 motion-reduce:transition-none"
                  : "fill-muted-foreground/60 transition-[fill] duration-150 motion-reduce:transition-none"
              }
              cx={cx + Math.cos(angle) * d}
              cy={cy + Math.sin(angle) * d}
              data-outside={outside || undefined}
              key={index}
              r={outside ? 4 : 3}
              strokeWidth={outside ? 1.5 : 0}
            />
          )
        })}
        <g transform={`translate(${cx} ${cy})`}>
          <path
            className="fill-primary"
            d="M0 0 C-6 -8 -9 -12 -9 -16 A9 9 0 1 1 9 -16 C9 -12 6 -8 0 0 Z"
          />
          <circle className="fill-card" cy="-16" r="3.5" />
        </g>
      </svg>
      <figcaption className="absolute bottom-2 left-2 rounded-[6px] bg-card/90 px-2 py-0.5 text-caption">
        Peta contoh offline
      </figcaption>
    </figure>
  )
}
