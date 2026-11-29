import { Copy, Send, UserPlus } from "lucide-react"
import { type ReactNode, useState } from "react"
import { DetailSection } from "@/components/backoffice/detail-section"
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
  ConfirmAlert,
  DeleteDialog,
  EmailDialog,
  LinkDialog,
  PasswordConfirmDialog,
  RoleDialog,
  ScopeDialog,
} from "./-access-dialogs"
import {
  type AccessClient,
  type EmailChangeViewerRole,
  type EmailLinkView,
  failureText,
  type IssuedEmailChange,
  type IssuedReset,
  type LooseMember,
  type MutationResult,
  type ResetView,
} from "./-data"
import {
  clockWib,
  EMAIL_PATTERN,
  effectiveStatus,
  emailChangeExpiry,
  formatDate,
  maskEmail,
  maskedLink,
  ROLE_LABELS,
  relativeFuture,
  relativeTime,
} from "./-fixture"
import type { Employee, KaryawanOutlet, Role } from "./-types"

export type AccountActions = {
  onResend: () => void
  onInvite: (email: string) => void
  onCopyLink: () => void
  onCopyResetLink: (token: string) => void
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
  canIssueEmailChangeLink,
  client,
  employee,
  employees,
  emailChangeUrl,
  emailLink,
  emailSending,
  looseMembers,
  outlets,
  pending,
  reset,
  roleGuard,
  selfId,
  viewerRole,
}: {
  actions: AccountActions
  canIssueEmailChangeLink: boolean
  client: AccessClient
  employee: Employee
  employees: Employee[]
  emailChangeUrl: (token: string) => string | null
  emailLink: EmailLinkView | undefined
  emailSending: boolean
  looseMembers: LooseMember[]
  outlets: readonly KaryawanOutlet[]
  pending: "" | "resend" | "invite" | "save"
  roleGuard: (employee: Employee, nextRole?: Role) => string | null
  /** The signed-in member (their own membership id), or undefined. */
  selfId: number | undefined
  /** Unrevoked reset of this account (server row, no token). */
  reset: ResetView | undefined
  /** Owner manages accounts; Supervisor only sees the email-change action. */
  viewerRole: EmailChangeViewerRole
}) {
  const status = effectiveStatus(employee)
  const member = status === "active" || status === "deactivated"
  const invitation = status === "invited" || status === "expired"
  const self =
    employee.membershipId !== undefined && employee.membershipId === selfId
  const canManage = viewerRole === "owner" && !self
  const canEditInvitation =
    canManage && invitation && employee.role === "employee"
  const canChangeEmail = (canIssueEmailChangeLink && !self) || canEditInvitation
  const [dialog, setDialog] = useState<DialogKind>("")
  const [revealed, setRevealed] = useState<IssuedReset | null>(null)
  const [revokedNotice, setRevokedNotice] = useState(false)
  const [inviteEmail, setInviteEmail] = useState("")
  const [revokingEmailLink, setRevokingEmailLink] = useState(false)
  const [notice, setNotice] = useState("")
  const close = (open: boolean) => !open && setDialog("")

  function toast(result: MutationResult<unknown>, message: string) {
    setNotice(result.ok ? message : failureText(result))
    return result
  }

  async function revokeEmailLink() {
    if (!emailLink) return
    setRevokingEmailLink(true)
    try {
      const result = await client.revokeEmailChangeLink(emailLink, viewerRole)
      setNotice(result.ok ? "Tautan ubah email dicabut." : failureText(result))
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
            value={
              employee.scopeOutletIds
                .map(
                  (id) =>
                    outlets.find((outlet) => outlet.id === id)?.name ?? "—"
                )
                .join(", ") || "—"
            }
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

      {emailLink && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-caption" data-testid="email-change-link-status">
            {emailLink.status === "active"
              ? `Tautan ubah email aktif sampai ${emailChangeExpiry(emailLink.expiresAt)}.`
              : emailLink.status === "used"
                ? "Tautan ubah email sudah digunakan."
                : "Tautan ubah email sudah dicabut."}
          </p>
          {emailLink.status === "active" && canIssueEmailChangeLink && (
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

      {notice ? (
        <p aria-live="polite" className="text-caption" role="status">
          {notice}
        </p>
      ) : null}

      {viewerRole === "supervisor" && !canIssueEmailChangeLink ? (
        <p className="text-caption">
          Akses ke pengelolaan akun tidak tersedia untuk akun Anda.
        </p>
      ) : self ? (
        <p className="text-caption">
          Peran dan akses akun Anda sendiri hanya bisa diubah oleh Owner aktif
          lain.
        </p>
      ) : invitation && canManage ? (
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
                ? emailSending
                  ? "Mengirim ulang…"
                  : "Membuat tautan…"
                : emailSending
                  ? "Kirim ulang undangan"
                  : "Buat tautan undangan baru"}
            </Button>
            {employee.activationToken && (
              <Button
                onClick={actions.onCopyLink}
                type="button"
                variant="outline"
              >
                <Copy aria-hidden="true" data-icon="inline-start" />
                {emailSending
                  ? "Salin tautan aktivasi"
                  : "Salin tautan undangan"}
              </Button>
            )}
          </div>
          {employee.activationToken ? (
            <span className="text-mono text-muted-foreground">
              {maskedLink(employee.activationToken)} · sekali pakai
            </span>
          ) : (
            <span className="text-caption" data-testid="link-hint">
              {emailSending
                ? "Tautan bisa disalin setelah kirim ulang."
                : "Tautan bisa disalin setelah dibuat atau diperbarui."}
            </span>
          )}
        </div>
      ) : status === "none" && canManage ? (
        <div className="flex flex-wrap items-center gap-2">
          {!employee.email && (
            <Input
              aria-label="Email untuk undangan"
              className="max-w-56"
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
            {emailSending ? "Undang" : "Buat tautan undangan"}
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
            Salin dan kirim ke {maskEmail(revealed.email)} lewat WhatsApp
            sekarang. Setelah Anda pindah halaman, tautan tidak bisa ditampilkan
            lagi.
          </p>
          <code
            className="text-mono break-all text-foreground"
            data-testid="reset-link"
          >
            {resetUrlOf(revealed.resetToken)}
          </code>
          <p className="text-caption">
            Berlaku sampai {clockWib(revealed.expiresAt)} · sekali pakai · peran
            tidak berubah
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() =>
                actions.onCopyResetLink(resetUrlOf(revealed.resetToken))
              }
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
              Cabut tautan reset
            </Button>
          </div>
        </section>
      ) : reset && canManage ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-caption">
            Tautan reset aktif sampai {clockWib(reset.expiresAt)}. Tautan tidak
            bisa ditampilkan lagi.
          </p>
          {/* The access payload carries the reset id, so the active link can be revoked. */}
          {reset.resetId !== undefined
            ? quiet("Cabut tautan reset", "revoke-reset")
            : quiet("Buat tautan baru", "reset")}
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
            guard={roleGuard}
            onOpenChange={close}
            onSubmit={client.changeRole}
            open={dialog === "role"}
            outlets={outlets}
          />
          {employee.role === "supervisor" && (
            <ScopeDialog
              employee={employee}
              onOpenChange={close}
              onSubmit={client.replaceScope}
              open={dialog === "scope"}
              outlets={outlets}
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
            confirmLabel="Cabut tautan reset"
            description="Tautan reset tidak bisa dipakai lagi. Kata sandi lama tetap berlaku."
            id="revoke-reset"
            onOpenChange={close}
            onSubmit={async (password) => {
              const resetId = revealed?.resetId ?? reset?.resetId
              if (resetId === undefined)
                return {
                  ok: false,
                  status: 422,
                  message:
                    "Tautan reset ini tidak menyertakan id, jadi tidak dapat dicabut. Buat tautan baru untuk menggantinya.",
                  errors: {},
                }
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
            onSubmit={() =>
              client
                .cancelInvitation()
                .then((result) => toast(result, "Undangan dibatalkan"))
            }
            open={dialog === "cancel"}
            title={`Batalkan undangan ke ${maskEmail(employee.email ?? "")}?`}
          />
          <ConfirmAlert
            confirmLabel="Cabut akses"
            description="Peran, Outlet, dan hubungan ke profil dihapus. Riwayat presensi tetap tersimpan. Akses hanya bisa dipulihkan lewat undangan baru."
            onOpenChange={close}
            onSubmit={() =>
              client
                .revokeMember()
                .then((result) =>
                  toast(result, `Akses ${employee.name} dicabut`)
                )
            }
            open={dialog === "revoke"}
            title={`Cabut akses ${employee.name}?`}
          />
          <ConfirmAlert
            confirmLabel="Lepas akun"
            description="Akun tetap ada di Organisasi ini, tetapi tidak lagi terhubung ke profil ini. Riwayat presensi profil tetap tersimpan."
            onOpenChange={close}
            onSubmit={() =>
              client
                .unlink()
                .then((result) =>
                  toast(result, `Akun dilepas dari ${employee.name}`)
                )
            }
            open={dialog === "unlink"}
            title={`Lepas akun dari profil ${employee.name}?`}
          />
          {member && (
            <DeleteDialog
              canDeactivate={status === "active"}
              employee={employee}
              onDelete={client.deletePermanently}
              onDeactivate={actions.onDeactivate}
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
          emailChangeUrl={emailChangeUrl}
          emailSending={emailSending}
          employee={employee}
          employees={employees}
          looseMembers={looseMembers}
          onCopyLink={client.copyEmailChangeLink}
          onCreateLink={(
            password
          ): Promise<MutationResult<IssuedEmailChange>> =>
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

function resetUrlOf(token: string) {
  return `${window.location.origin}/reset-password#${token}`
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
  if (status === "invited" && employee.expiresAt)
    return employee.invitedAt ? (
      <>
        Undangan terkirim ke {email} · {relativeTime(employee.invitedAt)} ·{" "}
        {relativeFuture(employee.expiresAt)}
      </>
    ) : (
      <>
        Tautan undangan siap dibagikan ke {email} ·{" "}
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
    return "Akses dicabut. Riwayat presensi tetap tersimpan. Buat tautan undangan baru untuk memberi akses lagi."
  return employee.email
    ? `Belum punya akun. Buat tautan undangan ke ${email} agar bisa presensi lewat aplikasi.`
    : "Belum punya akun. Tambahkan email untuk membuat tautan undangan."
}
