import {
  type Ref,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { DevStatePopover } from "@/components/backoffice/dev-state-popover"
import {
  getEmailChangeLink,
  getEmailChangeLinks,
  getPreviewEmployeeEmail,
  type PreviewActivityEvent,
  type PreviewEmailChangeLink,
  subscribe as subscribePreviewStore,
  updateEmailChangeLink,
  upsertEmailChangeLink,
  upsertPreviewActivityEvent,
} from "@/components/backoffice/preview-store"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import {
  type AccessStore,
  completeEmailChangeFromLink,
  INITIAL_LOOSE_MEMBERS,
} from "../dev-backoffice-karyawan/-access-api"
import {
  ACTIVITY_OCCURRED_AT,
  EMAIL_CHANGE_LINK_EXPIRES_AT,
  fixtureToken,
  INITIAL_EMPLOYEES,
  maskEmail,
  NOW,
  OUTLETS,
  outletName,
} from "../dev-backoffice-karyawan/-fixture"

export type EmailChangeMode =
  | "form"
  | "validasi"
  | "sukses"
  | "kedaluwarsa"
  | "terpakai"

export const EMAIL_CHANGE_MODE_OPTIONS = [
  { id: "form", label: "Formulir" },
  { id: "validasi", label: "Validasi" },
  { id: "sukses", label: "Berhasil" },
  { id: "kedaluwarsa", label: "Kedaluwarsa" },
  { id: "terpakai", label: "Sudah digunakan" },
] as const

export const DEV_EMAIL_CHANGE_TOKEN = fixtureToken(
  "email-change-preview-emp-04"
)
const PREVIEW_EMPLOYEE_ID = "emp-04"

function readToken() {
  if (typeof window === "undefined") return ""
  return new URLSearchParams(window.location.hash.slice(1)).get("token") ?? ""
}

function fixtureStore(): AccessStore {
  return {
    employees: INITIAL_EMPLOYEES.map((employee) => ({
      ...employee,
      email: getPreviewEmployeeEmail(employee.id) ?? employee.email,
    })),
    looseMembers: INITIAL_LOOSE_MEMBERS,
    resets: [],
    sequence: 0,
  }
}

function defaultPreviewLink(): PreviewEmailChangeLink {
  const employee = INITIAL_EMPLOYEES.find(
    (candidate) => candidate.id === PREVIEW_EMPLOYEE_ID
  )
  if (!employee) throw new Error("Missing email-change preview employee")
  const email = getPreviewEmployeeEmail(employee.id) ?? employee.email ?? ""
  return {
    token: DEV_EMAIL_CHANGE_TOKEN,
    employeeId: employee.id,
    employeeName: employee.name,
    currentEmail: email,
    outletId: employee.outletId,
    outletName: outletName(OUTLETS, employee.outletId),
    expiresAt: EMAIL_CHANGE_LINK_EXPIRES_AT,
    status: "active",
  }
}

export function EmailChangePage({
  devPreview = false,
  mode = "form",
  onModeChange,
}: {
  devPreview?: boolean
  mode?: EmailChangeMode
  onModeChange?: (next: EmailChangeMode) => void
}) {
  const [token] = useState(() =>
    devPreview ? readToken() || DEV_EMAIL_CHANGE_TOKEN : readToken()
  )
  const [email, setEmail] = useState("")
  const [confirmation, setConfirmation] = useState("")
  const [password, setPassword] = useState("")
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const confirmationRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const links = useSyncExternalStore(
    subscribePreviewStore,
    getEmailChangeLinks,
    getEmailChangeLinks
  )

  useEffect(() => {
    if (!devPreview && window.location.hash) {
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}${window.location.search}`
      )
    }
    if (
      devPreview &&
      token === DEV_EMAIL_CHANGE_TOKEN &&
      !getEmailChangeLink(token)
    )
      upsertEmailChangeLink(defaultPreviewLink())
  }, [devPreview, token])

  const link =
    links.find((candidate) => candidate.token === token) ??
    (devPreview && token === DEV_EMAIL_CHANGE_TOKEN
      ? defaultPreviewLink()
      : undefined)
  const actualMode: EmailChangeMode =
    mode === "sukses" || mode === "kedaluwarsa" || mode === "terpakai"
      ? mode
      : !link ||
          link.status === "revoked" ||
          Date.parse(link.expiresAt) <= NOW.getTime()
        ? "kedaluwarsa"
        : link.status === "used"
          ? "terpakai"
          : mode
  const visibleErrors =
    mode === "validasi"
      ? { ...validationErrors(email, confirmation, password, link), ...errors }
      : errors

  function setMode(next: EmailChangeMode) {
    if (next === "form") setErrors({})
    onModeChange?.(next)
  }

  function validate() {
    const next = validationErrors(email, confirmation, password, link)
    setErrors(next)
    return next
  }

  function focusFirstInvalid(invalid: Record<string, string>) {
    if (invalid.email) emailRef.current?.focus()
    else if (invalid.confirmation) confirmationRef.current?.focus()
    else if (invalid.password) passwordRef.current?.focus()
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!link || pending) return
    const invalid = validate()
    if (Object.keys(invalid).length > 0) {
      setMode("validasi")
      focusFirstInvalid(invalid)
      return
    }
    setPending(true)
    const result = completeEmailChangeFromLink(fixtureStore(), link, {
      email,
      confirmation,
      password,
    })
    setPending(false)
    if (!result.ok) {
      const nextErrors = Object.fromEntries(
        Object.entries(result.body.errors).map(([field, messages]) => [
          field,
          messages[0] ?? "Periksa kembali isian Anda.",
        ])
      )
      setErrors(nextErrors)
      setMode("validasi")
      focusFirstInvalid(nextErrors)
      return
    }

    updateEmailChangeLink(token, {
      status: "used",
      updatedEmail: result.body.email,
      usedAt: ACTIVITY_OCCURRED_AT,
    })
    const activityEvent: PreviewActivityEvent = {
      id: `employee-email-changed:${token}`,
      type: "employee-email-changed",
      occurredAt: ACTIVITY_OCCURRED_AT,
      actorName: link.employeeName,
      employeeId: link.employeeId,
      employeeName: link.employeeName,
      outletId: link.outletId,
      outletName: link.outletName,
      changes: [
        {
          field: "Email masuk",
          before: link.currentEmail,
          after: result.body.email,
        },
      ],
    }
    upsertPreviewActivityEvent(activityEvent)
    setEmail("")
    setConfirmation("")
    setPassword("")
    setMode("sukses")
  }

  return (
    <main className="relative grid min-h-dvh place-items-center bg-background px-4 py-20 text-foreground">
      {devPreview ? (
        <div className="absolute top-4 right-4">
          <DevStatePopover
            id="email-change-state"
            label="Keadaan halaman"
            onChange={(value) => setMode(value as EmailChangeMode)}
            options={EMAIL_CHANGE_MODE_OPTIONS}
            value={mode}
          />
        </div>
      ) : (
        <p className="absolute top-6 left-6 text-[17px] font-bold tracking-tight">
          HadirinAja
        </p>
      )}
      <Card className="w-full max-w-[440px] gap-5 p-5 sm:p-7">
        <CardHeader className="gap-2 p-0">
          <p className="text-caption font-medium text-primary">HadirinAja</p>
          <h1 className="text-[22px] font-semibold leading-tight">
            {!link
              ? "Tautan tidak valid"
              : actualMode === "sukses"
                ? "Email diperbarui"
                : actualMode === "kedaluwarsa" || actualMode === "terpakai"
                  ? "Tautan tidak tersedia"
                  : "Ubah email"}
          </h1>
          <CardDescription>
            {link
              ? `Halo ${link.employeeName}, email saat ini ${maskEmail(link.currentEmail)}.`
              : "Gunakan tautan yang dibagikan pengelola untuk mengganti email akun."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 p-0">
          {!link ? (
            <p className="text-body" role="status">
              Tautan ubah email tidak valid. Minta pengelola membagikan tautan
              yang baru.
            </p>
          ) : actualMode === "sukses" ? (
            <p className="text-body" role="status">
              Email diperbarui. Silakan masuk lagi dengan email baru.
            </p>
          ) : actualMode === "kedaluwarsa" ? (
            <p className="text-body" role="status">
              Tautan ini kedaluwarsa atau sudah dicabut. Minta pengelola membuat
              tautan baru.
            </p>
          ) : actualMode === "terpakai" ? (
            <p className="text-body" role="status">
              Tautan ini sudah digunakan. Masuk dengan email yang baru.
            </p>
          ) : (
            <form className="flex flex-col gap-4" noValidate onSubmit={submit}>
              <EmailField
                autoComplete="email"
                error={visibleErrors.email}
                id="email-change-new"
                label="Email baru"
                onChange={setEmail}
                ref={emailRef}
                type="email"
                value={email}
              />
              <EmailField
                autoComplete="email"
                error={visibleErrors.confirmation}
                id="email-change-confirmation"
                label="Konfirmasi email baru"
                onChange={setConfirmation}
                ref={confirmationRef}
                type="email"
                value={confirmation}
              />
              <EmailField
                autoComplete="current-password"
                error={visibleErrors.password}
                id="email-change-current-password"
                label="Password Anda"
                onChange={setPassword}
                ref={passwordRef}
                type="password"
                value={password}
              />
              {visibleErrors.token && (
                <p className="text-caption text-danger-strong" role="alert">
                  {visibleErrors.token}
                </p>
              )}
              <Button
                className="mt-1 min-h-11 w-full"
                disabled={pending}
                type="submit"
              >
                {pending && <Spinner data-icon="inline-start" />}
                {pending ? "Menyimpan…" : "Perbarui email"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  )
}

function validationErrors(
  email: string,
  confirmation: string,
  password: string,
  link: PreviewEmailChangeLink | undefined
) {
  const errors: Record<string, string> = {}
  const normalizedEmail = email.trim().toLowerCase()
  const normalizedConfirmation = confirmation.trim().toLowerCase()
  if (!normalizedEmail) errors.email = "Tulis email baru."
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))
    errors.email = "Tulis alamat email yang valid."
  else if (normalizedEmail === link?.currentEmail.toLowerCase())
    errors.email = "Email baru sama dengan email saat ini."
  if (!normalizedConfirmation) errors.confirmation = "Konfirmasi email baru."
  else if (normalizedConfirmation !== normalizedEmail)
    errors.confirmation = "Konfirmasi email belum sama."
  if (!password.trim()) errors.password = "Tulis password saat ini."
  return errors
}

function EmailField({
  autoComplete,
  error,
  id,
  label,
  onChange,
  ref,
  type,
  value,
}: {
  autoComplete: string
  error?: string
  id: string
  label: string
  onChange: (value: string) => void
  ref?: Ref<HTMLInputElement>
  type: "email" | "password"
  value: string
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-label" htmlFor={id}>
        {label}
      </label>
      <Input
        aria-describedby={error ? `${id}-error` : undefined}
        aria-invalid={Boolean(error) || undefined}
        autoComplete={autoComplete}
        id={id}
        name={id}
        onChange={(event) => onChange(event.target.value)}
        ref={ref}
        required
        type={type}
        value={value}
      />
      <p
        aria-live="polite"
        className="min-h-4 text-caption text-danger-strong"
        id={`${id}-error`}
      >
        {error ?? ""}
      </p>
    </div>
  )
}
