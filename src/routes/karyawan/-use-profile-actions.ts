import { type Dispatch, type SetStateAction, useState } from "react"
import type { BackofficeToastAction } from "@/components/backoffice/toast"
import {
  failureText,
  type KaryawanDataSource,
  type KaryawanSnapshot,
  type MutationResult,
  type ProfileDeletionPreview,
} from "./-data"
import type { Employee } from "./-types"
import type { UrlState } from "./-workspace-url"

export function useProfileActions({
  archivedMode,
  dataSource,
  onToast,
  profilePreviews,
  refresh,
  setArchivedEmployees,
  setArchivedMode,
  setPreviewErrorId,
  setProfilePreviews,
  setUrl,
}: {
  archivedMode: boolean
  dataSource: KaryawanDataSource
  onToast: (message: string, action?: BackofficeToastAction) => void
  profilePreviews: Record<string, ProfileDeletionPreview>
  refresh: () => Promise<MutationResult<KaryawanSnapshot>>
  setArchivedEmployees: Dispatch<SetStateAction<Employee[]>>
  setArchivedMode: Dispatch<SetStateAction<boolean>>
  setPreviewErrorId: Dispatch<SetStateAction<string>>
  setProfilePreviews: Dispatch<
    SetStateAction<Record<string, ProfileDeletionPreview>>
  >
  setUrl: (next: Partial<UrlState>, replace?: boolean) => void
}) {
  const [archiveTarget, setArchiveTarget] = useState<Employee | null>(null)
  const [archivePreview, setArchivePreview] =
    useState<ProfileDeletionPreview | null>(null)
  const [archivePending, setArchivePending] = useState(false)
  const [identityDeleteOpen, setIdentityDeleteOpen] = useState(false)
  const [identityConfirmName, setIdentityConfirmName] = useState("")
  const [identityDeleteError, setIdentityDeleteError] = useState("")

  async function inspectProfile(employee: Employee) {
    const cached = profilePreviews[employee.id]
    const result = cached
      ? { ok: true as const, body: cached }
      : await dataSource.previewProfile(employee)
    if (!result.ok) {
      setPreviewErrorId(employee.id)
      return
    }
    setProfilePreviews((current) => ({
      ...current,
      [employee.id]: result.body,
    }))
    setArchiveTarget(employee)
    setArchivePreview(result.body)
  }

  async function inspectIdentityDelete(employee: Employee) {
    const cached = profilePreviews[employee.id]
    const result = cached
      ? { ok: true as const, body: cached }
      : await dataSource.previewProfile(employee)
    if (!result.ok) {
      setPreviewErrorId(employee.id)
      return
    }
    setProfilePreviews((current) => ({
      ...current,
      [employee.id]: result.body,
    }))
    setArchiveTarget(employee)
    setArchivePreview(result.body)
    setIdentityConfirmName("")
    setIdentityDeleteError("")
    setIdentityDeleteOpen(true)
  }

  async function commitIdentityDelete() {
    if (!archiveTarget || !archivePreview?.can_delete_identity) return
    setArchivePending(true)
    setIdentityDeleteError("")
    const result = await dataSource.deleteIdentity(
      archiveTarget,
      archiveTarget.name
    )
    setArchivePending(false)
    if (!result.ok) {
      setIdentityDeleteError(failureText(result))
      const fresh = await dataSource.previewProfile(archiveTarget)
      if (fresh.ok) setArchivePreview(fresh.body)
      return
    }
    const name = archiveTarget.name
    setIdentityDeleteOpen(false)
    setArchiveTarget(null)
    setArchivePreview(null)
    setArchivedMode(false)
    setArchivedEmployees((current) =>
      current.filter((row) => row.id !== archiveTarget.id)
    )
    setProfilePreviews((current) => {
      const { [archiveTarget.id]: _removed, ...rest } = current
      return rest
    })
    setUrl({ id: "" })
    await refresh()
    onToast(`${name} dihapus permanen`)
  }

  async function retryProfilePreview(employee: Employee) {
    // Clearing the error re-derives "loading" and lets the effect refetch.
    setPreviewErrorId((failed) => (failed === employee.id ? "" : failed))
  }

  async function commitProfileAction() {
    if (!archiveTarget || !archivePreview) return
    setArchivePending(true)
    const result =
      archivePreview.mode === "delete"
        ? await dataSource.deleteProfile(archiveTarget)
        : await dataSource.archiveProfile(archiveTarget)
    setArchivePending(false)
    if (!result.ok) {
      onToast(failureText(result))
      const fresh = await dataSource.previewProfile(archiveTarget)
      if (fresh.ok) setArchivePreview(fresh.body)
      return
    }
    setArchiveTarget(null)
    setArchivePreview(null)
    setProfilePreviews((current) => {
      const { [archiveTarget.id]: _removed, ...rest } = current
      return rest
    })
    onToast(
      archivePreview.mode === "delete"
        ? "Karyawan dihapus permanen"
        : "Karyawan diarsipkan"
    )
    if (archivedMode) {
      setArchivedEmployees((current) =>
        current.filter((employee) => employee.id !== archiveTarget.id)
      )
    } else {
      await refresh()
    }
  }

  async function restoreProfile(employee: Employee) {
    setArchivePending(true)
    const result = await dataSource.restoreProfile(employee)
    setArchivePending(false)
    if (!result.ok) {
      onToast(failureText(result))
      return
    }
    setArchivedEmployees((current) =>
      current.filter((row) => row.id !== employee.id)
    )
    onToast("Karyawan dipulihkan. Atur ulang outlet utamanya.")
    if (archivedMode) setArchivedMode(false)
    await refresh()
  }

  return {
    archivePending,
    archivePreview,
    archiveTarget,
    commitIdentityDelete,
    commitProfileAction,
    identityConfirmName,
    identityDeleteError,
    identityDeleteOpen,
    inspectIdentityDelete,
    inspectProfile,
    restoreProfile,
    retryProfilePreview,
    setArchivePreview,
    setArchiveTarget,
    setIdentityConfirmName,
    setIdentityDeleteError,
    setIdentityDeleteOpen,
  }
}
