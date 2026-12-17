import {
  AlertTriangle,
  CalendarDays,
  CalendarRange,
  Clock3,
  LayoutGrid,
  type LucideIcon,
  MapPin,
  Users,
} from "lucide-react"

/**
 * Legacy page ids still passed by the pre-V1 screens that are being retired.
 * They map onto the final backoffice destinations in
 * `getActiveManagementDestination`.
 */
export type ManagementPage =
  | "hari-ini"
  | "perlu-ditindak"
  | "rekap"
  | "karyawan"
  | "outlet"
  | "lainnya"
  | "workspace"
  | "access"
  | "scheduling"
  | "approvals"
  | "reports"
  | "attendance-report"
  | "audit"
  | "settings"

export type ManagementDestination =
  | "hari-ini"
  | "jadwal"
  | "perlu-ditindak"
  | "rekap"
  | "karyawan"
  | "outlet"
  | "lainnya"

export interface ManagementNavigationContext {
  tenantName: string
  roles: readonly string[]
  userName?: string
  kioskEnabled?: boolean
}

export interface ManagementNavigationItem {
  id: string
  label: string
  icon: LucideIcon
  href?: string
  ownerOnly?: boolean
  children?: readonly ManagementNavigationItem[]
}

export interface ManagementNavigationGroup {
  label: string
  items: readonly ManagementNavigationItem[]
}

/**
 * The final V1 menu (Owner decision): Presensi · Organisasi · Lainnya. There
 * is no Ringkasan; Hari ini is the landing page. Kiosk is a Lainnya entry and
 * only appears when the feature flag is on.
 */
export function getManagementNavigationGroups(
  roles: readonly string[],
  kioskEnabled = false
): ManagementNavigationGroup[] {
  const owner = roles.includes("owner")
  if (!owner && !roles.includes("supervisor")) return []

  const lainnya: ManagementNavigationItem[] = [
    { id: "lainnya", label: "Lainnya", href: "/lainnya", icon: LayoutGrid },
  ]
  if (kioskEnabled) {
    // Kiosk devices moved under Lainnya when the settings hub was retired.
    lainnya.push({
      id: "kiosk",
      label: "Kiosk dan perangkat",
      href: "/lainnya",
      icon: LayoutGrid,
      ownerOnly: true,
    })
  }

  return [
    {
      label: "Absen",
      items: [
        { id: "hari-ini", label: "Hari ini", href: "/hari-ini", icon: Clock3 },
        { id: "jadwal", label: "Jadwal", href: "/jadwal", icon: CalendarDays },
        {
          id: "perlu-ditindak",
          label: "Perlu ditindak",
          href: "/perlu-ditindak",
          icon: AlertTriangle,
        },
        {
          id: "rekap",
          label: "Rekap",
          href: "/rekap",
          icon: CalendarRange,
        },
      ],
    },
    {
      label: "Organisasi",
      items: [
        { id: "karyawan", label: "Karyawan", href: "/karyawan", icon: Users },
        { id: "outlet", label: "Outlet", href: "/outlet", icon: MapPin },
      ],
    },
    {
      label: "Lainnya",
      items: lainnya.filter((item) => !item.ownerOnly || owner),
    },
  ]
}

export function getManagementNavigation(
  roles: readonly string[],
  kioskEnabled = false
): ManagementNavigationItem[] {
  return getManagementNavigationGroups(roles, kioskEnabled).flatMap(
    (group) => group.items
  )
}

export function getSchedulingSection(hash: string) {
  const section = hash.replace(/^#/, "")
  return ["jadwal", "shift", "kalender"].includes(section) ? section : "jadwal"
}

/**
 * Maps a page id (including retired ones) to the destination that should be
 * highlighted. Every returned id exists in `getManagementNavigation`.
 */
export function getActiveManagementDestination(
  page: ManagementPage,
  hash = "",
  _roles: readonly string[] = []
): ManagementDestination {
  switch (page) {
    case "hari-ini":
    case "reports":
      return "hari-ini"
    case "perlu-ditindak":
    case "approvals":
      return "perlu-ditindak"
    case "rekap":
    case "attendance-report":
      return "rekap"
    case "karyawan":
    case "access":
      return "karyawan"
    case "outlet":
      return "outlet"
    case "workspace":
      return hash === "#organization" ? "outlet" : "karyawan"
    case "lainnya":
    case "audit":
    case "settings":
      return "lainnya"
    case "scheduling":
      return "jadwal"
    default:
      return "hari-ini"
  }
}
