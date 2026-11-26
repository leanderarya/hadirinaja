import { Copy, Send, UserPlus } from "lucide-react"
import { type ReactNode, useState } from "react"
import { DetailSection } from "@/components/backoffice/detail-section"
import type { PreviewEmailChangeLink } from "@/components/backoffice/preview-store"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import {
  type ApiResult,
  CURRENT_EMPLOYEE_ID,
  type DeletionPreview,
  type EmailChangeViewerRole,
  type IssuedEmailChangeLink,
  type IssuedReset,
  type LooseMember,
  type ResetRecord,
  type RolePayload,
} from "./-access-api"
import {
  ConfirmAlert,
  DeleteDialog,
  EmailDialog,
  LinkDialog,
  PasswordConfirmDialog,
  RoleDialog,
  ScopeDialog,
} from "./-access-dialogs"
import {
  clockWib,
  EMAIL_PATTERN,
  effectiveStatus,
  emailChangeExpiry,
  formatDate,
  maskEmail,
  maskedLink,
  NOW,
  outletName,
  ROLE_LABELS,
  relativeFuture,
  relativeTime,
  SUPERVISOR_OUTLET_IDS,
} from "./-fixture"
import type { Employee } from "./-types"

/** Fixture-backed calls for the selected employee (see -access-api.ts). */
export type AccessClient = {
  changeRole: (payload: RolePayload) => Promise<ApiResult<{ updated: true }>>
  replaceScope: (payload: {
    outlet_ids: number[]
  }) => Promise<ApiResult<{ updated: true }>>
  reissue: (payload: { email: string }) => Promise<ApiResult<unknown>>
  issueEmailChangeLink: (
    password: string,
    viewerRole: EmailChangeViewerRole
  ) => Promise<ApiResult<IssuedEmailChangeLink>>
  revokeEmailChangeLink: (
    link: PreviewEmailChangeLink,
    viewerRole: EmailChangeViewerRole
  ) => Promise<ApiResult<{ revoked: true }>>
  copyEmailChangeLink: (url: string) => Promise<boolean>
  cancelInvitation: () => Promise<ApiResult<unknown>>
  revokeMember: () => Promise<ApiResult<unknown>>
  issueReset: (password: string) => Promise<ApiResult<IssuedReset>>
  revokeReset: (
    resetId: number,
    password: string
  ) => Promise<ApiResult<unknown>>
  previewDeletion: () => Promise<ApiResult<DeletionPreview>>
  deletePermanently: (payload: {
    confirmation_email: string
    employee_id: number | null
    reason: string
    password: string
  }) => Promise<ApiResult<unknown>>
  link: (memberId: number) => Promise<ApiResult<unknown>>
  unlink: () => Promise<ApiResult<unknown>>
}

export type AccountActions = {
  onResend: () => void
  onInvite: (email: string) => void
  onCopyLink: () => void
  onDeactivate: () => void
  onReactivate: () => void
}

type DialogKind =
  | ""
  | "role"
  | "scope"
  | "reset"
  | "revoke-reset"
  | "email"
  | "cancel"
  | "revoke"
  | "unlink"
  | "delete"
  | "link"

const STATUS_TEXT = {
  active: "Aktif",
  deactivated: "Nonaktif",
  invited: "Menunggu aktivasi",
  expired: "Undangan kedaluwarsa",
  none: "Belum punya akun",
} as const

/**
 * "Akun & akses": current state as text rows, one quiet action per row and
 * destructive actions in "Lainnya". Mount with `key={employee.id}` so a
 * one-time reset link never carries over to another employee.
 */
export function AccessSection({
  actions,
  client,
  employee,
  employees,
  looseMembers,
  pending,
  readOnly,
  reset,
  emailChangeLink,
}: {
  actions: AccountActions
  client: AccessClient
  employee: Employee
  employees: Employee[]
  looseMembers: LooseMember[]
  pending: "" | "resend" | "invite" | "save"
  readOnly: boolean
  /** Unrevoked reset of this account (server row, no token). */
  reset: ResetRecord | undefined
  emailChangeLink: PreviewEmailChangeLink | undefined
}) {
  const status = effectiveStatus(employee)
  const member = status === "active" || status === "deactivated"
  const invitation = status === "invited" || status === "expired"
  const self = employee.id === CURRENT_EMPLOYEE_ID
  const canManage = !readOnly && !self
  const viewerRole: EmailChangeViewerRole = readOnly ? "supervisor" : "owner"
  const canIssueEmailChangeLink =
    !self &&
    status === "active" &&
    (!readOnly ||
      (employee.role === "employee" &&
        SUPERVISOR_OUTLET_IDS.includes(employee.outletId)))
  const canEditInvitation =
    canManage && invitation && employee.role === "employee"
  const canChangeEmail = canIssueEmailChangeLink || canEditInvitation
  const [dialog, setDialog] = useState<DialogKind>("")
  const [revealed, setRevealed] = useState<IssuedReset | null>(null)
  const [revokedNotice, setRevokedNotice] = useState(false)
  const [inviteEmail, setInviteEmail] = useState("")
  const [revokingEmailLink, setRevokingEmailLink] = useState(false)
  const close = (open: boolean) => !open && setDialog("")
  async function revokeEmailLink() {
    if (!emailChangeLink) return
    setRevokingEmailLink(true)
    try {
      await client.revokeEmailChangeLink(emailChangeLink, viewerRole)
    } finally {
      setRevokingEmailLink(false)
    }
  }

  const quiet = (
    label: string,
    kind: DialogKind | (() => void),
    ariaLabel?: string
  ) => (
    <Button
      aria-label={ariaLabel}
      className={ROW_ACTION}
      onClick={typeof kind === "function" ? kind : () => setDialog(kind)}
      size="xs"
      type="button"
      variant="ghost"
    >
      {label}
    </Button>
  )

  const statusText = employee.accessRevoked
    ? "Akses dicabut"
    : STATUS_TEXT[status]

  let statusAction: ReactNode = null
  if (canManage && status === "active")
    statusAction = quiet("Reset kata sandi", "reset")
  else if (canManage && status === "deactivated")
    statusAction = quiet(
      "Aktifkan",
      actions.onReactivate,
      "Aktifkan kembali akses"
    )
  else if (canManage && status === "none" && looseMembers.length)
    statusAction = quiet("Hubungkan akun", "link")

  const menuItems: {
    label: string
    kind: DialogKind | (() => void)
    danger?: boolean
  }[] = !canManage
    ? []
    : status === "active"
      ? [
          { label: "Nonaktifkan akses", kind: actions.onDeactivate },
          ...(employee.role === "employee"
            ? [{ label: "Lepas akun dari profil", kind: "unlink" as const }]
            : []),
          { label: "Cabut akses", kind: "revoke", danger: true },
          { label: "Hapus permanen", kind: "delete", danger: true },
        ]
      : status === "deactivated"
        ? [
            { label: "Cabut akses", kind: "revoke", danger: true },
            { label: "Hapus permanen", kind: "delete", danger: true },
          ]
        : invitation
          ? [{ label: "Batalkan undangan", kind: "cancel", danger: true }]
          : []

  const menu = menuItems.length ? (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button className={ROW_ACTION} size="xs" variant="ghost" />}
      >
        Lainnya
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {menuItems.map((item, index) => (
          <span className="contents" key={item.label}>
            {item.danger && !menuItems[index - 1]?.danger && index > 0 && (
              <DropdownMenuSeparator />
            )}
            <DropdownMenuItem
              onClick={() =>
                typeof item.kind === "function"
                  ? item.kind()
                  : setDialog(item.kind)
              }
              variant={item.danger ? "destructive" : "default"}
            >
              {item.label}
            </DropdownMenuItem>
          </span>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  ) : undefined

  return (
    <DetailSection action={menu} id="akun" title="Akun & akses">
      <dl className="flex flex-col gap-1">
        <Row
          action={
            canManage && status === "active"
              ? quiet("Ubah", "role", "Ubah peran")
              : null
          }
          label="Peran"
          value={ROLE_LABELS[employee.role]}
        />
        {employee.role === "supervisor" && (
          <Row
            action={
              canManage && member
                ? quiet("Ubah", "scope", "Ubah Outlet Supervisor")
                : null
            }
            label="Outlet"
            value={employee.scopeOutletIds.map(outletName).join(", ") || "—"}
          />
        )}
        <Row action={statusAction} label="Status akun" value={statusText} />
        <Row
          action={
            canChangeEmail
              ? quiet(
                  canIssueEmailChangeLink
                    ? "Buat tautan ubah email"
                    : "Ubah email",
                  "email"
                )
              : null
          }
          label="Email masuk"
          nowrap
          value={member || invitation ? (employee.email ?? "—") : "Belum ada"}
        />
        <Row
          label="Terakhir masuk"
          value={
            member
              ? employee.lastAttendanceAt
                ? relativeTime(employee.lastAttendanceAt)
                : "Belum pernah"
              : "—"
          }
        />
      </dl>

      <p className="text-caption" data-testid="account-status-line">
        {statusLine(employee)}
      </p>

      {emailChangeLink && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-caption" data-testid="email-change-link-status">
            {emailChangeLink.status === "active" &&
            Date.parse(emailChangeLink.expiresAt) > NOW.getTime()
              ? `Tautan ubah email aktif sampai ${emailChangeExpiry(emailChangeLink.expiresAt)}.`
              : emailChangeLink.status === "used"
                ? "Tautan ubah email sudah digunakan."
                : emailChangeLink.status === "revoked"
                  ? "Tautan ubah email sudah dicabut."
                  : "Tautan ubah email kedaluwarsa."}
          </p>
          {emailChangeLink.status === "active" &&
            Date.parse(emailChangeLink.expiresAt) > NOW.getTime() &&
            canIssueEmailChangeLink && (
              <Button
                className={ROW_ACTION}
                disabled={revokingEmailLink}
                onClick={() => void revokeEmailLink()}
                size="xs"
                type="button"
                variant="ghost"
              >
                {revokingEmailLink ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    Mencabut…
                  </>
                ) : (
                  "Cabut"
                )}
              </Button>
            )}
        </div>
      )}

      {readOnly && !canIssueEmailChangeLink ? (
        <p className="text-caption">
          Akses ke pengelolaan akun tidak tersedia untuk akun Anda.
        </p>
      ) : self ? (
        <p className="text-caption">
          Peran dan akses akun Anda sendiri hanya bisa diubah oleh Owner aktif
          lain.
        </p>
      ) : invitation ? (
        <div className="flex flex-col items-start gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={pending === "resend"}
              onClick={actions.onResend}
              type="button"
            >
              {pending === "resend" ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Send aria-hidden="true" data-icon="inline-start" />
              )}
              {pending === "resend"
                ? "Mengirim ulang…"
                : "Kirim ulang undangan"}
            </Button>
            {employee.activationToken && (
              <Button
                onClick={actions.onCopyLink}
                type="button"
                variant="outline"
              >
                <Copy aria-hidden="true" data-icon="inline-start" />
                Salin tautan aktivasi
              </Button>
            )}
          </div>
          {employee.activationToken ? (
            <span className="text-mono text-muted-foreground">
              {maskedLink(employee.activationToken)} · sekali pakai
            </span>
          ) : (
            <span className="text-caption" data-testid="link-hint">
              Tautan bisa disalin setelah kirim ulang.
            </span>
          )}
        </div>
      ) : status === "none" ? (
        <div className="flex flex-wrap items-center gap-2">
          {!employee.email && (
            <Input
              aria-label="Email untuk undangan"
              className="h-8 max-w-56 text-[12px]"
              onChange={(event) => setInviteEmail(event.target.value)}
              placeholder="nama@contoh.id"
              type="email"
              value={inviteEmail}
            />
          )}
          <Button
            disabled={
              pending === "invite" ||
              (!employee.email && !EMAIL_PATTERN.test(inviteEmail.trim()))
            }
            onClick={() =>
              actions.onInvite(employee.email ?? inviteEmail.trim())
            }
            type="button"
          >
            {pending === "invite" ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <UserPlus aria-hidden="true" data-icon="inline-start" />
            )}
            Undang
          </Button>
        </div>
      ) : null}

      {revealed ? (
        <section
          aria-label="Tautan reset kata sandi"
          className="flex flex-col gap-2 rounded-md border border-border p-3"
        >
          <p className="text-label">Tautan hanya tampil sekali</p>
          <p className="text-caption">
            Salin dan kirim ke {maskEmail(revealed.email)} sekarang. Setelah
            Anda pindah halaman, tautan tidak bisa ditampilkan lagi.
          </p>
          <code
            className="text-mono break-all text-foreground"
            data-testid="reset-link"
          >
            {resetUrl(revealed.reset_token)}
          </code>
          <p className="text-caption">
            Berlaku sampai {clockWib(revealed.expires_at)} · sekali pakai ·
            peran tidak berubah
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => void copy(resetUrl(revealed.reset_token))}
              size="sm"
              type="button"
              variant="outline"
            >
              <Copy aria-hidden="true" data-icon="inline-start" />
              Salin tautan
            </Button>
            <Button
              onClick={() => setDialog("revoke-reset")}
              size="sm"
              type="button"
              variant="ghost"
            >
              Cabut tautan
            </Button>
          </div>
        </section>
      ) : reset && canManage ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-caption">
            Tautan reset aktif sampai {clockWib(reset.expires_at)}. Tautan tidak
            bisa ditampilkan lagi.
          </p>
          {quiet("Cabut tautan", "revoke-reset")}
        </div>
      ) : revokedNotice ? (
        <p className="text-caption" role="status">
          Tautan reset dicabut dan tidak bisa dipakai lagi.
        </p>
      ) : null}

      {canManage && (
        <>
          <RoleDialog
            employee={employee}
            employees={employees}
            onOpenChange={close}
            onSubmit={client.changeRole}
            open={dialog === "role"}
          />
          {employee.role === "supervisor" && (
            <ScopeDialog
              employee={employee}
              onOpenChange={close}
              onSubmit={client.replaceScope}
              open={dialog === "scope"}
            />
          )}
          <PasswordConfirmDialog
            confirmLabel="Buat tautan reset"
            description={`Buat tautan sekali pakai untuk ${maskEmail(employee.email ?? "")}. Pemilik akun mengisi kata sandi baru sendiri. Sesi lama dicabut setelah kata sandi diganti.`}
            id="reset"
            onOpenChange={close}
            onSubmit={async (password) => {
              const result = await client.issueReset(password)
              if (result.ok) {
                setRevealed(result.body)
                setRevokedNotice(false)
              }
              return result
            }}
            open={dialog === "reset"}
            title="Reset kata sandi"
          />
          <PasswordConfirmDialog
            alert
            confirmLabel="Cabut tautan"
            description="Tautan reset tidak bisa dipakai lagi. Kata sandi lama tetap berlaku."
            id="revoke-reset"
            onOpenChange={close}
            onSubmit={async (password) => {
              const resetId = revealed?.reset_id ?? reset?.reset_id ?? 0
              const result = await client.revokeReset(resetId, password)
              if (result.ok) {
                setRevealed(null)
                setRevokedNotice(true)
              }
              return result
            }}
            open={dialog === "revoke-reset"}
            title="Cabut tautan reset?"
          />
          <ConfirmAlert
            confirmLabel="Batalkan undangan"
            description="Tautan aktivasi tidak bisa dipakai lagi. Profil karyawan tetap tersimpan dan bisa diundang lagi."
            onOpenChange={close}
            onSubmit={client.cancelInvitation}
            open={dialog === "cancel"}
            title={`Batalkan undangan ke ${maskEmail(employee.email ?? "")}?`}
          />
          <ConfirmAlert
            confirmLabel="Cabut akses"
            description="Peran, Outlet, dan hubungan ke profil dihapus. Riwayat presensi tetap tersimpan. Akses hanya bisa dipulihkan lewat undangan baru."
            onOpenChange={close}
            onSubmit={client.revokeMember}
            open={dialog === "revoke"}
            title={`Cabut akses ${employee.name}?`}
          />
          <ConfirmAlert
            confirmLabel="Lepas akun"
            description="Akun tetap ada di Organisasi ini, tetapi tidak lagi terhubung ke profil ini. Riwayat presensi profil tetap tersimpan."
            onOpenChange={close}
            onSubmit={client.unlink}
            open={dialog === "unlink"}
            title={`Lepas akun dari profil ${employee.name}?`}
          />
          {member && (
            <DeleteDialog
              employee={employee}
              onDelete={client.deletePermanently}
              onOpenChange={close}
              onPreview={client.previewDeletion}
              open={dialog === "delete"}
            />
          )}
          <LinkDialog
            employee={employee}
            members={looseMembers}
            onOpenChange={close}
            onSubmit={client.link}
            open={dialog === "link"}
          />
        </>
      )}
      {canChangeEmail && (
        <EmailDialog
          employee={employee}
          employees={employees}
          looseMembers={looseMembers}
          onCopyLink={client.copyEmailChangeLink}
          onCreateLink={(password) =>
            client.issueEmailChangeLink(password, viewerRole)
          }
          onOpenChange={close}
          onReissue={client.reissue}
          open={dialog === "email"}
        />
      )}
    </DetailSection>
  )
}

/** Row actions: xs ghost buttons in brand text so they read as clickable. */
const ROW_ACTION =
  "nexus:text-brand-700 nexus:hover:bg-brand-50 nexus:hover:text-brand-700 nexus:data-pressed:bg-brand-50 nexus:aria-expanded:bg-brand-50"

function Row({
  action,
  label,
  nowrap,
  value,
}: {
  action?: ReactNode
  label: string
  /** Never break inside the value (emails); truncate with a title instead. */
  nowrap?: boolean
  value: string
}) {
  // Each row sizes its own action, so the value gets the remaining width.
  return (
    <div className="flex min-h-7 items-center gap-3">
      <dt className="w-[84px] shrink-0 text-caption">{label}</dt>
      <dd
        className={`min-w-0 flex-1 py-1 text-label ${nowrap ? "truncate" : "[overflow-wrap:anywhere]"}`}
        title={nowrap ? value : undefined}
      >
        {value}
      </dd>
      {action && <dd className="shrink-0">{action}</dd>}
    </div>
  )
}

function resetUrl(token: string) {
  return `${window.location.origin}/reset-password#${token}`
}

async function copy(text: string) {
  try {
    await navigator.clipboard?.writeText(text)
  } catch {
    // Clipboard can be blocked in previews.
  }
}

function statusLine(employee: Employee): ReactNode {
  const status = effectiveStatus(employee)
  const email = maskEmail(employee.email ?? "")
  if (status === "active")
    return (
      <>
        Masuk dengan {email}
        {employee.activeSince &&
          ` · aktif sejak ${formatDate(employee.activeSince)}`}
        {employee.pendingEmailInvite &&
          `. Undangan ke ${maskEmail(employee.pendingEmailInvite.email)} menunggu aktivasi; cabut akses lama setelah diterima.`}
      </>
    )
  if (status === "invited" && employee.invitedAt && employee.expiresAt)
    return (
      <>
        Undangan terkirim ke {email} · {relativeTime(employee.invitedAt)} ·{" "}
        {relativeFuture(employee.expiresAt)}
      </>
    )
  if (status === "expired" && employee.expiresAt)
    return (
      <>
        Undangan ke {email} kedaluwarsa {relativeTime(employee.expiresAt)}
      </>
    )
  if (status === "deactivated")
    return `Akses dinonaktifkan${employee.deactivatedReason ? ` · ${employee.deactivatedReason.replace(/\.$/, "")}` : ""}. Riwayat presensi tetap tersimpan.`
  if (employee.accessRevoked)
    return "Akses dicabut. Riwayat presensi tetap tersimpan. Kirim undangan baru untuk memberi akses lagi."
  return employee.email
    ? `Belum punya akun. Undang ke ${email} agar bisa presensi lewat aplikasi.`
    : "Belum punya akun. Tambahkan email untuk mengirim undangan."
}
