import { type ReactNode, useEffect, useRef, useState } from "react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import {
  type DeletionPreview,
  failureText,
  type IssuedEmailChange,
  type LooseMember,
  type MutationResult,
  type RolePayload,
} from "./-data"
import { blockerSentence } from "./-deletion-copy"
import {
  EMAIL_PATTERN,
  emailChangeExpiry,
  maskEmail,
  ROLE_LABELS,
} from "./-fixture"
import type { Employee, KaryawanOutlet, Role } from "./-types"

/** Opacity + 0.98→1 scale, 160 ms in / 120 ms out, none under reduced motion. */
export const DIALOG_MOTION =
  "data-open:animate-in data-open:fade-in data-open:zoom-in-[0.98] data-open:duration-160 data-closed:animate-out data-closed:fade-out data-closed:zoom-out-[0.98] data-closed:duration-120 motion-reduce:animate-none motion-reduce:transition-none"

/** Runs one request and keeps its pending state and 422 message. */
function useRequest() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  async function run<T>(request: Promise<MutationResult<T>>) {
    setPending(true)
    setError("")
    const result = await request
    setPending(false)
    if (!result.ok) {
      setError(failureText(result))
      return null
    }
    return result.body
  }
  return { pending, error, run, reset: () => setError("") }
}

function Labeled({
  children,
  hint,
  htmlFor,
  label,
}: {
  children: ReactNode
  hint?: string
  htmlFor: string
  label: string
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label className="text-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && <p className="text-caption">{hint}</p>}
    </div>
  )
}

function ErrorText({ error }: { error: string }) {
  if (!error) return null
  return (
    <p className="text-caption text-danger-strong" role="alert">
      {error}
    </p>
  )
}

/** Owner password + reason, as PUT role and DELETE permanent-deletion need. */
function OwnerConfirmation({
  id,
  onSubmit,
  password,
  reason,
  setPassword,
  setReason,
}: {
  id: string
  /** Enter in the password field; omit to keep Enter inert (destructive). */
  onSubmit?: () => void
  password: string
  reason?: string
  setPassword: (value: string) => void
  setReason?: (value: string) => void
}) {
  return (
    <>
      {setReason && (
        <Labeled htmlFor={`${id}-reason`} label="Alasan">
          <Textarea
            id={`${id}-reason`}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Contoh: pindah tugas ke Outlet Selatan"
            value={reason}
          />
        </Labeled>
      )}
      {/*
        Own <form> plus a hidden username field: without them the browser's
        password manager treats the nearest text field on the page (the
        Karyawan search box) as the username and fills the Owner's email there.
      */}
      <form
        className="contents"
        onSubmit={(event) => {
          event.preventDefault()
          if (password) onSubmit?.()
        }}
      >
        <input
          aria-hidden="true"
          autoComplete="username"
          className="sr-only"
          name="username"
          readOnly
          tabIndex={-1}
          type="text"
        />
        <Labeled
          hint="Konfirmasi bahwa Anda Owner organisasi ini."
          htmlFor={`${id}-password`}
          label="Kata sandi Anda"
        >
          <Input
            autoComplete="current-password"
            id={`${id}-password`}
            name="password"
            onChange={(event) => setPassword(event.target.value)}
            onKeyDown={(event) => {
              // The form holds two text fields and no submit button, so the
              // browser never submits it implicitly; handle Enter here.
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return
              event.preventDefault()
              if (password) onSubmit?.()
            }}
            type="password"
            value={password}
          />
        </Labeled>
      </form>
    </>
  )
}

function OutletChecks({
  disabled,
  legend,
  onChange,
  outlets,
  value,
}: {
  disabled?: boolean
  legend: string
  onChange: (next: string[]) => void
  outlets: readonly KaryawanOutlet[]
  value: string[]
}) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-label">{legend}</legend>
      {outlets.map((outlet) => (
        <label className="flex min-h-8 items-center gap-2" key={outlet.id}>
          <Checkbox
            checked={value.includes(outlet.id)}
            disabled={disabled}
            onCheckedChange={(checked) =>
              onChange(
                checked
                  ? [...value, outlet.id]
                  : value.filter((id) => id !== outlet.id)
              )
            }
          />
          {outlet.name}
        </label>
      ))}
    </fieldset>
  )
}

function Submit({
  children,
  disabled,
  onClick,
  pending,
  variant,
}: {
  children: ReactNode
  disabled?: boolean
  onClick: () => void
  pending: boolean
  variant?: "destructive"
}) {
  return (
    <Button
      disabled={disabled || pending}
      onClick={onClick}
      type="button"
      variant={variant}
    >
      {pending && <Spinner data-icon="inline-start" />}
      {children}
    </Button>
  )
}

/** PUT /access/members/{m}/role */
export function RoleDialog({
  employee,
  guard,
  outlets,
  onOpenChange,
  onSubmit,
  open,
}: {
  employee: Employee
  guard: (employee: Employee, nextRole?: Role) => string | null
  outlets: readonly KaryawanOutlet[]
  onOpenChange: (open: boolean) => void
  onSubmit: (payload: RolePayload) => Promise<MutationResult>
  open: boolean
}) {
  const [role, setRole] = useState<Role>(employee.role)
  const [scope, setScope] = useState<string[]>([])
  const [reason, setReason] = useState("")
  const [password, setPassword] = useState("")
  const request = useRequest()

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on open only
  useEffect(() => {
    if (!open) return
    setRole(employee.role)
    setScope(
      employee.scopeOutletIds.length
        ? employee.scopeOutletIds
        : [employee.outletId]
    )
    setReason("")
    setPassword("")
    request.reset()
  }, [open])

  const guardText = guard(employee, role)
  const ready =
    role !== employee.role &&
    !guardText &&
    reason.trim().length >= 3 &&
    password.length > 0 &&
    (role !== "supervisor" || scope.length > 0)

  async function submit() {
    const body = await request.run(
      onSubmit({
        role,
        ...(role === "supervisor"
          ? {
              outlet_ids: scope.map(
                (id) => outlets.find((outlet) => outlet.id === id)?.apiId ?? 0
              ),
            }
          : {}),
        reason: reason.trim(),
        password,
      })
    )
    if (body) onOpenChange(false)
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className={DIALOG_MOTION} data-backoffice-motion="">
        <DialogHeader>
          <DialogTitle>Ubah peran {employee.name}</DialogTitle>
          <DialogDescription>
            Akun tetap memakai kata sandi yang sama. Undangan yang belum dipakai
            untuk akun ini dibatalkan.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Labeled htmlFor="access-role" label="Peran baru">
            <NativeSelect
              className="w-full"
              id="access-role"
              onChange={(event) => setRole(event.target.value as Role)}
              value={role}
            >
              {(["owner", "supervisor", "employee"] as const).map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {ROLE_LABELS[value]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Labeled>
          {role === "owner" && role !== employee.role && (
            <p className="text-caption">
              Owner dapat mengelola seluruh Organisasi, termasuk akses Owner
              lain.
            </p>
          )}
          {role === "supervisor" && (
            <OutletChecks
              legend="Outlet yang dapat diakses Supervisor"
              onChange={setScope}
              outlets={outlets}
              value={scope}
            />
          )}
          {guardText && <p className="text-caption">{guardText}</p>}
          <OwnerConfirmation
            id="role"
            password={password}
            reason={reason}
            setPassword={setPassword}
            setReason={setReason}
          />
          <ErrorText error={request.error} />
        </div>
        <DialogFooter>
          <Button
            onClick={() => onOpenChange(false)}
            type="button"
            variant="outline"
          >
            Batal
          </Button>
          <Submit
            disabled={!ready}
            onClick={() => void submit()}
            pending={request.pending}
          >
            Ubah peran
          </Submit>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** PUT /access/members/{m}/outlet-scope */
export function ScopeDialog({
  employee,
  outlets,
  onOpenChange,
  onSubmit,
  open,
}: {
  employee: Employee
  outlets: readonly KaryawanOutlet[]
  onOpenChange: (open: boolean) => void
  onSubmit: (payload: { outlet_ids: number[] }) => Promise<MutationResult>
  open: boolean
}) {
  const [scope, setScope] = useState<string[]>([])
  const request = useRequest()
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on open only
  useEffect(() => {
    if (!open) return
    setScope(employee.scopeOutletIds)
    request.reset()
  }, [open])

  const unchanged =
    [...scope].sort().join() === [...employee.scopeOutletIds].sort().join()

  async function submit() {
    const body = await request.run(
      onSubmit({
        outlet_ids: scope.map(
          (id) => outlets.find((outlet) => outlet.id === id)?.apiId ?? 0
        ),
      })
    )
    if (body) onOpenChange(false)
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className={DIALOG_MOTION} data-backoffice-motion="">
        <DialogHeader>
          <DialogTitle>Outlet untuk {employee.name}</DialogTitle>
          <DialogDescription>
            Supervisor hanya melihat dan mengelola Outlet yang dipilih.
          </DialogDescription>
        </DialogHeader>
        <OutletChecks
          legend="Outlet yang dapat diakses"
          onChange={setScope}
          outlets={outlets}
          value={scope}
        />
        {scope.length === 0 && (
          <p className="text-caption">Pilih setidaknya satu Outlet.</p>
        )}
        <ErrorText error={request.error} />
        <DialogFooter>
          <Button
            onClick={() => onOpenChange(false)}
            type="button"
            variant="outline"
          >
            Batal
          </Button>
          <Submit
            disabled={scope.length === 0 || unchanged}
            onClick={() => void submit()}
            pending={request.pending}
          >
            Simpan Outlet
          </Submit>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Owner password only: POST password-reset and POST password-resets/{r}/revoke. */
export function PasswordConfirmDialog({
  alert,
  confirmLabel,
  description,
  id,
  onOpenChange,
  onSubmit,
  open,
  title,
}: {
  alert?: boolean
  confirmLabel: string
  description: ReactNode
  id: string
  onOpenChange: (open: boolean) => void
  onSubmit: (password: string) => Promise<MutationResult<unknown>>
  open: boolean
  title: string
}) {
  const [password, setPassword] = useState("")
  const request = useRequest()
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on open only
  useEffect(() => {
    if (!open) return
    setPassword("")
    request.reset()
  }, [open])

  async function submit() {
    const body = await request.run(onSubmit(password))
    if (body !== null) onOpenChange(false)
  }

  const fields = (
    <>
      <OwnerConfirmation
        id={id}
        onSubmit={alert || request.pending ? undefined : () => void submit()}
        password={password}
        setPassword={setPassword}
      />
      <ErrorText error={request.error} />
    </>
  )
  const submitButton = (
    <Submit
      disabled={!password}
      onClick={() => void submit()}
      pending={request.pending}
      variant={alert ? "destructive" : undefined}
    >
      {confirmLabel}
    </Submit>
  )

  if (alert)
    return (
      <AlertDialog onOpenChange={onOpenChange} open={open}>
        <AlertDialogContent className={DIALOG_MOTION} data-backoffice-motion="">
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          {fields}
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            {submitButton}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    )
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className={DIALOG_MOTION} data-backoffice-motion="">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {fields}
        <DialogFooter>
          <Button
            onClick={() => onOpenChange(false)}
            type="button"
            variant="outline"
          >
            Batal
          </Button>
          {submitButton}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Endpoints without a body: cancel invitation, revoke access, unlink profile. */
export function ConfirmAlert({
  confirmLabel,
  description,
  onOpenChange,
  onSubmit,
  open,
  title,
}: {
  confirmLabel: string
  description: string
  onOpenChange: (open: boolean) => void
  onSubmit: () => Promise<MutationResult<unknown>>
  open: boolean
  title: string
}) {
  const request = useRequest()
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on open only
  useEffect(() => {
    if (open) request.reset()
  }, [open])
  return (
    <AlertDialog onOpenChange={onOpenChange} open={open}>
      <AlertDialogContent className={DIALOG_MOTION} data-backoffice-motion="">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <ErrorText error={request.error} />
        <AlertDialogFooter>
          <AlertDialogCancel>Batal</AlertDialogCancel>
          <AlertDialogAction
            disabled={request.pending}
            onClick={async () => {
              if (await request.run(onSubmit())) onOpenChange(false)
            }}
            variant="destructive"
          >
            {request.pending && <Spinner data-icon="inline-start" />}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** GET permanent-deletion preview → DELETE with typed email, reason, password. */
export function DeleteDialog({
  canDeactivate,
  employee,
  onDelete,
  onDeactivate,
  onOpenChange,
  onPreview,
  open,
}: {
  /** The member can be deactivated (active account, not self-managed). */
  canDeactivate: boolean
  employee: Employee
  onDelete: (payload: {
    confirmation_email: string
    employee_id: number | null
    reason: string
    password: string
  }) => Promise<MutationResult>
  onDeactivate: () => void
  onOpenChange: (open: boolean) => void
  onPreview: () => Promise<MutationResult<DeletionPreview>>
  open: boolean
}) {
  const [preview, setPreview] = useState<DeletionPreview | null>(null)
  const [typed, setTyped] = useState("")
  const [reason, setReason] = useState("")
  const [password, setPassword] = useState("")
  const load = useRequest()
  const remove = useRequest()

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on open only
  useEffect(() => {
    if (!open) return
    setPreview(null)
    setTyped("")
    setReason("")
    setPassword("")
    remove.reset()
  }, [open])

  function check() {
    void load.run(onPreview()).then((body) => {
      if (body) setPreview(body)
    })
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load on open only
  useEffect(() => {
    if (open) check()
  }, [open])

  const email = employee.email ?? ""
  const matches = typed.trim().toLowerCase() === email.toLowerCase()
  const ready =
    preview?.can_delete &&
    matches &&
    reason.trim().length >= 3 &&
    password.length > 0

  return (
    <AlertDialog onOpenChange={onOpenChange} open={open}>
      <AlertDialogContent className={DIALOG_MOTION} data-backoffice-motion="">
        <AlertDialogHeader>
          <AlertDialogTitle>Hapus permanen {employee.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Penghapusan tidak bisa dibatalkan. Kami periksa dulu data yang masih
            tersimpan.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {load.pending || (!preview && !load.error) ? (
          <p className="flex items-center gap-2 text-caption" role="status">
            <Spinner /> Memeriksa data tersimpan…
          </p>
        ) : !preview ? (
          <div className="flex flex-col gap-2">
            <ErrorText error={load.error} />
            <div>
              <Button onClick={check} size="sm" type="button" variant="outline">
                Coba lagi
              </Button>
            </div>
          </div>
        ) : !preview.can_delete ? (
          <div
            aria-label="Hasil pemeriksaan"
            className="flex flex-col gap-2"
            role="region"
          >
            <p className="text-caption">
              {blockerSentence(employee.name, preview.blockers)}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div
              aria-label="Hasil pemeriksaan"
              className="flex flex-col gap-2"
              role="region"
            >
              <p className="text-label">Yang akan dihapus</p>
              <ul className="flex list-disc flex-col gap-1 ps-5 text-caption">
                <li>Keanggotaan akun {maskEmail(email)} di Organisasi ini</li>
                <li>Peran dan Outlet yang dapat diakses</li>
                {preview.employee_id !== null && (
                  <li>Profil karyawan {employee.name}</li>
                )}
              </ul>
              {preview.global_login_preserved && (
                <p className="text-caption">
                  Akun masuk tetap ada untuk Organisasi lain.
                </p>
              )}
            </div>
            <Labeled
              htmlFor="delete-email"
              label={`Ketik ${email} untuk konfirmasi`}
            >
              <Input
                autoComplete="off"
                id="delete-email"
                onChange={(event) => setTyped(event.target.value)}
                type="email"
                value={typed}
              />
            </Labeled>
            <OwnerConfirmation
              id="delete"
              password={password}
              reason={reason}
              setPassword={setPassword}
              setReason={setReason}
            />
            <ErrorText error={remove.error} />
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>
            {preview?.can_delete ? "Batal" : "Tutup"}
          </AlertDialogCancel>
          {preview?.can_delete && (
            <Submit
              disabled={!ready}
              onClick={async () => {
                const body = await remove.run(
                  onDelete({
                    confirmation_email: typed.trim(),
                    employee_id: preview.employee_id,
                    reason: reason.trim(),
                    password,
                  })
                )
                if (body) onOpenChange(false)
              }}
              pending={remove.pending}
              variant="destructive"
            >
              Hapus permanen
            </Submit>
          )}
          {!preview?.can_delete && canDeactivate && (
            <Submit
              onClick={() => {
                onOpenChange(false)
                onDeactivate()
              }}
              pending={false}
            >
              Nonaktifkan akses
            </Submit>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function emailValidationError(
  value: string,
  employee: Employee,
  employees: Employee[],
  looseMembers: LooseMember[]
) {
  const email = value.trim().toLowerCase()
  if (!email) return ""
  if (!EMAIL_PATTERN.test(email)) return "Tulis alamat email yang valid."
  if (email === employee.email?.trim().toLowerCase())
    return "Email baru sama dengan email saat ini."
  if (
    employees.some(
      (candidate) =>
        candidate.id !== employee.id &&
        candidate.email?.trim().toLowerCase() === email
    ) ||
    looseMembers.some((member) => member.email.trim().toLowerCase() === email)
  )
    return "Email sudah digunakan akun lain."
  return ""
}

/** Active members get a link; pending invitations keep editing their address. */
export function EmailDialog({
  emailChangeUrl,
  emailSending,
  employee,
  employees,
  looseMembers,
  onCopyLink,
  onCreateLink,
  onOpenChange,
  onReissue,
  open,
}: {
  emailChangeUrl: (token: string) => string | null
  emailSending: boolean
  employee: Employee
  employees: Employee[]
  looseMembers: LooseMember[]
  onCopyLink: (url: string) => Promise<boolean>
  onCreateLink: (password: string) => Promise<MutationResult<IssuedEmailChange>>
  onOpenChange: (open: boolean) => void
  onReissue: (payload: { email: string }) => Promise<MutationResult<unknown>>
  open: boolean
}) {
  const [step, setStep] = useState<"edit" | "confirm">("edit")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [issuedLink, setIssuedLink] = useState<IssuedEmailChange | null>(null)
  const [copyStatus, setCopyStatus] = useState<
    "" | "copying" | "copied" | "failed"
  >("")
  const [submitAttempted, setSubmitAttempted] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const request = useRequest()
  const unactivated =
    employee.account === "invited" || employee.account === "expired"
  const validationError =
    emailValidationError(email, employee, employees, looseMembers) ||
    (submitAttempted && !email.trim() ? "Tulis alamat email baru." : "")
  const valid = Boolean(email.trim()) && !validationError
  const passwordError =
    submitAttempted && !password.trim() ? "Tulis password Anda." : ""

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on open only
  useEffect(() => {
    if (!open) return
    setStep("edit")
    setEmail("")
    setPassword("")
    setIssuedLink(null)
    setCopyStatus("")
    setSubmitAttempted(false)
    request.reset()
  }, [open])

  async function reissueInvitation() {
    const payload = { email: email.trim().toLowerCase() }
    if (await request.run(onReissue(payload))) onOpenChange(false)
  }

  async function createLink(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitAttempted(true)
    if (!password.trim()) {
      passwordRef.current?.focus()
      return
    }
    const body = await request.run(onCreateLink(password))
    if (body) setIssuedLink(body)
  }

  const issuedUrl = issuedLink ? emailChangeUrl(issuedLink.token) : null

  async function copyIssuedLink() {
    if (!issuedUrl) return
    setCopyStatus("copying")
    setCopyStatus((await onCopyLink(issuedUrl)) ? "copied" : "failed")
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent
        className={`${DIALOG_MOTION} max-h-[calc(100dvh-2rem)]`}
        data-backoffice-motion=""
      >
        <DialogHeader>
          <DialogTitle>
            {unactivated ? "Ubah email undangan" : "Buat tautan ubah email"}
          </DialogTitle>
          <DialogDescription>
            {unactivated
              ? step === "edit"
                ? "Ganti alamat email pada undangan yang belum diaktifkan."
                : emailSending
                  ? `Undangan lama ke ${maskEmail(employee.email ?? "")} akan diganti. Pratinjau akan membuat tautan aktivasi baru untuk ${email.trim()}.`
                  : `Undangan lama ke ${maskEmail(employee.email ?? "")} akan diganti. Tautan aktivasi baru akan dibuat untuk ${email.trim()}.`
              : "Karyawan mengganti emailnya sendiri melalui tautan sekali pakai."}
          </DialogDescription>
        </DialogHeader>
        {!unactivated ? (
          issuedLink && issuedUrl ? (
            <section
              aria-label="Tautan ubah email"
              className="flex flex-col gap-3"
              data-testid="email-change-link"
            >
              <a
                className="break-all text-body text-primary underline underline-offset-4"
                href={issuedUrl}
              >
                {issuedUrl}
              </a>
              <p className="text-caption">
                Kirim tautan ini ke {employee.name} lewat WhatsApp. Tautan hanya
                bisa digunakan sekali.
              </p>
              <p className="text-caption">
                Tautan berlaku sampai {emailChangeExpiry(issuedLink.expiresAt)}.
              </p>
              <p aria-live="polite" className="text-caption" role="status">
                {copyStatus === "copied"
                  ? "Tautan disalin."
                  : copyStatus === "failed"
                    ? "Tautan belum tersalin. Pilih dan salin tautan di atas."
                    : ""}
              </p>
              <DialogFooter>
                <Button
                  onClick={() => onOpenChange(false)}
                  type="button"
                  variant="outline"
                >
                  Tutup
                </Button>
                <Button
                  disabled={copyStatus === "copying"}
                  onClick={() => void copyIssuedLink()}
                  type="button"
                >
                  {copyStatus === "copying" ? "Menyalin…" : "Salin tautan"}
                </Button>
              </DialogFooter>
            </section>
          ) : (
            <form className="flex flex-col gap-4" onSubmit={createLink}>
              <Labeled htmlFor="email-change-password" label="Password Anda">
                <Input
                  aria-describedby={
                    passwordError
                      ? "email-change-password-error"
                      : request.error
                        ? "email-change-request-error"
                        : undefined
                  }
                  aria-invalid={
                    Boolean(passwordError || request.error) || undefined
                  }
                  autoComplete="current-password"
                  id="email-change-password"
                  name="password"
                  onChange={(event) => setPassword(event.target.value)}
                  ref={passwordRef}
                  type="password"
                  value={password}
                />
              </Labeled>
              {passwordError && (
                <p
                  className="-mt-3 text-caption text-danger-strong"
                  id="email-change-password-error"
                >
                  {passwordError}
                </p>
              )}
              {request.error && (
                <p
                  className="-mt-3 text-caption text-danger-strong"
                  id="email-change-request-error"
                  role="alert"
                >
                  {request.error}
                </p>
              )}
              <DialogFooter>
                <Button
                  onClick={() => onOpenChange(false)}
                  type="button"
                  variant="outline"
                >
                  Batal
                </Button>
                <Button disabled={request.pending} type="submit">
                  {request.pending && <Spinner data-icon="inline-start" />}
                  Buat tautan
                </Button>
              </DialogFooter>
            </form>
          )
        ) : step === "edit" ? (
          <form
            className="flex flex-col gap-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault()
              setSubmitAttempted(true)
              if (valid) {
                setStep("confirm")
                return
              }
              inputRef.current?.focus()
            }}
          >
            <dl className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-1 text-caption">
              <dt>Profil</dt>
              <dd className="break-words text-foreground">{employee.name}</dd>
              <dt>Email saat ini</dt>
              <dd className="break-all text-foreground">
                {employee.email ?? "Belum diatur"}
              </dd>
            </dl>
            <Labeled htmlFor="new-login-email" label="Email baru">
              <Input
                aria-describedby={
                  validationError ? "new-login-email-error" : undefined
                }
                aria-invalid={Boolean(validationError) || undefined}
                autoComplete="email"
                id="new-login-email"
                name="email"
                onChange={(event) => setEmail(event.target.value)}
                placeholder="nama@contoh.id"
                ref={inputRef}
                required
                type="email"
                value={email}
              />
            </Labeled>
            {validationError && (
              <p
                className="-mt-3 text-caption text-danger-strong"
                id="new-login-email-error"
              >
                {validationError}
              </p>
            )}
            <ErrorText error={request.error} />
            <DialogFooter>
              <Button
                onClick={() => onOpenChange(false)}
                type="button"
                variant="outline"
              >
                Batal
              </Button>
              <Button type="submit">Lanjutkan</Button>
            </DialogFooter>
          </form>
        ) : (
          <>
            <dl className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-1 text-caption">
              <dt>Email lama</dt>
              <dd className="break-all text-foreground">
                {employee.email ?? "Belum diatur"}
              </dd>
              <dt>Email baru</dt>
              <dd className="break-all text-foreground">{email.trim()}</dd>
            </dl>
            <ErrorText error={request.error} />
            <DialogFooter>
              <Button
                disabled={request.pending}
                onClick={() => {
                  request.reset()
                  setStep("edit")
                }}
                type="button"
                variant="outline"
              >
                Kembali
              </Button>
              <Submit
                onClick={() => void reissueInvitation()}
                pending={request.pending}
              >
                Ubah email undangan
              </Submit>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** POST /access/members/{m}/employee-link for an account without profile. */
export function LinkDialog({
  employee,
  members,
  onOpenChange,
  onSubmit,
  open,
}: {
  employee: Employee
  members: LooseMember[]
  onOpenChange: (open: boolean) => void
  onSubmit: (memberId: number) => Promise<MutationResult<unknown>>
  open: boolean
}) {
  const [memberId, setMemberId] = useState("")
  const request = useRequest()
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on open only
  useEffect(() => {
    if (!open) return
    setMemberId(String(members[0]?.id ?? ""))
    request.reset()
  }, [open])

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className={DIALOG_MOTION} data-backoffice-motion="">
        <DialogHeader>
          <DialogTitle>Hubungkan akun ke {employee.name}</DialogTitle>
          <DialogDescription>
            Pilih akun di Organisasi ini yang belum terhubung ke profil
            karyawan. Presensi akun tersebut tercatat atas profil ini.
          </DialogDescription>
        </DialogHeader>
        <Labeled htmlFor="link-member" label="Akun">
          <NativeSelect
            className="w-full"
            id="link-member"
            onChange={(event) => setMemberId(event.target.value)}
            value={memberId}
          >
            {members.map((member) => (
              <NativeSelectOption key={member.id} value={String(member.id)}>
                {member.name} · {maskEmail(member.email)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Labeled>
        <ErrorText error={request.error} />
        <DialogFooter>
          <Button
            onClick={() => onOpenChange(false)}
            type="button"
            variant="outline"
          >
            Batal
          </Button>
          <Submit
            disabled={!memberId}
            onClick={async () => {
              if (await request.run(onSubmit(Number(memberId))))
                onOpenChange(false)
            }}
            pending={request.pending}
          >
            Hubungkan akun
          </Submit>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
