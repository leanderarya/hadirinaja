import { Building01Icon, Logout03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { ChevronRight } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { AppInstallOption } from "@/components/app-install-option"
import {
  revalidateEmployeeSession,
  useEmployeeSession,
} from "@/components/employee/employee-session-store"
import { EmployeeChromePublisher } from "@/components/employee/employee-shell-bridge"
import { useEmployeeLogout } from "@/components/employee-shell"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { type AuthSession, apiRequest } from "@/lib/api"
import { getAuthRecoveryPath } from "@/lib/auth-navigation"
import { getCachedSnapshot, revalidate } from "@/lib/backoffice/swr-cache"

const PROFILE_OUTLETS_KEY = "employee:profile:outlets"

type AssignedOutlet = { id: number; name: string }

type PersonalAttendanceRead = {
  outlets?: AssignedOutlet[]
}

type OutletReadState =
  | { status: "loading" }
  | { status: "available"; outlets: AssignedOutlet[] }
  | { status: "unavailable" }

const roleLabels: Record<"owner" | "supervisor" | "employee", string> = {
  employee: "Karyawan",
  supervisor: "Supervisor",
  owner: "Owner",
}

function initials(name: string | null | undefined): string {
  const parts = name?.trim().split(/\s+/).filter(Boolean) ?? []
  if (!parts.length) return "?"

  return parts
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toLocaleUpperCase("id-ID")
}

function roleNames(session: AuthSession): string {
  const roles = session.active_membership?.roles ?? []
  const labels = roles.map((role) => roleLabels[role])
  return labels.length
    ? [...new Set(labels)].join(", ")
    : "Peran belum tersedia"
}

function displayText(value: string | null | undefined, fallback: string) {
  const normalized = value?.trim()
  return normalized || fallback
}

function ProfileRows({
  rows,
}: {
  rows: Array<{ label: string; value: string }>
}) {
  return (
    <dl className="divide-y divide-border rounded-xl border border-border bg-surface px-4">
      {rows.map((row) => (
        <div
          className="grid min-w-0 grid-cols-[minmax(5rem,0.8fr)_minmax(0,1.2fr)] gap-3 py-3.5"
          key={row.label}
        >
          <dt className="text-caption text-muted-foreground">{row.label}</dt>
          <dd className="min-w-0 break-words text-right text-body">
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function AuthorizedOutlets({ outlets }: { outlets: AssignedOutlet[] }) {
  return (
    <ul
      aria-label="Outlet dengan penugasan aktif"
      className="divide-y divide-border"
    >
      {outlets.map((outlet) => (
        <li className="break-words py-3 text-body" key={outlet.id}>
          {outlet.name}
        </li>
      ))}
    </ul>
  )
}

export function EmployeeProfilePage() {
  const sessionSnapshot = useEmployeeSession()
  const session =
    sessionSnapshot.state.status === "ready"
      ? sessionSnapshot.state.session
      : null
  const [pageError, setPageError] = useState("")
  const [outletRead, setOutletRead] = useState<OutletReadState>({
    status: "loading",
  })
  const [outletsOpen, setOutletsOpen] = useState(false)
  const [wideViewport, setWideViewport] = useState(false)
  const outletTrigger = useRef<HTMLButtonElement | null>(null)
  const { busy: logoutBusy, error: logoutError, logout } = useEmployeeLogout()

  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)")
    const update = () => setWideViewport(media.matches)
    update()
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [])

  useEffect(() => {
    let cancelled = false

    async function loadProfile() {
      try {
        const fresh = await revalidateEmployeeSession()
        if (fresh.state.status !== "ready" || cancelled) return
        const auth = fresh.state.session
        if (!auth.active_membership) {
          // The shared session store redirects for a missing membership;
          // this guard only covers a late resolving session.
          window.location.assign("/select-tenant")
          return
        }

        if (!auth.active_membership.roles.includes("employee")) {
          setOutletRead({ status: "unavailable" })
          return
        }

        // A revisited tab renders its last known outlets at once. A cached
        // null means the read model reported no Outlet list.
        const cachedOutlets = getCachedSnapshot<AssignedOutlet[] | null>(
          PROFILE_OUTLETS_KEY
        )
        if (cachedOutlets.data !== undefined && !cancelled) {
          setOutletRead(
            cachedOutlets.data === null
              ? { status: "unavailable" }
              : { status: "available", outlets: cachedOutlets.data }
          )
        }
        try {
          const outlets = await revalidate(
            PROFILE_OUTLETS_KEY,
            async () => {
              const attendance =
                await apiRequest<PersonalAttendanceRead>("/attendance/me")
              if (!Array.isArray(attendance.outlets)) return null
              const uniqueOutlets = new Map<number, AssignedOutlet>()
              for (const outlet of attendance.outlets) {
                if (
                  Number.isInteger(outlet?.id) &&
                  typeof outlet.name === "string" &&
                  outlet.name.trim()
                ) {
                  uniqueOutlets.set(outlet.id, {
                    id: outlet.id,
                    name: outlet.name.trim(),
                  })
                }
              }
              return [...uniqueOutlets.values()]
            },
            { force: cachedOutlets.data === undefined }
          )
          if (cancelled) return
          setOutletRead(
            outlets === null
              ? { status: "unavailable" }
              : { status: "available", outlets }
          )
        } catch (caught) {
          const recovery = getAuthRecoveryPath(caught)
          if (recovery) {
            window.location.assign(recovery)
            return
          }
          if (!cancelled && cachedOutlets.data === undefined)
            setOutletRead({ status: "unavailable" })
        }
      } catch (caught) {
        const recovery = getAuthRecoveryPath(caught)
        if (recovery) {
          window.location.assign(recovery)
          return
        }
        if (!cancelled) {
          setPageError(
            "Profil belum dapat dimuat. Periksa koneksi lalu coba lagi."
          )
          setOutletRead({ status: "unavailable" })
        }
      }
    }

    void loadProfile()
    return () => {
      cancelled = true
    }
  }, [])

  if (!session) {
    return (
      <main
        aria-live="polite"
        className="flex min-h-svh items-center justify-center px-4 text-body text-muted-foreground"
        role={pageError ? "alert" : "status"}
      >
        {pageError || "Memuat profil…"}
      </main>
    )
  }

  const membership = session.active_membership
  if (!membership) {
    return (
      <main
        aria-live="polite"
        className="flex min-h-svh items-center justify-center px-4 text-body text-muted-foreground"
        role="status"
      >
        Membuka pemilihan organisasi…
      </main>
    )
  }

  const name = displayText(session.user.name, "Nama belum tersedia")
  const email = displayText(session.user.email, "Email belum tersedia")
  const roles = roleNames(session)
  const outlets = outletRead.status === "available" ? outletRead.outlets : []
  const title = "Outlet dengan penugasan aktif"

  function closeOutlets() {
    setOutletsOpen(false)
    window.requestAnimationFrame(() => outletTrigger.current?.focus())
  }

  return (
    <>
      <EmployeeChromePublisher
        outletContext={
          outletRead.status === "available" && outlets.length === 1
            ? { outlets, selectedOutletId: outlets[0].id }
            : undefined
        }
      />
      <div className="mx-auto flex min-w-0 max-w-2xl flex-col gap-6 py-1 sm:py-3">
        {pageError ? (
          <Alert role="alert" variant="destructive">
            <AlertTitle>Profil belum dapat dimuat</AlertTitle>
            <AlertDescription>{pageError}</AlertDescription>
          </Alert>
        ) : null}

        <section
          aria-label="Identitas karyawan"
          className="flex min-w-0 flex-col items-center px-2 pb-1 pt-2 text-center"
        >
          <Avatar
            aria-label={`Avatar ${name}`}
            className="size-16 border border-border bg-muted"
            role="img"
          >
            <AvatarFallback className="text-title">
              {initials(session.user.name)}
            </AvatarFallback>
          </Avatar>
          <h1 className="mt-3 max-w-full break-words text-title">{name}</h1>
          <p className="mt-1 max-w-full break-all text-body text-muted-foreground">
            {email}
          </p>
        </section>

        <section
          aria-labelledby="profile-employment-heading"
          className="flex flex-col gap-2"
        >
          <h2 className="text-subtitle" id="profile-employment-heading">
            Kepegawaian
          </h2>
          <ProfileRows
            rows={[
              { label: "Peran", value: roles },
              {
                label: "Organisasi",
                value: displayText(
                  membership.tenant.name,
                  "Organisasi belum tersedia"
                ),
              },
            ]}
          />
        </section>

        <section
          aria-labelledby="profile-outlets-heading"
          className="flex flex-col gap-2"
        >
          <h2 className="text-subtitle" id="profile-outlets-heading">
            Outlet
          </h2>
          {outletRead.status === "loading" ? (
            <p className="py-2 text-body text-muted-foreground" role="status">
              Memuat Outlet…
            </p>
          ) : outletRead.status === "unavailable" ? (
            <p className="py-2 text-body text-muted-foreground" role="status">
              Detail Outlet belum tersedia untuk akun ini.
            </p>
          ) : outlets.length === 0 ? (
            <p className="py-2 text-body text-muted-foreground" role="status">
              Belum ada Outlet dengan penugasan aktif.
            </p>
          ) : outlets.length === 1 ? (
            <ProfileRows rows={[{ label: "Outlet", value: outlets[0].name }]} />
          ) : (
            <Button
              aria-expanded={outletsOpen}
              aria-haspopup="dialog"
              aria-label={`Lihat ${outlets.length} Outlet dengan penugasan aktif`}
              className="min-h-12 w-full justify-between rounded-xl border border-border bg-surface px-4 text-left"
              onClick={() => setOutletsOpen(true)}
              ref={outletTrigger}
              title={title}
              variant="ghost"
            >
              <span className="flex min-w-0 items-center gap-2">
                <HugeiconsIcon aria-hidden="true" icon={Building01Icon} />
                <span>{outlets.length} Outlet</span>
              </span>
              <span className="flex items-center gap-1 text-caption text-muted-foreground">
                <span>Lihat daftar</span>
                <ChevronRight aria-hidden="true" />
              </span>
            </Button>
          )}
        </section>

        <section
          aria-labelledby="profile-account-heading"
          className="flex flex-col gap-2"
        >
          <h2 className="text-subtitle" id="profile-account-heading">
            Akun
          </h2>
          {logoutError ? (
            <Alert className="mb-1" role="alert" variant="destructive">
              <AlertTitle>Belum berhasil keluar dari akun</AlertTitle>
              <AlertDescription>{logoutError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            <Button
              className="min-h-12 w-full justify-between rounded-none px-4"
              nativeButton={false}
              render={<a href="/attendance#history" />}
              variant="ghost"
            >
              <span>Riwayat kehadiran</span>
              <ChevronRight
                aria-hidden="true"
                className="text-muted-foreground"
              />
            </Button>
            <Button
              className="min-h-12 w-full justify-between rounded-none px-4"
              nativeButton={false}
              render={<a href="/select-tenant" />}
              variant="ghost"
            >
              <span>Ganti organisasi</span>
              <ChevronRight
                aria-hidden="true"
                className="text-muted-foreground"
              />
            </Button>
            <AppInstallOption variant="profile" />
            <Button
              className="min-h-12 w-full justify-start rounded-none px-4"
              disabled={logoutBusy}
              onClick={() => void logout()}
              variant="ghost"
            >
              <HugeiconsIcon
                aria-hidden="true"
                data-icon="inline-start"
                icon={Logout03Icon}
              />
              {logoutBusy ? "Keluar dari akun…" : "Keluar dari akun"}
            </Button>
          </div>
        </section>
      </div>

      {outlets.length > 1 && outletsOpen ? (
        wideViewport ? (
          <Sheet
            modal={false}
            open
            onOpenChange={(open) => !open && closeOutlets()}
          >
            <SheetContent
              aria-describedby="profile-outlets-description"
              className="w-full overflow-y-auto pb-[env(safe-area-inset-bottom)] sm:max-w-md"
              side="right"
            >
              <SheetHeader className="gap-1 border-b border-border px-5 pb-3 pt-5 pr-14">
                <SheetTitle>Outlet yang diizinkan</SheetTitle>
                <SheetDescription id="profile-outlets-description">
                  Outlet tempat Anda bertugas di organisasi ini.
                </SheetDescription>
              </SheetHeader>
              <div className="min-h-0 overflow-y-auto px-5 pb-6">
                <AuthorizedOutlets outlets={outlets} />
              </div>
            </SheetContent>
          </Sheet>
        ) : (
          <Drawer open onOpenChange={(open) => !open && closeOutlets()}>
            <DrawerContent
              aria-describedby="profile-outlets-description"
              className="max-h-[85dvh] overflow-hidden rounded-t-lg pb-0 before:rounded-lg"
            >
              <DrawerHeader className="border-b border-border px-5 pb-3 pt-2 text-left">
                <DrawerTitle>Outlet yang diizinkan</DrawerTitle>
                <DrawerDescription id="profile-outlets-description">
                  Outlet tempat Anda bertugas di organisasi ini.
                </DrawerDescription>
              </DrawerHeader>
              <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                <AuthorizedOutlets outlets={outlets} />
              </div>
            </DrawerContent>
          </Drawer>
        )
      ) : null}
    </>
  )
}
