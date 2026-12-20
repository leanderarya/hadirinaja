import {
  ArrowUpRight,
  Building2,
  CalendarOff,
  History,
  Info,
  MonitorSmartphone,
  ShieldCheck,
} from "lucide-react"
import type { ReactNode } from "react"
import { AppInstallOption } from "@/components/app-install-option"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Skeleton } from "@/components/ui/skeleton"
import type { RoleSummary } from "./-types"

const CARD =
  "h-full py-0 motion-reduce:transition-none nexus:motion-reduce:transition-none"
const FRAME =
  "h-full rounded-[var(--radius-card)] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"

function EntryBody({
  icon,
  title,
  value,
  caption,
  trailing,
}: {
  icon: ReactNode
  title: string
  value: ReactNode
  caption: ReactNode
  trailing?: ReactNode
}) {
  return (
    <CardContent className="flex min-h-[92px] flex-col justify-between px-5 py-4">
      <span className="flex items-center gap-2 text-label text-muted-foreground">
        {icon}
        <span className="truncate">{title}</span>
        {trailing && <span className="ml-auto shrink-0">{trailing}</span>}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-subtitle">{value}</span>
        <span className="min-h-4 truncate text-caption">{caption}</span>
      </span>
    </CardContent>
  )
}

export type KioskCardModel = {
  enabled: boolean
  canManage: boolean
  deviceCount: number
  onOpen?: () => void
}

/** Summary cards for the remaining modules. */
export function EntryCards({
  activityCount,
  loading,
  readOnly,
  roleSummary,
  accessHref = "/karyawan?tab=pending",
  scheduleMode = "explain",
  organizationName = "Organisasi Contoh",
  onRenameOrganization,
  kiosk,
}: {
  activityCount: number | null
  loading: boolean
  readOnly: boolean
  roleSummary: RoleSummary
  /** Where the access card links; production uses `/karyawan`. */
  accessHref?: string
  /** Preview explains the unused schedule feature; production shows it plainly. */
  scheduleMode?: "explain" | "text"
  organizationName?: string
  onRenameOrganization?: () => void
  kiosk?: KioskCardModel | null
}) {
  if (loading) {
    return (
      <div
        aria-label="Memuat ringkasan…"
        className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3"
        role="status"
      >
        {[0, 1, 2].map((key) => (
          <Skeleton
            className="h-[92px] rounded-[var(--radius-card)] motion-reduce:animate-none"
            key={key}
          />
        ))}
      </div>
    )
  }

  const activityValue =
    activityCount === null ? "—" : `${activityCount} aktivitas`

  return (
    <ul
      aria-label="Fitur lainnya"
      className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3"
    >
      <li className="min-w-0">
        <Card className={CARD}>
          <CardContent className="flex min-h-[92px] flex-col gap-2 px-5 py-4">
            <span className="flex items-center gap-2 text-label text-muted-foreground">
              <Building2 aria-hidden="true" className="size-4" />
              <span>Organisasi</span>
            </span>
            <p className="break-words text-subtitle">{organizationName}</p>
            <p className="text-caption">Nama tampil di seluruh aplikasi</p>
            {!readOnly && onRenameOrganization ? (
              <Button
                className="min-h-11 self-start nexus:min-h-9"
                onClick={onRenameOrganization}
                size="sm"
                type="button"
                variant="outline"
              >
                Ubah nama
              </Button>
            ) : null}
          </CardContent>
        </Card>
      </li>
      <li className="min-w-0">
        <Card className={CARD}>
          <EntryBody
            caption="7 hari · hanya baca"
            icon={<History aria-hidden="true" className="size-4" />}
            title="Riwayat aktivitas"
            value={activityValue}
          />
        </Card>
      </li>
      <li className="min-w-0">
        <ScheduleCard mode={scheduleMode} organizationName={organizationName} />
      </li>
      <li className="min-w-0">
        {readOnly ? (
          <Card className={`${CARD} bg-card/60`}>
            <EntryBody
              caption=""
              icon={<ShieldCheck aria-hidden="true" className="size-4" />}
              title="Akses & peran"
              value="Dikelola Owner"
            />
          </Card>
        ) : (
          <a
            aria-label={`Akses & peran: ${roleSummary.employee} karyawan, ${roleSummary.owner} Owner, ${roleSummary.supervisor} Supervisor. Kelola undangan di Karyawan`}
            className="block h-full rounded-[var(--radius-card)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            href={accessHref}
          >
            <Card className={CARD}>
              <EntryBody
                caption={`${roleSummary.owner} Owner · ${roleSummary.supervisor} Supervisor`}
                icon={<ShieldCheck aria-hidden="true" className="size-4" />}
                title="Akses & peran"
                trailing={
                  <ArrowUpRight aria-hidden="true" className="size-4" />
                }
                value={`${roleSummary.employee} karyawan`}
              />
            </Card>
          </a>
        )}
      </li>
      {kiosk ? (
        <li className="min-w-0">
          <KioskCard kiosk={kiosk} />
        </li>
      ) : null}
      <AppInstallOption variant="lainnya" />
    </ul>
  )
}

/** Kiosk card: quiet when V1.0 disables it, actionable for an Owner otherwise. */
function KioskCard({ kiosk }: { kiosk: KioskCardModel }) {
  if (!kiosk.enabled) {
    return (
      <Card className={`${CARD} bg-card/60`}>
        <EntryBody
          caption=""
          icon={<MonitorSmartphone aria-hidden="true" className="size-4" />}
          title="Kiosk"
          value={
            <span className="text-muted-foreground">
              Kiosk belum tersedia di versi ini.
            </span>
          }
        />
      </Card>
    )
  }

  if (!kiosk.canManage) {
    return (
      <Card className={`${CARD} bg-card/60`}>
        <EntryBody
          caption=""
          icon={<MonitorSmartphone aria-hidden="true" className="size-4" />}
          title="Kiosk"
          value={<span className="text-muted-foreground">Dikelola Owner</span>}
        />
      </Card>
    )
  }

  return (
    <button
      aria-label={`Kiosk: ${kiosk.deviceCount} perangkat terdaftar. Kelola perangkat kiosk`}
      className={FRAME}
      onClick={kiosk.onOpen}
      type="button"
    >
      <Card className={CARD}>
        <EntryBody
          caption="Kode pemasangan berlaku 5 menit"
          icon={<MonitorSmartphone aria-hidden="true" className="size-4" />}
          title="Kiosk"
          trailing={<ArrowUpRight aria-hidden="true" className="size-4" />}
          value={`${kiosk.deviceCount} perangkat`}
        />
      </Card>
    </button>
  )
}

/** Unused feature. In production it is a plain text card; the preview explains it. */
function ScheduleCard({
  mode = "explain",
  organizationName = "Organisasi Contoh",
}: {
  mode?: "explain" | "text"
  organizationName?: string
}) {
  if (mode === "text") {
    return (
      <Card className={`${CARD} bg-card/60`} data-unused-feature="">
        <EntryBody
          caption="Aktifkan bila butuh jadwal"
          icon={<CalendarOff aria-hidden="true" className="size-4" />}
          title="Jadwal & shift"
          value={<span className="text-muted-foreground">Tidak dipakai</span>}
        />
      </Card>
    )
  }

  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            aria-label="Jadwal & shift, tidak dipakai. Lihat penjelasan"
            className={`w-full ${FRAME}`}
            data-unused-feature=""
            type="button"
          />
        }
      >
        <Card className={`${CARD} bg-card/60`}>
          <EntryBody
            caption="Aktifkan bila butuh jadwal"
            icon={<CalendarOff aria-hidden="true" className="size-4" />}
            title="Jadwal & shift"
            trailing={<Info aria-hidden="true" className="size-4" />}
            value={<span className="text-muted-foreground">Tidak dipakai</span>}
          />
        </Card>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-80 gap-3"
        data-backoffice-motion=""
      >
        <PopoverHeader>
          <PopoverTitle className="text-label">
            Jadwal & shift belum dipakai
          </PopoverTitle>
          <PopoverDescription className="text-body">
            {`${organizationName} belum memakai jadwal di aplikasi. Absen tetap bisa dilakukan kapan saja.`}
          </PopoverDescription>
        </PopoverHeader>
        <p className="text-caption">
          Aktifkan bila outlet butuh shift, hari libur tetap, atau penanda
          terlambat. Setelah jadwal pertama disusun, menu Jadwal muncul di
          navigasi.
        </p>
        <a
          className="inline-flex items-center gap-1 text-label text-primary underline-offset-4 hover:underline"
          href="/jadwal"
        >
          Lihat cara kerja Jadwal
          <ArrowUpRight aria-hidden="true" className="size-4" />
        </a>
      </PopoverContent>
    </Popover>
  )
}
