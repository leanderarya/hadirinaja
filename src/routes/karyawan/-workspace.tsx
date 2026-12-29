import { RefreshCw } from "lucide-react"
import { useCallback, useState } from "react"
import { DetailDrawer } from "@/components/backoffice/detail-drawer"
import { KpiTabs } from "@/components/backoffice/kpi-tabs"
import { PageHeader } from "@/components/backoffice/page-header"
import {
  BackofficeToast,
  type BackofficeToastAction,
  useBackofficeToast,
} from "@/components/backoffice/toast"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useIsMobile } from "@/hooks/use-mobile"
import { AddEmployeeDialog } from "./-add-sheet"
import { ArchiveDialogs } from "./-archive-dialogs"
import type { KaryawanDataSource, MutationResult } from "./-data"
import { DeactivateDialog, ReactivateDialog } from "./-deactivate-dialog"
import { EmployeeDetail, EmployeeDetailSkeleton } from "./-detail"
import { createEmployeeClient } from "./-employee-client"
import { isDraftDirty, KPI_TABS } from "./-fixture"
import { EmployeeList } from "./-list"
import type { Employee, KpiTab } from "./-types"
import { useAccountActions } from "./-use-account-actions"
import { useProfileActions } from "./-use-profile-actions"
import { useRoster } from "./-use-roster"
import { useSelection } from "./-use-selection"
import { WorkspaceActions } from "./-workspace-actions"
import { supervisorDescription } from "./-workspace-copy"

export type KaryawanWorkspaceProps = {
  dataSource: KaryawanDataSource
  /** The signed-in member id, so the page can hide self-management. */
  selfMembershipId?: number
  /**
   * The signed-in role. Supervisor keeps read access plus email-change links
   * for the employees in their scope; every other management control is Owner.
   */
  viewerRole: "owner" | "supervisor"
  /**
   * The production page already renders its own `PageHeader` inside
   * `BackofficePage`; the preview draws its own. Skip the duplicate in prod.
   */
  embedded?: boolean
  /** Hide every control and show the inline 403 message. */
  forbidden?: boolean
  onToast: (message: string, action?: BackofficeToastAction) => void
}

/**
 * The Karyawan workspace: roster, KPI tabs, detail and the account dialogs.
 * Data flows in through `KaryawanWorkspaceProps.dataSource`, so the DEV preview
 * runs on fixtures and the production page on the real API.
 */
export function KaryawanWorkspace({
  dataSource,
  embedded = false,
  forbidden = false,
  onToast,
  viewerRole,
  selfMembershipId,
}: KaryawanWorkspaceProps) {
  const isOwner = viewerRole === "owner"
  const [saveError, setSaveError] = useState("")
  /** Below `md` the detail opens as a full-height sheet instead of a column. */
  const isMobile = useIsMobile()

  const roster = useRoster({ dataSource, forbidden, onToast, viewerRole })
  const sel = useSelection({
    archivedMode: roster.archivedMode,
    dataSource,
    isOwner,
    rows: roster.rows,
    setSaveError,
    setUrl: roster.setUrl,
    url: roster.url,
  })
  const profile = useProfileActions({
    archivedMode: roster.archivedMode,
    dataSource,
    onToast,
    profilePreviews: sel.profilePreviews,
    refresh: roster.refresh,
    setArchivedEmployees: roster.setArchivedEmployees,
    setArchivedMode: roster.setArchivedMode,
    setPreviewErrorId: sel.setPreviewErrorId,
    setProfilePreviews: sel.setProfilePreviews,
    setUrl: roster.setUrl,
  })
  const account = useAccountActions({
    dataSource,
    onToast,
    patch: roster.patch,
    refresh: roster.refresh,
    rememberToken: roster.rememberToken,
    rows: roster.rows,
    selection: sel.selection,
    setSaveError,
    setSelection: sel.setSelection,
    setUrl: roster.setUrl,
  })

  function chooseTab(tab: KpiTab) {
    sel.setSelection([])
    setSaveError("")
    roster.setUrl({ tab, id: "" })
  }

  function select(id: string) {
    setSaveError("")
    roster.setUrl({ id })
    if (isMobile) sel.setMobileDetailOpen(true)
  }

  const deactivating = roster.employees.find(
    (employee) => employee.id === account.deactivateId
  )
  const reactivating = roster.employees.find(
    (employee) => employee.id === account.reactivateId
  )

  const clientFor = useCallback(
    (employee: Employee) =>
      createEmployeeClient(employee, {
        dataSource,
        onToast,
        refresh: roster.refresh,
      }),
    [dataSource, onToast, roster.refresh]
  )

  const { selected, detailEmployee } = sel
  const selectedDraft = selected ? account.draftFor(selected) : null
  const dirty = Boolean(
    selected &&
      selectedDraft &&
      isDraftDirty(selected, selectedDraft, {
        knowsEffectiveFrom: dataSource.capabilities.knowsEffectiveFrom,
      })
  )

  const canManage = isOwner && !forbidden
  const readOnly = !canManage
  const loading = roster.status === "loading"

  /** Rendered inline on `md`+ and inside the full-height drawer below `md`. */
  const detailSection = loading ? (
    <EmployeeDetailSkeleton />
  ) : detailEmployee && selectedDraft && selected ? (
    <EmployeeDetail
      access={{
        canIssueEmailChangeLink:
          !forbidden &&
          dataSource.capabilities.canIssueEmailChangeLink(selected, viewerRole),
        client: clientFor(selected),
        emailChangeUrl: dataSource.emailChangeUrl,
        emailLink: roster.snapshot.emailLinksByEmployee[selected.id],
        employees: roster.employees,
        looseMembers: roster.snapshot.looseMembers,
        outlets: roster.snapshot.outlets,
        rekapHref: dataSource.rekapHref,
        reset: roster.snapshot.resetsByEmployee[selected.id],
        roleGuard: (employee, nextRole) =>
          dataSource.capabilities.roleGuard(
            roster.employees,
            employee,
            nextRole
          ),
        selfId: selfMembershipId,
        viewerRole,
        emailSending: dataSource.capabilities.emailSending,
      }}
      actions={{
        onResend: () => void account.reissue(selected),
        onInvite: (email) => void account.invite(selected, email),
        onCopyLink: () => void account.copyLink(selected),
        onCopyResetLink: (url) => void account.copyResetLink(url),
        onDeactivate: () => account.setDeactivateId(selected.id),
        onReactivate: () => account.setReactivateId(selected.id),
        onDraftChange: (next) => account.changeDraft(selected, next),
        onSave: () => void account.save(selected),
        onDiscard: () => account.discard(selected),
        onArchive: () => void profile.inspectProfile(selected),
        onDeleteIdentity: () => void profile.inspectIdentityDelete(selected),
        onRetryArchivePreview: () => void profile.retryProfilePreview(selected),
        archivePreview: sel.profilePreviews[selected.id] ?? null,
        previewLoading: sel.previewLoading,
        previewError: sel.previewError,
        onRestore: () => void profile.restoreProfile(selected),
        archived: roster.archivedMode,
        archivePending: profile.archivePending,
      }}
      dirty={dirty && !roster.archivedMode}
      draft={selectedDraft}
      employee={detailEmployee}
      pending={
        account.pending?.id === selected.id &&
        account.pending.kind !== "deactivate" &&
        account.pending.kind !== "reactivate"
          ? account.pending.kind
          : ""
      }
      readOnly={readOnly || roster.archivedMode}
      saveError={saveError}
      showPhone={dataSource.capabilities.phone}
    />
  ) : (
    <Card className="grid h-full place-items-center p-5 text-center motion-reduce:transition-none nexus:motion-reduce:transition-none">
      <p className="text-caption">
        {roster.scoped.length === 0
          ? "Rincian karyawan tampil di sini."
          : "Pilih karyawan untuk melihat rinciannya."}
      </p>
    </Card>
  )

  if (forbidden || roster.status === "forbidden")
    return (
      <Card className="grid min-h-40 place-items-center p-6 text-center">
        <p className="text-label">Anda tidak punya akses ke bagian ini.</p>
      </Card>
    )

  return (
    <>
      {!embedded && (
        <PageHeader
          actions={
            canManage ? (
              <div className="flex items-center gap-2">
                <WorkspaceActions
                  archivedMode={roster.archivedMode}
                  disabled={
                    roster.status === "loading" || roster.status === "error"
                  }
                  onAdd={(event) => account.openAdd(event)}
                  onReload={() => roster.reload()}
                  onToggleArchived={() =>
                    roster.archivedMode
                      ? roster.showActive()
                      : void roster.showArchived()
                  }
                />
              </div>
            ) : undefined
          }
          className="shrink-0 md:min-h-8 md:items-center"
          description={
            readOnly
              ? supervisorDescription(
                  dataSource.capabilities.supervisorOutletIds,
                  roster.snapshot.outlets
                )
              : "Profil karyawan, status akun, dan tautan undangan. Semua tautan disalin dan dibagikan sendiri, tidak dikirim lewat email."
          }
          title="Karyawan"
        />
      )}

      {embedded && canManage && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <WorkspaceActions
            archivedMode={roster.archivedMode}
            disabled={roster.status === "loading" || roster.status === "error"}
            onAdd={(event) => account.openAdd(event)}
            onReload={() => roster.reload()}
            onToggleArchived={() =>
              roster.archivedMode
                ? roster.showActive()
                : void roster.showArchived()
            }
          />
        </div>
      )}

      {roster.status === "error" ? (
        <Card className="grid min-h-40 place-items-center p-6 text-center">
          <div className="flex flex-col items-center gap-3">
            <p className="text-label">
              {roster.loadError || "Data karyawan belum dapat dimuat."}
            </p>
            <Button
              onClick={() => roster.load()}
              type="button"
              variant="outline"
            >
              <RefreshCw aria-hidden="true" data-icon="inline-start" />
              Coba lagi
            </Button>
          </div>
        </Card>
      ) : (
        <>
          {roster.archivedMode && (
            <p className="text-body text-muted-foreground">
              Arsip karyawan · {roster.archivedEmployees.length}
            </p>
          )}
          {!roster.archivedMode && (
            <KpiTabs
              className="grid-cols-2 gap-3 md:grid-cols-4 md:gap-5"
              controls="karyawan-list"
              idPrefix="karyawan-tab"
              items={KPI_TABS.map(({ id, label }) => ({
                id,
                label,
                value: roster.summary[id].count,
                hint: roster.summary[id].hint,
                muted: id === "deactivated",
              }))}
              label="Status akun karyawan"
              loading={roster.status === "loading"}
              onSelect={chooseTab}
              selected={roster.url.tab}
            />
          )}

          <div className="grid min-h-0 flex-1 grid-cols-12 gap-5">
            {loading ? (
              <ListSkeleton />
            ) : (
              <EmployeeList
                bulkPending={account.bulkPending}
                canAdd={canManage}
                canBulk={canManage && dataSource.capabilities.bulk}
                filters={roster.url}
                onAdd={account.openAdd}
                onBulkInvite={() => void account.bulk("invite")}
                onBulkResend={() => void account.bulk("resend")}
                onClearSelection={() => sel.setSelection([])}
                onFiltersChange={(next) =>
                  roster.setUrl({ ...next, id: "" }, "q" in next)
                }
                onResetFilters={() =>
                  roster.setUrl({ q: "", outlet: "all", role: "all", id: "" })
                }
                onRetry={() => roster.load()}
                onSelect={select}
                onToggle={(id) =>
                  sel.setSelection((current) =>
                    current.includes(id)
                      ? current.filter((value) => value !== id)
                      : [...current, id]
                  )
                }
                onToggleAll={(checked) =>
                  sel.setSelection(
                    checked ? roster.rows.map((row) => row.id) : []
                  )
                }
                outlets={roster.snapshot.outlets}
                rows={roster.rows}
                selectedId={selected?.id ?? ""}
                selection={sel.selection}
                showPhone={dataSource.capabilities.phone}
                simulation={loading ? "memuat" : "berisi"}
                tab={roster.url.tab}
                totalCount={roster.ready ? roster.scoped.length : -1}
              />
            )}

            <section
              aria-label="Rincian karyawan"
              className="col-span-5 hidden min-h-0 min-w-0 md:block"
            >
              {detailSection}
            </section>
          </div>
        </>
      )}

      <DetailDrawer
        description={
          detailEmployee ? `Rincian ${detailEmployee.name}` : "Rincian karyawan"
        }
        onClose={() => sel.setMobileDetailOpen(false)}
        open={isMobile && sel.mobileDetailOpen && Boolean(detailEmployee)}
        title={detailEmployee?.name ?? "Rincian karyawan"}
      >
        {detailSection}
      </DetailDrawer>

      {canManage && (
        <AddEmployeeDialog
          onOpenChange={account.setAddOpen}
          onSubmit={(input) => void account.addEmployee(input)}
          open={account.addOpen}
          outlets={roster.snapshot.outlets}
          returnFocus={account.addTrigger}
          showPhone={dataSource.capabilities.phone}
          today={dataSource.todayDate()}
        />
      )}
      <ArchiveDialogs
        archivePending={profile.archivePending}
        archivePreview={profile.archivePreview}
        archiveTarget={profile.archiveTarget}
        identityConfirmName={profile.identityConfirmName}
        identityDeleteError={profile.identityDeleteError}
        identityDeleteOpen={profile.identityDeleteOpen}
        onArchiveOpenChange={(open) => {
          if (!open) {
            profile.setArchiveTarget(null)
            profile.setArchivePreview(null)
          }
        }}
        onCommitIdentityDelete={() => void profile.commitIdentityDelete()}
        onCommitProfileAction={() => void profile.commitProfileAction()}
        onIdentityConfirmNameChange={profile.setIdentityConfirmName}
        onIdentityDeleteOpenChange={(open) => {
          profile.setIdentityDeleteOpen(open)
          if (!open) {
            profile.setIdentityConfirmName("")
            profile.setIdentityDeleteError("")
            profile.setArchiveTarget(null)
            profile.setArchivePreview(null)
          }
        }}
      />
      <DeactivateDialog
        error={account.dialogError}
        name={deactivating?.name ?? ""}
        onConfirm={(reason) =>
          deactivating && void account.deactivate(deactivating, reason)
        }
        onOpenChange={(open) => {
          if (!open) {
            account.setDeactivateId("")
            account.setDialogError("")
          }
        }}
        open={Boolean(deactivating)}
        pending={account.pending?.kind === "deactivate"}
        requireReason={dataSource.capabilities.deactivateReason}
      />
      <ReactivateDialog
        error={account.dialogError}
        name={reactivating?.name ?? ""}
        onConfirm={() => reactivating && void account.reactivate(reactivating)}
        onOpenChange={(open) => {
          if (!open) {
            account.setReactivateId("")
            account.setDialogError("")
          }
        }}
        open={Boolean(reactivating)}
        pending={account.pending?.kind === "reactivate"}
      />
    </>
  )
}

function ListSkeleton() {
  return (
    <section aria-label="Daftar karyawan" className="col-span-7 min-w-0">
      <Card className="flex h-full flex-col gap-3 p-4">
        <div aria-label="Memuat karyawan…" role="status">
          {[0, 1, 2, 3, 4].map((key) => (
            <Skeleton
              className="my-1.5 h-11 motion-reduce:animate-none"
              key={key}
            />
          ))}
        </div>
      </Card>
    </section>
  )
}

export function KaryawanWorkspaceShell({
  dataSource,
  embedded,
  forbidden,
  selfMembershipId,
  viewerRole,
}: {
  dataSource: KaryawanDataSource
  embedded?: boolean
  forbidden?: boolean
  selfMembershipId?: number
  viewerRole: "owner" | "supervisor"
}) {
  const { toast, show, dismiss, hold } = useBackofficeToast()
  return (
    <>
      <KaryawanWorkspace
        dataSource={dataSource}
        embedded={embedded}
        forbidden={forbidden}
        onToast={show}
        selfMembershipId={selfMembershipId}
        viewerRole={viewerRole}
      />
      <BackofficeToast onDismiss={dismiss} onHold={hold} toast={toast} />
    </>
  )
}

export type { MutationResult }
