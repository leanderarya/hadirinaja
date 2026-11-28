import {
  Building2,
  Calendar,
  CalendarDays,
  ClipboardCheck,
  FileChartColumn,
  FileText,
  History,
  Layers,
  LayoutDashboard,
  type LucideIcon,
  Monitor,
  Settings2,
  Shield,
  ShieldCheck,
  Users,
} from "lucide-react"

export type ManagementPage =
  | "workspace"
  | "access"
  | "scheduling"
  | "approvals"
  | "reports"
  | "attendance-report"
  | "audit"
  | "settings"
  | "outlet"
export type ManagementDestination =
  | "overview"
  | "team"
  | "schedule"
  | "requests"
  | "reporting"
  | "attendance"
  | "employees"
  | "outlet"
  | "settings"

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

const supervisorDestinations: readonly ManagementNavigationItem[] = [
  {
    id: "overview",
    label: "Ringkasan",
    href: "/reports",
    icon: LayoutDashboard,
  },
  { id: "team", label: "Tim", href: "/workspace#people-devices", icon: Users },
  { id: "schedule", label: "Jadwal", href: "/scheduling", icon: Calendar },
  {
    id: "requests",
    label: "Persetujuan",
    href: "/approvals",
    icon: ClipboardCheck,
  },
  {
    id: "reporting",
    label: "Laporan",
    icon: FileChartColumn,
    children: [
      {
        id: "attendance-report",
        label: "Kehadiran",
        href: "/reports/attendance",
        icon: FileText,
      },
      { id: "audit", label: "Audit", href: "/reports/audit", icon: History },
    ],
  },
  {
    id: "settings",
    href: "/settings",
    label: "Pengaturan",
    icon: Settings2,
    children: [
      {
        id: "organization",
        label: "Unit bisnis dan Outlet",
        href: "/settings/organization",
        icon: Building2,
        ownerOnly: true,
      },
      {
        id: "access",
        label: "Akses pengguna",
        href: "/access",
        icon: ShieldCheck,
        ownerOnly: true,
      },
      {
        id: "shift",
        label: "Template shift",
        href: "/settings/shift-templates",
        icon: Layers,
        ownerOnly: true,
      },
      {
        id: "kebijakan",
        label: "Kebijakan presensi",
        href: "/settings/attendance-policy",
        icon: Shield,
      },
      {
        id: "kalender",
        label: "Kalender Outlet",
        href: "/settings/outlet-calendar",
        icon: CalendarDays,
      },
      {
        id: "kiosk-devices",
        label: "Kiosk dan perangkat",
        href: "/workspace#kiosk-devices",
        icon: Monitor,
        ownerOnly: true,
      },
    ],
  },
]

const ownerDestinations: readonly ManagementNavigationItem[] = [
  {
    id: "overview",
    label: "Ringkasan",
    href: "/reports",
    icon: LayoutDashboard,
  },
  { id: "schedule", label: "Jadwal", href: "/scheduling", icon: Calendar },
  {
    id: "requests",
    label: "Persetujuan",
    href: "/approvals",
    icon: ClipboardCheck,
  },
  {
    id: "attendance",
    label: "Presensi",
    href: "/reports/attendance",
    icon: ClipboardCheck,
  },
  {
    id: "employees",
    label: "Karyawan",
    href: "/workspace#people-devices",
    icon: Users,
  },
  {
    id: "outlet",
    label: "Outlet",
    href: "/settings/organization",
    icon: Building2,
  },
  {
    id: "settings",
    label: "Pengaturan",
    href: "/settings",
    icon: Settings2,
    children: [
      {
        id: "access",
        label: "Akses pengguna",
        href: "/access",
        icon: ShieldCheck,
        ownerOnly: true,
      },
      {
        id: "shift",
        label: "Template shift",
        href: "/settings/shift-templates",
        icon: Layers,
      },
      {
        id: "kebijakan",
        label: "Kebijakan presensi",
        href: "/settings/attendance-policy",
        icon: Shield,
      },
      {
        id: "kalender",
        label: "Kalender Outlet",
        href: "/settings/outlet-calendar",
        icon: CalendarDays,
      },
      {
        id: "kiosk-devices",
        label: "Kiosk dan perangkat",
        href: "/workspace#kiosk-devices",
        icon: Monitor,
        ownerOnly: true,
      },
    ],
  },
]

export function getManagementNavigation(
  roles: readonly string[],
  kioskEnabled = false
) {
  const owner = roles.includes("owner")
  if (!owner && !roles.includes("supervisor")) return []
  const destinations = owner ? ownerDestinations : supervisorDestinations
  return destinations.map((item) => ({
    ...item,
    children: item.children
      ?.filter(
        (child) =>
          (!child.ownerOnly || owner) &&
          (child.id !== "kiosk-devices" || kioskEnabled)
      )
      .map((child) =>
        child.id === "shift" && owner
          ? { ...child, href: "/settings/shift-templates" }
          : child
      ),
  }))
}

export function getSchedulingSection(hash: string) {
  const section = hash.replace(/^#/, "")
  return ["jadwal", "shift", "kebijakan", "kalender"].includes(section)
    ? section
    : "jadwal"
}

export function getActiveManagementDestination(
  page: ManagementPage,
  hash = "",
  roles: readonly string[] = []
): ManagementDestination {
  if (roles.includes("owner")) {
    if (page === "settings" || page === "access") return "settings"
    if (page === "outlet") return "outlet"
    if (page === "workspace")
      return hash === "#organization"
        ? "outlet"
        : hash === "#kiosk-devices"
          ? "settings"
          : "employees"
    if (page === "scheduling")
      return getSchedulingSection(hash) === "jadwal" ? "schedule" : "settings"
    if (page === "reports") return "overview"
    if (page === "approvals") return "requests"
    return "attendance"
  }
  if (page === "settings" || page === "access") return "settings"
  if (page === "workspace")
    return ["#organization", "#kiosk-devices"].includes(hash)
      ? "settings"
      : "team"
  if (page === "scheduling")
    return getSchedulingSection(hash) === "jadwal" ? "schedule" : "settings"
  if (page === "approvals") return "requests"
  if (page === "reports") return "overview"
  return "reporting"
}
