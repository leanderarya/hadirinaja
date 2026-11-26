import { Copy, KeyRound, Send, UserPlus, UserRound } from "lucide-react"
import { type ReactNode, useState } from "react"
import { DetailSection } from "@/components/backoffice/detail-section"
import { DirtySaveBar } from "@/components/backoffice/dirty-save-bar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import {
  EMAIL_PATTERN,
  effectiveStatus,
  formatDate,
  formatMinutes,
  initials,
  lastAttendanceLabel,
  maskEmail,
  maskedLink,
  OUTLETS,
  outletName,
  ROLE_LABELS,
  relativeFuture,
  relativeTime,
} from "./-fixture"
import { StatusPill } from "./-status"
import type { Employee, EmployeeDraft } from "./-types"

export type DetailActions = {
  onResend: () => void
  onInvite: (email: string) => void
  onCopyLink: () => void
  onDeactivate: () => void
  onReactivate: () => void
  onDraftChange: (next: Partial<EmployeeDraft>) => void
  onSave: () => void
  onDiscard: () => void
}

export function EmployeeDetail({
  actions,
  dirty,
  draft,
  employee,
  pending,
  readOnly,
  saveError,
  usesKiosk,
}: {
  actions: DetailActions
  dirty: boolean
  draft: EmployeeDraft
  employee: Employee
  pending: "" | "resend" | "invite" | "save"
  readOnly: boolean
  saveError: string
  usesKiosk: boolean
}) {
  const status = effectiveStatus(employee)
  const isOwner = employee.role === "owner"
  return (
    <Card className="flex h-full min-h-0 flex-col gap-0 overflow-hidden py-0 nexus:gap-0 motion-reduce:transition-none nexus:motion-reduce:transition-none">
      <div
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5 transition-opacity duration-120 ease-out starting:opacity-0 motion-reduce:transition-none"
        key={employee.id}
      >
        <header className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-label text-muted-foreground"
          >
            {initials(employee.name) || <UserRound className="size-4" />}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="truncate text-subtitle" title={employee.name}>
              {employee.name}
            </h2>
            <p className="flex min-w-0 items-center gap-1.5 text-caption">
              <span className="truncate">
                {ROLE_LABELS[employee.role]} · {outletName(employee.outletId)} ·
              </span>
              <StatusPill employee={employee} />
            </p>
            <p className="truncate text-caption">
              {lastAttendanceLabel(employee.lastAttendanceAt)}
            </p>
          </div>
        </header>

        <DetailSection id="akun" title="Akun & akses">
          <AccountBlock
            actions={actions}
            employee={employee}
            pending={pending}
            readOnly={readOnly}
            isCurrentOwner={employee.id === "emp-01"}
          />
          {!isOwner && status !== "deactivated" && (
            <div className="flex flex-col gap-2 pt-1">
              <FieldRow label="Peran" htmlFor="karyawan-role">
                <NativeSelect
                  className="w-full"
                  disabled={readOnly}
                  id="karyawan-role"
                  onChange={(event) =>
                    actions.onDraftChange({
                      role: event.target.value as EmployeeDraft["role"],
                    })
                  }
                  value={draft.role}
                >
                  <NativeSelectOption value="employee">
                    Karyawan
                  </NativeSelectOption>
                  <NativeSelectOption value="supervisor">
                    Supervisor
                  </NativeSelectOption>
                </NativeSelect>
              </FieldRow>
              {draft.role === "supervisor" && (
                <fieldset className="flex flex-col gap-1.5">
                  <legend className="mb-1.5 text-caption">
                    Outlet yang dapat diakses Supervisor
                  </legend>
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                    {OUTLETS.map((outlet) => (
                      <label
                        className="inline-flex min-h-7 items-center gap-2 text-[12px]"
                        key={outlet.id}
                      >
                        <Checkbox
                          checked={draft.scopeOutletIds.includes(outlet.id)}
                          disabled={readOnly}
                          onCheckedChange={(checked) =>
                            actions.onDraftChange({
                              scopeOutletIds: checked
                                ? [...draft.scopeOutletIds, outlet.id]
                                : draft.scopeOutletIds.filter(
                                    (id) => id !== outlet.id
                                  ),
                            })
                          }
                        />
                        {outlet.name}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
            </div>
          )}
        </DetailSection>

        <DetailSection id="profil" title="Profil kerja">
          <div className="grid grid-cols-2 gap-2">
            <FieldRow htmlFor="karyawan-outlet" label="Outlet utama">
              <NativeSelect
                className="w-full"
                disabled={readOnly}
                id="karyawan-outlet"
                onChange={(event) =>
                  actions.onDraftChange({ outletId: event.target.value })
                }
                value={draft.outletId}
              >
                {OUTLETS.map((outlet) => (
                  <NativeSelectOption key={outlet.id} value={outlet.id}>
                    {outlet.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FieldRow>
            <FieldRow htmlFor="karyawan-phone" label="Telepon">
              <Input
                className="h-8 text-[12px]"
                disabled={readOnly}
                id="karyawan-phone"
                inputMode="tel"
                onChange={(event) =>
                  actions.onDraftChange({ phone: event.target.value })
                }
                placeholder="Belum diisi"
                value={draft.phone}
              />
            </FieldRow>
            {draft.outletId !== employee.outletId ? (
              <FieldRow htmlFor="karyawan-effective" label="Berlaku mulai">
                <Input
                  className="h-8 text-[12px]"
                  disabled={readOnly}
                  id="karyawan-effective"
                  onChange={(event) =>
                    actions.onDraftChange({ effectiveFrom: event.target.value })
                  }
                  type="date"
                  value={draft.effectiveFrom}
                />
              </FieldRow>
            ) : (
              <p className="col-span-2 text-caption">
                Berlaku mulai {formatDate(employee.effectiveFrom)}
              </p>
            )}
          </div>
        </DetailSection>

        <DetailSection id="presensi" title="Presensi bulan ini">
          <div className="flex items-end gap-6">
            {employee.monthDays > 0 ? (
              <>
                <Metric
                  label="Hari masuk"
                  value={`${employee.monthDays} hari`}
                />
                <Metric
                  label="Total jam"
                  value={formatMinutes(employee.monthMinutes)}
                />
              </>
            ) : (
              <p className="text-caption">Belum ada presensi bulan ini</p>
            )}
            <span className="ml-auto inline-flex items-center gap-1.5">
              <button
                aria-describedby="rekap-hint"
                className="text-[12px] font-medium text-muted-foreground"
                disabled
                type="button"
              >
                Lihat rekap
              </button>
              <span className="text-caption" id="rekap-hint">
                Segera
              </span>
            </span>
          </div>
        </DetailSection>

        {usesKiosk && (
          <DetailSection id="kiosk" title="PIN kiosk">
            <div className="flex items-center justify-between gap-3">
              <p className="text-caption">
                PIN dipakai untuk presensi di perangkat kiosk Outlet.
              </p>
              <Button
                disabled={readOnly}
                size="sm"
                type="button"
                variant="outline"
              >
                <KeyRound aria-hidden="true" data-icon="inline-start" />
                Buat PIN
              </Button>
            </div>
          </DetailSection>
        )}
      </div>

      {dirty && !readOnly && (
        <DirtySaveBar
          error={saveError || undefined}
          onDiscard={actions.onDiscard}
          onPrimary={actions.onSave}
          pending={pending === "save"}
          primaryLabel="Simpan perubahan"
        />
      )}
    </Card>
  )
}

function AccountBlock({
  actions,
  employee,
  isCurrentOwner,
  pending,
  readOnly,
}: {
  actions: DetailActions
  employee: Employee
  isCurrentOwner: boolean
  pending: "" | "resend" | "invite" | "save"
  readOnly: boolean
}) {
  const status = effectiveStatus(employee)
  const [inviteEmail, setInviteEmail] = useState("")
  const emailValid = EMAIL_PATTERN.test(inviteEmail.trim())
  const [roleOpen, setRoleOpen] = useState(false)
  const [selectedRole, setSelectedRole] = useState(employee.role)
  const [resetLink, setResetLink] = useState("")
  const [resetOpen, setResetOpen] = useState(false)
  const [scopeOpen, setScopeOpen] = useState(false)
  const [scope, setScope] = useState(employee.scopeOutletIds)
  const [destructiveAction, setDestructiveAction] = useState("")
  const [reason, setReason] = useState("")
  const [confirmationName, setConfirmationName] = useState("")

  let line: ReactNode = null
  if (status === "active")
    line = (
      <>
        Masuk dengan {maskEmail(employee.email ?? "")}
        {employee.activeSince &&
          ` · aktif sejak ${formatDate(employee.activeSince)}`}
      </>
    )
  else if (status === "invited" && employee.invitedAt && employee.expiresAt)
    line = (
      <>
        Undangan terkirim ke {maskEmail(employee.email ?? "")} ·{" "}
        {relativeTime(employee.invitedAt)} ·{" "}
        {relativeFuture(employee.expiresAt)}
      </>
    )
  else if (status === "expired" && employee.expiresAt)
    line = (
      <>
        Undangan ke {maskEmail(employee.email ?? "")} kedaluwarsa{" "}
        {relativeTime(employee.expiresAt)}
      </>
    )
  else if (status === "none")
    line = employee.email
      ? `Belum punya akun. Undang ke ${maskEmail(employee.email)} agar bisa presensi lewat aplikasi.`
      : "Belum punya akun. Tambahkan email untuk mengirim undangan."
  else if (status === "deactivated")
    line = `Akses dinonaktifkan${employee.deactivatedReason ? ` · ${employee.deactivatedReason}` : ""} Riwayat presensi tetap tersimpan.`

  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-[120px_1fr_auto] items-center gap-x-3 gap-y-2 text-caption">
        <dt className="text-muted-foreground">Peran</dt>
        <dd className="text-foreground">{ROLE_LABELS[employee.role]}</dd>
        <Button
          disabled={readOnly || employee.role === "owner" || isCurrentOwner}
          onClick={() => {
            setSelectedRole(employee.role)
            setRoleOpen(true)
          }}
          size="sm"
          type="button"
          variant="ghost"
        >
          Ubah
        </Button>
        {employee.role === "supervisor" && (
          <>
            <dt className="text-muted-foreground">Outlet</dt>
            <dd className="text-foreground">
              {employee.scopeOutletIds.map(outletName).join(", ") || "—"}
            </dd>
            <Button
              disabled={readOnly}
              onClick={() => {
                setScope(employee.scopeOutletIds)
                setScopeOpen(true)
              }}
              size="sm"
              type="button"
              variant="ghost"
            >
              Ubah
            </Button>
          </>
        )}
        <dt className="text-muted-foreground">Status akun</dt>
        <dd className="text-foreground">
          {status === "active"
            ? "Aktif"
            : status === "deactivated"
              ? "Nonaktif"
              : status === "invited" || status === "expired"
                ? "Menunggu aktivasi"
                : "Belum punya akun"}
        </dd>
        <span />
        <dt className="text-muted-foreground">Email masuk</dt>
        <dd className="truncate text-foreground">
          {employee.email ?? "Belum diisi"}
        </dd>
        <Button
          disabled={readOnly}
          onClick={() => setDestructiveAction("email")}
          size="sm"
          type="button"
          variant="ghost"
        >
          Ganti email
        </Button>
        <dt className="text-muted-foreground">Terakhir masuk</dt>
        <dd className="text-foreground">
          {employee.activeSince
            ? formatDate(employee.activeSince)
            : "Belum pernah"}
        </dd>
        <span />
      </dl>
      <p className="text-caption" data-testid="account-status-line">
        {line}
      </p>
      {readOnly ? (
        <p className="text-caption">
          Mengubah akun dan peran tidak tersedia untuk akun Anda.
        </p>
      ) : employee.role === "owner" ? (
        <p className="text-caption">
          Akses Owner tidak diubah dari halaman ini.
        </p>
      ) : status === "invited" || status === "expired" ? (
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
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button size="sm" variant="ghost" />}
              >
                Lainnya
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onClick={() => setDestructiveAction("cancel-invitation")}
                >
                  Batalkan undangan
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {employee.activationToken ? (
            <span className="text-mono text-muted-foreground">
              {maskedLink(employee.activationToken)} · sekali pakai
            </span>
          ) : (
            <span
              className="text-[12px] leading-4 text-muted-foreground"
              data-testid="link-hint"
            >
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
            disabled={pending === "invite" || (!employee.email && !emailValid)}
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
      ) : status === "active" ? (
        <div>
          <Button
            onClick={actions.onDeactivate}
            type="button"
            variant="destructive-outline"
          >
            Nonaktifkan akses
          </Button>
          <Button
            className="ml-2"
            onClick={() => setResetOpen(true)}
            type="button"
            variant="outline"
          >
            Reset kata sandi
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button className="ml-2" size="sm" variant="ghost" />}
            >
              Lainnya
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setDestructiveAction("revoke")}>
                Cabut akses
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDestructiveAction("unlink")}>
                Lepas akun dari profil karyawan
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDestructiveAction("delete")}>
                Hapus permanen
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : (
        <div>
          <Button
            onClick={actions.onReactivate}
            type="button"
            variant="outline"
          >
            Aktifkan kembali akses
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button className="ml-2" size="sm" variant="ghost" />}
            >
              Lainnya
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setDestructiveAction("revoke")}>
                Cabut akses
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDestructiveAction("delete")}>
                Hapus permanen
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
      {resetLink && (
        <div
          className="flex flex-col gap-2 rounded-md border border-border p-3"
          role="region"
          aria-label="Tautan reset kata sandi"
        >
          <p className="text-label">Tautan hanya tampil sekali</p>
          <p className="break-all font-mono text-caption">{resetLink}</p>
          <p className="text-caption text-muted-foreground">
            Berlaku selama 30 menit.
          </p>
          <div className="flex gap-2">
            <Button
              onClick={() => void navigator.clipboard?.writeText(resetLink)}
              size="sm"
              type="button"
              variant="outline"
            >
              <Copy data-icon="inline-start" />
              Salin tautan
            </Button>
            <Button
              onClick={() => setResetLink("")}
              size="sm"
              type="button"
              variant="ghost"
            >
              Cabut tautan
            </Button>
          </div>
        </div>
      )}
      <Dialog onOpenChange={setRoleOpen} open={roleOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ubah peran</DialogTitle>
            <DialogDescription>
              Perubahan peran mengubah hak akses akun.
            </DialogDescription>
          </DialogHeader>
          <FieldRow htmlFor="access-role" label="Peran">
            <NativeSelect
              id="access-role"
              className="w-full"
              onChange={(event) =>
                setSelectedRole(event.target.value as Employee["role"])
              }
              value={selectedRole}
            >
              {(["owner", "supervisor", "employee"] as const).map((role) => (
                <NativeSelectOption key={role} value={role}>
                  {ROLE_LABELS[role]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </FieldRow>
          {selectedRole === "owner" && employee.id === "emp-01" && (
            <p className="text-caption">
              Owner tidak dapat menurunkan perannya sendiri.
            </p>
          )}
          <DialogFooter>
            <Button
              onClick={() => setRoleOpen(false)}
              type="button"
              variant="outline"
            >
              Batal
            </Button>
            <Button
              disabled={
                selectedRole === employee.role ||
                (isCurrentOwner && selectedRole !== "owner")
              }
              onClick={() => {
                setRoleOpen(false)
                actions.onDraftChange({
                  role: selectedRole,
                  scopeOutletIds:
                    selectedRole === "supervisor"
                      ? employee.scopeOutletIds
                      : [],
                })
              }}
              type="button"
            >
              Simpan peran
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog onOpenChange={setScopeOpen} open={scopeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Batas outlet Supervisor</DialogTitle>
            <DialogDescription>
              Pilih Outlet yang dapat diakses Supervisor ini.
            </DialogDescription>
          </DialogHeader>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-label">Outlet yang dapat diakses</legend>
            {OUTLETS.map((outlet) => (
              <label
                className="flex min-h-8 items-center gap-2"
                key={outlet.id}
              >
                <Checkbox
                  checked={scope.includes(outlet.id)}
                  onCheckedChange={(checked) =>
                    setScope(
                      checked
                        ? [...scope, outlet.id]
                        : scope.filter((id) => id !== outlet.id)
                    )
                  }
                />
                {outlet.name}
              </label>
            ))}
          </fieldset>
          <DialogFooter>
            <Button onClick={() => setScopeOpen(false)} variant="outline">
              Batal
            </Button>
            <Button
              disabled={!scope.length}
              onClick={() => {
                setScopeOpen(false)
                actions.onDraftChange({ scopeOutletIds: scope })
              }}
            >
              Simpan batas outlet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        onOpenChange={(open) => {
          setResetOpen(open)
          if (!open) setResetLink("")
        }}
        open={resetOpen}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset kata sandi</DialogTitle>
            <DialogDescription>
              Tautan reset dibuat satu kali dan hanya ditampilkan setelah
              diterbitkan.
            </DialogDescription>
          </DialogHeader>
          <p className="text-caption">Tautan hanya tampil sekali.</p>
          <DialogFooter>
            <Button onClick={() => setResetOpen(false)} variant="outline">
              Batal
            </Button>
            <Button
              onClick={() => {
                setResetLink(
                  `${window.location.origin}/password-reset#${crypto.randomUUID()}`
                )
                setResetOpen(false)
              }}
            >
              Buat tautan reset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setDestructiveAction("")
            setReason("")
          }
        }}
        open={Boolean(destructiveAction)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {destructiveAction === "email"
                ? "Ganti email"
                : destructiveAction === "delete"
                  ? "Hapus permanen"
                  : destructiveAction === "cancel-invitation"
                    ? "Batalkan undangan"
                    : "Konfirmasi perubahan akses"}
            </DialogTitle>
            <DialogDescription>
              {destructiveAction === "email"
                ? "Email masuk tidak bisa diubah langsung. Kirim undangan ke email baru, lalu cabut akses lama."
                : destructiveAction === "delete"
                  ? "Pratinjau penghapusan perlu ditinjau sebelum menghapus data."
                  : "Perubahan akses hanya berlaku setelah dikonfirmasi."}
            </DialogDescription>
          </DialogHeader>
          {destructiveAction === "email" ? (
            <Button
              onClick={() => {
                setInviteEmail("")
                setDestructiveAction("")
              }}
              type="button"
            >
              Buat undangan ke email baru
            </Button>
          ) : (
            <>
              <FieldRow htmlFor="access-reason" label="Alasan">
                <Input
                  id="access-reason"
                  onChange={(event) => setReason(event.target.value)}
                  value={reason}
                />
              </FieldRow>
              {destructiveAction === "delete" && (
                <FieldRow
                  htmlFor="delete-name"
                  label={`Ketik nama ${employee.name} untuk mengonfirmasi`}
                >
                  <Input
                    id="delete-name"
                    onChange={(event) =>
                      setConfirmationName(event.target.value)
                    }
                    value={confirmationName}
                  />
                </FieldRow>
              )}
              <DialogFooter>
                <Button
                  onClick={() => setDestructiveAction("")}
                  variant="outline"
                >
                  Batal
                </Button>
                <Button
                  disabled={
                    reason.trim().length < 3 ||
                    (destructiveAction === "delete" &&
                      confirmationName !== employee.name)
                  }
                  onClick={() => {
                    setDestructiveAction("")
                    setConfirmationName("")
                  }}
                  variant="destructive"
                >
                  Konfirmasi
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function FieldRow({
  children,
  htmlFor,
  label,
}: {
  children: ReactNode
  htmlFor: string
  label: string
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label className="text-caption" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-caption">{label}</span>
      <span className="text-[17px] font-bold tabular-nums">{value}</span>
    </div>
  )
}
