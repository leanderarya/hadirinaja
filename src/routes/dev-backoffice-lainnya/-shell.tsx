import {
  AlertTriangle,
  CalendarRange,
  Clock3,
  LayoutGrid,
  MapPin,
  Users,
} from "lucide-react"
import type { ReactNode } from "react"

/**
 * Thin, temporary Nexus chrome for the preview (same as the Outlet preview,
 * plus "Lainnya"). A shared backoffice shell will replace this file.
 */
export function PreviewShell({
  children,
  devControls,
  organization,
}: {
  children: ReactNode
  devControls: ReactNode
  organization: string
}) {
  const navItem =
    "flex min-h-10 items-center gap-2.5 rounded-[8px] px-2.5 text-[13px] font-medium"
  const idle = `${navItem} text-muted-foreground hover:bg-muted`
  return (
    <div className="flex h-dvh min-h-0 overflow-hidden bg-canvas text-foreground">
      <aside
        aria-label="Navigasi utama"
        className="flex w-[240px] shrink-0 flex-col border-r border-border bg-card p-4"
      >
        <a
          className="px-2 pt-1 pb-6 text-[19px] font-bold tracking-tight"
          href="/dev-backoffice-lainnya"
        >
          HadirinAja
        </a>
        <p className="mb-2 px-2.5 text-overline">Presensi</p>
        <nav aria-label="Presensi" className="flex flex-col gap-1">
          <a className={idle} href="/dev-backoffice-hari-ini">
            <Clock3 aria-hidden="true" className="size-4" />
            Hari ini
          </a>
          <a className={idle} href="/dev-backoffice-perlu-ditindak">
            <AlertTriangle aria-hidden="true" className="size-4" />
            Perlu ditindak
          </a>
          <span
            aria-disabled="true"
            className={`${navItem} text-muted-foreground/70`}
          >
            <CalendarRange aria-hidden="true" className="size-4" />
            Rekap
            <span className="ml-auto text-caption">Segera</span>
          </span>
        </nav>
        <p className="mt-5 mb-2 px-2.5 text-overline">Organisasi</p>
        <nav aria-label="Organisasi" className="flex flex-col gap-1">
          <a className={idle} href="/dev-backoffice-karyawan">
            <Users aria-hidden="true" className="size-4" />
            Karyawan
          </a>
          <a className={idle} href="/dev-backoffice-outlet">
            <MapPin aria-hidden="true" className="size-4" />
            Outlet
          </a>
        </nav>
        <nav aria-label="Lainnya" className="mt-5 flex flex-col gap-1">
          <a
            aria-current="page"
            className={`${navItem} bg-muted text-foreground`}
            href="/dev-backoffice-lainnya"
          >
            <LayoutGrid aria-hidden="true" className="size-4 text-primary" />
            Lainnya
          </a>
        </nav>
        <p className="mt-auto border-t border-border pt-4 text-caption">
          {organization}
        </p>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-6">
          <p className="text-[13px] font-medium text-muted-foreground">
            {organization}
          </p>
          {devControls}
        </header>
        {children}
      </div>
    </div>
  )
}
