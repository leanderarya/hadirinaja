import {
  ArrowUpRight,
  CalendarOff,
  History,
  Info,
  MonitorSmartphone,
  ShieldCheck,
} from "lucide-react"
import type { ReactNode } from "react"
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
import { ORGANIZATION, ROLE_SUMMARY } from "./-fixture"
import type { Tab } from "./-types"

const FRAME =
  "h-full rounded-[var(--radius-card)] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
const CARD =
  "h-full py-0 transition-colors duration-150 ease-out hover:border-border-hover motion-reduce:transition-none nexus:motion-reduce:transition-none"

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

/** Entry cards: Kiosk and Riwayat select the panel; the other two explain or link. */
export function EntryCards({
  activeKiosks,
  inactiveKiosks,
  activityCount,
  loading,
  readOnly,
  tab,
  onSelect,
}: {
  activeKiosks: number | null
  inactiveKiosks: string
  activityCount: number | null
  loading: boolean
  readOnly: boolean
  tab: Tab
  onSelect: (tab: Tab) => void
}) {
  if (loading) {
    return (
      <div
        aria-label="Memuat ringkasan…"
        className="grid shrink-0 grid-cols-12 gap-5"
        role="status"
      >
        {[0, 1, 2, 3].map((key) => (
          <Skeleton
            className="col-span-3 h-[92px] rounded-[var(--radius-card)] motion-reduce:animate-none"
            key={key}
          />
        ))}
      </div>
    )
  }

  const pick = (id: Tab, label: string, body: ReactNode) => (
    <button
      aria-controls="lainnya-panel"
      aria-label={label}
      aria-pressed={tab === id}
      className={`w-full ${FRAME} ${tab === id ? "ring-2 ring-primary" : ""}`}
      id={`lainnya-entry-${id}`}
      onClick={() => onSelect(id)}
      type="button"
    >
      <Card className={CARD}>{body}</Card>
    </button>
  )

  const kioskValue = readOnly
    ? "Dikelola Owner"
    : activeKiosks === null
      ? "—"
      : `${activeKiosks} aktif`
  const kioskCaption = readOnly ? "" : inactiveKiosks
  const activityValue =
    activityCount === null ? "—" : `${activityCount} aktivitas`

  return (
    <ul aria-label="Fitur lainnya" className="grid shrink-0 grid-cols-12 gap-5">
      <li className="col-span-3 min-w-0">
        {pick(
          "kiosk",
          `Kiosk, ${kioskValue}`,
          <EntryBody
            caption={kioskCaption}
            icon={<MonitorSmartphone aria-hidden="true" className="size-4" />}
            title="Kiosk"
            value={kioskValue}
          />
        )}
      </li>
      <li className="col-span-3 min-w-0">
        {pick(
          "riwayat",
          `Riwayat aktivitas, ${activityValue} dalam 7 hari`,
          <EntryBody
            caption="7 hari · hanya baca"
            icon={<History aria-hidden="true" className="size-4" />}
            title="Riwayat aktivitas"
            value={activityValue}
          />
        )}
      </li>
      <li className="col-span-3 min-w-0">
        <ScheduleCard />
      </li>
      <li className="col-span-3 min-w-0">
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
            aria-label={`Akses & peran: ${ROLE_SUMMARY.employee} karyawan, ${ROLE_SUMMARY.owner} Owner, ${ROLE_SUMMARY.supervisor} Supervisor. Kelola undangan di Karyawan`}
            className={`block ${FRAME}`}
            href="/dev-backoffice-karyawan?tab=pending"
          >
            <Card className={CARD}>
              <EntryBody
                caption={`${ROLE_SUMMARY.owner} Owner · ${ROLE_SUMMARY.supervisor} Supervisor`}
                icon={<ShieldCheck aria-hidden="true" className="size-4" />}
                title="Akses & peran"
                trailing={
                  <ArrowUpRight aria-hidden="true" className="size-4" />
                }
                value={`${ROLE_SUMMARY.employee} karyawan`}
              />
            </Card>
          </a>
        )}
      </li>
    </ul>
  )
}

/** Unused feature: muted, but focusable and explains itself instead of failing. */
function ScheduleCard() {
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
            {`${ORGANIZATION.name} belum memakai jadwal di aplikasi. Absen tetap bisa dilakukan kapan saja.`}
          </PopoverDescription>
        </PopoverHeader>
        <p className="text-caption">
          Aktifkan bila outlet butuh shift, hari libur tetap, atau penanda
          terlambat. Setelah jadwal pertama disusun, menu Jadwal muncul di
          navigasi.
        </p>
        <a
          className="inline-flex items-center gap-1 text-label text-primary underline-offset-4 hover:underline"
          href="/dev-backoffice-jadwal"
        >
          Lihat cara kerja Jadwal
          <ArrowUpRight aria-hidden="true" className="size-4" />
        </a>
      </PopoverContent>
    </Popover>
  )
}
