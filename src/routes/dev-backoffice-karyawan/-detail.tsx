import { KeyRound, UserRound } from "lucide-react"
import type { ReactNode } from "react"
import { DetailSection } from "@/components/backoffice/detail-section"
import { DirtySaveBar } from "@/components/backoffice/dirty-save-bar"
import { rekapEmployeeHref } from "@/components/backoffice/preview-links"
import type { PreviewEmailChangeLink } from "@/components/backoffice/preview-store"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { cn } from "@/lib/utils"
import type { LooseMember, ResetRecord } from "./-access-api"
import {
  type AccessClient,
  AccessSection,
  type AccountActions,
} from "./-access-section"
import {
  formatDate,
  formatMinutes,
  initials,
  lastAttendanceLabel,
  OUTLETS,
  outletName,
  ROLE_LABELS,
} from "./-fixture"
import { StatusPill } from "./-status"
import type { Employee, EmployeeDraft } from "./-types"

export type DetailActions = AccountActions & {
  onDraftChange: (next: Partial<EmployeeDraft>) => void
  onSave: () => void
  onDiscard: () => void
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
  usesKiosk,
}: {
  access: {
    client: AccessClient
    employees: Employee[]
    looseMembers: LooseMember[]
    reset: ResetRecord | undefined
    emailChangeLink: PreviewEmailChangeLink | undefined
  }
  actions: DetailActions
  dirty: boolean
  draft: EmployeeDraft
  employee: Employee
  pending: "" | "resend" | "invite" | "save"
  readOnly: boolean
  saveError: string
  usesKiosk: boolean
}) {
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

        <AccessSection
          actions={actions}
          client={access.client}
          employee={employee}
          employees={access.employees}
          key={employee.id}
          looseMembers={access.looseMembers}
          pending={pending}
          readOnly={readOnly}
          reset={access.reset}
          emailChangeLink={access.emailChangeLink}
        />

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
            <a
              className={cn(
                buttonVariants({ size: "xs", variant: "link" }),
                "ml-auto text-primary"
              )}
              href={rekapEmployeeHref(employee.id)}
            >
              Lihat rekap
            </a>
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
