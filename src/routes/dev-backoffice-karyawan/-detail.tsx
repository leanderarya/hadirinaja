import { UserRound } from "lucide-react"
import type { ReactNode } from "react"
import { DetailSection } from "@/components/backoffice/detail-section"
import { DirtySaveBar } from "@/components/backoffice/dirty-save-bar"
import { buttonVariants } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { AccessSection, type AccountActions } from "./-access-section"
import type {
  AccessClient,
  EmailLinkView,
  LooseMember,
  ResetView,
} from "./-data"
import {
  formatDate,
  formatMinutes,
  initials,
  lastAttendanceLabel,
  NAME_MAX_LENGTH,
  nameValidationError,
  ROLE_LABELS,
} from "./-fixture"
import { StatusPill } from "./-status"
import type { Employee, EmployeeDraft, KaryawanOutlet } from "./-types"

export type DetailActions = AccountActions & {
  onDraftChange: (next: Partial<EmployeeDraft>) => void
  onSave: () => void
  onDiscard: () => void
}

export function EmployeeDetailSkeleton() {
  return (
    <Card
      aria-label="Memuat rincian…"
      className="h-full gap-5 p-5 nexus:gap-5 motion-reduce:transition-none nexus:motion-reduce:transition-none"
    >
      <Skeleton className="h-10 w-2/3 motion-reduce:animate-none" />
      <Skeleton className="h-28 motion-reduce:animate-none" />
      <Skeleton className="h-24 motion-reduce:animate-none" />
      <Skeleton className="h-14 motion-reduce:animate-none" />
    </Card>
  )
}

export function EmployeeDetail({
  access,
  actions,
  dirty,
  draft,
  employee,
  pending,
  readOnly,
  saveError,
  showPhone,
}: {
  access: {
    canIssueEmailChangeLink: boolean
    client: AccessClient
    emailChangeUrl: (token: string) => string | null
    emailLink: EmailLinkView | undefined
    employees: Employee[]
    looseMembers: LooseMember[]
    outlets: readonly KaryawanOutlet[]
    emailSending: boolean
    rekapHref: (employee: Employee) => string
    reset: ResetView | undefined
    roleGuard: (
      employee: Employee,
      nextRole?: Employee["role"]
    ) => string | null
    selfId: number | undefined
    viewerRole: "owner" | "supervisor"
  }
  actions: DetailActions
  dirty: boolean
  draft: EmployeeDraft
  employee: Employee
  pending: "" | "resend" | "invite" | "save"
  readOnly: boolean
  saveError: string
  showPhone: boolean
}) {
  const nameError = nameValidationError(draft.name)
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
                {ROLE_LABELS[employee.role]} ·{" "}
                {access.outlets.find(
                  (outlet) => outlet.id === employee.outletId
                )?.name ?? "—"}{" "}
                ·
              </span>
              <StatusPill employee={employee} />
            </p>
            <p className="truncate text-caption">
              {lastAttendanceLabel(employee.lastAttendanceAt)}
            </p>
          </div>
        </header>

        <AccessSection
          actions={actions}
          canIssueEmailChangeLink={access.canIssueEmailChangeLink}
          client={access.client}
          emailSending={access.emailSending}
          emailChangeUrl={access.emailChangeUrl}
          emailLink={access.emailLink}
          employee={employee}
          employees={access.employees}
          key={employee.id}
          looseMembers={access.looseMembers}
          outlets={access.outlets}
          pending={pending}
          reset={access.reset}
          roleGuard={access.roleGuard}
          selfId={access.selfId}
          viewerRole={access.viewerRole}
        />

        <DetailSection id="profil" title="Profil kerja">
          <div className="flex flex-col gap-2">
            <FieldRow htmlFor="karyawan-name" label="Nama">
              <Input
                autoComplete="off"
                disabled={readOnly}
                id="karyawan-name"
                maxLength={NAME_MAX_LENGTH}
                onChange={(event) =>
                  actions.onDraftChange({ name: event.target.value })
                }
                value={draft.name}
              />
            </FieldRow>
            {nameError && (
              <p className="text-caption text-danger-strong" role="alert">
                {nameError}
              </p>
            )}
          </div>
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
                {access.outlets.map((outlet) => (
                  <NativeSelectOption key={outlet.id} value={outlet.id}>
                    {outlet.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FieldRow>
            {showPhone && (
              <FieldRow htmlFor="karyawan-phone" label="Telepon">
                <Input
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
            )}
            <FieldRow htmlFor="karyawan-effective" label="Berlaku mulai">
              <Input
                disabled={readOnly}
                id="karyawan-effective"
                onChange={(event) =>
                  actions.onDraftChange({ effectiveFrom: event.target.value })
                }
                type="date"
                value={draft.effectiveFrom}
              />
            </FieldRow>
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
            <a
              className={`${buttonVariants({ size: "xs", variant: "link" })} ml-auto text-primary`}
              href={access.rekapHref(employee)}
            >
              Lihat rekap
            </a>
          </div>
        </DetailSection>
      </div>

      {dirty && !readOnly && (
        <DirtySaveBar
          disabled={Boolean(nameError)}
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

/** Format a WIB date for the "berlaku mulai" caption. */
export function effectiveCaption(date: string) {
  return date ? `Berlaku mulai ${formatDate(date)}` : "Berlaku mulai hari ini"
}
