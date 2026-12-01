import { ArrowLeft, ArrowRight, Plus, RefreshCw } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useLogout } from "@/components/management-sidebar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import {
  ApiError,
  type AuthSession,
  apiRequest,
  type TenantMembership,
} from "@/lib/api"
import { getAuthenticatedEntryPath } from "@/lib/auth-navigation"

type View = "list" | "create"

type Props = {
  authSession: AuthSession
  required: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}

const SWITCH_ERROR =
  "Organisasi belum dapat dipilih. Daftar terbaru sudah dimuat; coba pilih lagi."

export function OrganizationPickerDialog({
  authSession,
  required,
  open,
  onOpenChange,
}: Props) {
  const [memberships, setMemberships] = useState(authSession.memberships)
  const [activeMembershipId, setActiveMembershipId] = useState(
    authSession.active_membership?.id ?? null
  )
  const [view, setView] = useState<View>("list")
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [name, setName] = useState("")
  const [attendanceMode, setAttendanceMode] = useState<
    "personal" | "kiosk" | "hybrid"
  >("personal")
  const [photoRequired, setPhotoRequired] = useState(
    authSession.features.personal_photo_required ?? false
  )
  const [autoCheckoutHours, setAutoCheckoutHours] = useState("16")
  const [radiusMeters, setRadiusMeters] = useState("100")
  const [fieldError, setFieldError] = useState("")
  const [error, setError] = useState("")
  const [uncertain, setUncertain] = useState(false)
  const [createBusy, setCreateBusy] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const { busy: logoutBusy, error: logoutError, logout } = useLogout()
  const hasOwner = memberships.some((membership) =>
    membership.roles.includes("owner")
  )
  const saving = createBusy

  useEffect(() => {
    setMemberships(authSession.memberships)
    setActiveMembershipId(authSession.active_membership?.id ?? null)
  }, [authSession])

  useEffect(() => {
    if (open && view === "create") nameRef.current?.focus()
  }, [view, open])

  async function refreshMemberships() {
    const session = await apiRequest<AuthSession>("/auth/me")
    setMemberships(session.memberships)
    setActiveMembershipId(session.active_membership?.id ?? null)
    return session
  }

  async function chooseMembership(membership: TenantMembership) {
    if (membership.id === activeMembershipId || selectedId !== null) return
    setSelectedId(membership.id)
    setError("")
    try {
      const result = await apiRequest<{ active_membership: TenantMembership }>(
        "/auth/tenant",
        { method: "POST", body: { membership_id: membership.id } }
      )
      window.location.assign(
        getAuthenticatedEntryPath(result.active_membership)
      )
    } catch {
      try {
        await refreshMemberships()
      } catch (caught) {
        if (caught instanceof ApiError && [401, 419].includes(caught.status)) {
          window.location.assign("/login?expired=1")
          return
        }
      }
      setError(SWITCH_ERROR)
      setSelectedId(null)
    }
  }

  async function createOrganization(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) {
      setFieldError("Nama organisasi wajib diisi.")
      return
    }
    if (trimmedName.length > 255) {
      setFieldError("Nama organisasi maksimal 255 karakter.")
      return
    }
    if (uncertain || createBusy) return

    setCreateBusy(true)
    setFieldError("")
    setError("")
    try {
      const result = await apiRequest<{
        active_membership?: TenantMembership | null
      } | null>("/auth/tenants", {
        method: "POST",
        body: {
          name: trimmedName,
          attendance_policy: {
            attendance_mode: attendanceMode,
            require_personal_photo: photoRequired,
            auto_checkout_hours:
              autoCheckoutHours === "off" ? null : Number(autoCheckoutHours),
            radius_meters: Number(radiusMeters),
          },
        },
      })
      if (
        result?.active_membership?.tenant?.name === trimmedName &&
        result.active_membership.roles.includes("owner")
      ) {
        window.location.assign("/outlet")
      } else {
        setUncertain(true)
        setError(
          "Hasil pembuatan belum dapat dipastikan. Muat ulang daftar organisasi sebelum mencoba lagi."
        )
      }
    } catch (caught) {
      if (caught instanceof ApiError && [401, 419].includes(caught.status)) {
        window.location.assign("/login?expired=1")
        return
      }
      if (caught instanceof ApiError && caught.status === 422) {
        setFieldError(
          caught.errors?.name?.[0] ?? "Nama organisasi belum dapat digunakan."
        )
        return
      }
      if (caught instanceof ApiError && caught.status === 403) {
        setError(caught.message)
        return
      }
      if (caught instanceof ApiError && caught.status === 429) {
        setError("Terlalu banyak percobaan. Coba lagi dalam satu menit.")
        return
      }
      setUncertain(true)
      setError(
        "Hasil pembuatan belum dapat dipastikan. Muat ulang daftar organisasi sebelum mencoba lagi."
      )
    } finally {
      setCreateBusy(false)
    }
  }

  async function reconcileCreate() {
    setError("")
    try {
      const session = await refreshMemberships()
      const created = session.memberships.find(
        (membership) => membership.tenant.name === name.trim()
      )
      if (created && session.active_membership?.id === created.id) {
        window.location.assign("/outlet")
        return
      }
      if (created) {
        setView("list")
        setError(
          "Organisasi sudah dibuat. Pilih organisasi tersebut untuk melanjutkan."
        )
      } else {
        setUncertain(false)
        setError(
          "Organisasi belum ditemukan. Anda dapat mencoba membuatnya kembali."
        )
      }
    } catch (caught) {
      if (caught instanceof ApiError && [401, 419].includes(caught.status)) {
        window.location.assign("/login?expired=1")
        return
      }
      setError("Daftar organisasi belum dapat dimuat. Coba muat ulang lagi.")
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!required && !saving) onOpenChange(nextOpen)
      }}
    >
      <DialogContent
        className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[640px] flex-col overflow-hidden p-0 sm:max-w-[640px]"
        initialFocus={titleRef}
        showCloseButton={!required && !saving}
      >
        <DialogHeader className="border-b border-border px-5 pt-5 pb-4 sm:px-6 sm:pt-6">
          {view === "create" ? (
            <Button
              className="-ms-2 mb-1 w-fit"
              disabled={saving}
              onClick={() => {
                setView("list")
                setFieldError("")
                setError("")
              }}
              size="sm"
              variant="ghost"
            >
              <ArrowLeft aria-hidden="true" data-icon="inline-start" />
              Kembali
            </Button>
          ) : null}
          <DialogTitle
            id="organization-picker-title"
            ref={titleRef}
            tabIndex={-1}
          >
            {view === "list" ? "Pilih organisasi" : "Tambah organisasi"}
          </DialogTitle>
          <DialogDescription>
            {view === "list"
              ? "Data yang tampil mengikuti organisasi yang dipilih."
              : "Organisasi baru langsung aktif untuk akun Anda. Setelah itu, tambahkan outlet pertamanya."}
          </DialogDescription>
        </DialogHeader>

        {view === "list" ? (
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4 sm:px-6">
            {memberships.length ? (
              <ul className="grid gap-3 sm:grid-cols-2">
                {memberships.map((membership) => {
                  const active = membership.id === activeMembershipId
                  const loading = selectedId === membership.id
                  const organizationDetails = (
                    <span className="flex min-w-0 flex-1 flex-col items-start gap-2">
                      <span className="w-full break-words text-label text-foreground">
                        {membership.tenant.name}
                      </span>
                      <span className="text-caption text-muted-foreground">
                        {membership.roles.map(roleLabel).join(" · ")}
                      </span>
                    </span>
                  )
                  const cardClassName =
                    "flex min-h-24 w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-border p-4 text-left text-secondary-foreground"
                  return (
                    <li key={membership.id}>
                      {active ? (
                        <div
                          aria-current="true"
                          className={`${cardClassName} bg-secondary`}
                        >
                          {organizationDetails}
                          <Badge className="shrink-0" variant="success">
                            Sedang digunakan
                          </Badge>
                        </div>
                      ) : (
                        <Button
                          className={`${cardClassName} h-auto whitespace-normal nexus:h-auto nexus:p-4 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:ring-offset-0`}
                          disabled={selectedId !== null}
                          isLoading={loading}
                          onClick={() => void chooseMembership(membership)}
                          variant="outline"
                        >
                          {organizationDetails}
                          {loading ? null : (
                            <ArrowRight
                              aria-hidden="true"
                              className="size-4 shrink-0 text-muted-foreground"
                            />
                          )}
                        </Button>
                      )}
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="text-body text-muted-foreground">
                Belum ada organisasi yang terhubung dengan akun ini.
              </p>
            )}
            {error ? (
              <p className="text-body text-danger-strong" role="alert">
                {error}
              </p>
            ) : null}
            {hasOwner ? (
              <Button
                className="w-full"
                disabled={selectedId !== null}
                onClick={() => {
                  setName("")
                  setView("create")
                  setError("")
                }}
                variant="outline"
              >
                <Plus aria-hidden="true" data-icon="inline-start" />
                Tambah organisasi
              </Button>
            ) : null}
            {required ? (
              <LogoutAction
                busy={logoutBusy}
                error={logoutError}
                onLogout={() => void logout()}
              />
            ) : null}
          </div>
        ) : (
          <form
            className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-4 sm:px-6"
            onSubmit={(event) => void createOrganization(event)}
          >
            <FieldGroup className="gap-2">
              <Field data-invalid={fieldError || undefined}>
                <FieldLabel htmlFor="organization-name">
                  Nama organisasi
                </FieldLabel>
                <Input
                  aria-invalid={Boolean(fieldError)}
                  autoComplete="organization"
                  disabled={saving}
                  id="organization-name"
                  maxLength={255}
                  onChange={(event) => {
                    setName(event.target.value)
                    setFieldError("")
                  }}
                  ref={nameRef}
                  value={name}
                />
                {fieldError ? (
                  <FieldDescription className="text-danger-strong" role="alert">
                    {fieldError}
                  </FieldDescription>
                ) : null}
              </Field>
            </FieldGroup>
            <section
              aria-labelledby="organization-attendance-rules"
              className="flex flex-col gap-3 rounded-lg border border-border p-4"
            >
              <h3 className="text-label" id="organization-attendance-rules">
                Aturan presensi
              </h3>
              <FieldGroup className="gap-3">
                <Field>
                  <FieldLabel htmlFor="organization-attendance-mode">
                    Cara absen
                  </FieldLabel>
                  <NativeSelect
                    id="organization-attendance-mode"
                    onChange={(event) =>
                      setAttendanceMode(
                        event.target.value as "personal" | "kiosk" | "hybrid"
                      )
                    }
                    value={attendanceMode}
                  >
                    <NativeSelectOption value="personal">
                      Dari HP karyawan
                    </NativeSelectOption>
                    {(["kiosk", "hybrid"] as const).map((mode) => {
                      const available =
                        authSession.available_attendance_modes?.includes(
                          mode
                        ) ?? authSession.features.kiosk_enabled
                      return (
                        <NativeSelectOption
                          disabled={!available}
                          key={mode}
                          value={mode}
                        >
                          {mode === "kiosk" ? "Kiosk di outlet" : "Campuran"}
                          {available ? "" : " · Belum tersedia"}
                        </NativeSelectOption>
                      )
                    })}
                  </NativeSelect>
                </Field>
                <Field>
                  <FieldLabel htmlFor="organization-photo-required">
                    Foto saat absen
                  </FieldLabel>
                  <NativeSelect
                    disabled={authSession.features.personal_photo_required}
                    id="organization-photo-required"
                    onChange={(event) =>
                      setPhotoRequired(event.target.value === "required")
                    }
                    value={photoRequired ? "required" : "optional"}
                  >
                    <NativeSelectOption value="optional">
                      Tidak wajib
                    </NativeSelectOption>
                    <NativeSelectOption value="required">
                      {authSession.features.personal_photo_required
                        ? "Wajib · Diwajibkan sistem"
                        : "Wajib"}
                    </NativeSelectOption>
                  </NativeSelect>
                </Field>
                <Field>
                  <FieldLabel htmlFor="organization-radius">
                    Radius absen
                  </FieldLabel>
                  <Input
                    id="organization-radius"
                    max={500}
                    min={10}
                    onChange={(event) => setRadiusMeters(event.target.value)}
                    type="number"
                    value={radiusMeters}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="organization-auto-checkout">
                    Absen keluar otomatis
                  </FieldLabel>
                  <NativeSelect
                    id="organization-auto-checkout"
                    onChange={(event) =>
                      setAutoCheckoutHours(event.target.value)
                    }
                    value={autoCheckoutHours}
                  >
                    {[8, 10, 12, 14, 16].map((hours) => (
                      <NativeSelectOption key={hours} value={String(hours)}>
                        {hours} jam
                      </NativeSelectOption>
                    ))}
                    <NativeSelectOption value="off">Mati</NativeSelectOption>
                  </NativeSelect>
                </Field>
              </FieldGroup>
            </section>
            {error ? (
              <div className="flex flex-col gap-2" role="alert">
                <p className="text-body text-danger-strong">{error}</p>
                {uncertain ? (
                  <Button
                    className="w-fit"
                    disabled={saving}
                    onClick={() => void reconcileCreate()}
                    type="button"
                    variant="outline"
                  >
                    <RefreshCw aria-hidden="true" data-icon="inline-start" />
                    Muat ulang daftar
                  </Button>
                ) : null}
              </div>
            ) : null}
            <div className="mt-auto flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button
                className="sm:order-2"
                disabled={saving || uncertain}
                type="submit"
              >
                {saving ? <Spinner data-icon="inline-start" /> : null}
                {saving ? "Membuat organisasi…" : "Buat organisasi"}
              </Button>
              <Button
                className="sm:order-1"
                disabled={saving}
                onClick={() => {
                  setView("list")
                  setFieldError("")
                  setError("")
                  setUncertain(false)
                }}
                type="button"
                variant="outline"
              >
                Batal
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

function LogoutAction({
  busy,
  error,
  onLogout,
}: {
  busy: boolean
  error: string
  onLogout: () => void
}) {
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-4">
      <Button
        className="w-full"
        disabled={busy}
        onClick={onLogout}
        variant="ghost"
      >
        {busy ? <Spinner data-icon="inline-start" /> : null}
        Keluar dari akun
      </Button>
      {error ? (
        <p className="text-caption text-danger-strong" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

function roleLabel(role: TenantMembership["roles"][number]) {
  return { owner: "Owner", supervisor: "Supervisor", employee: "Karyawan" }[
    role
  ]
}
