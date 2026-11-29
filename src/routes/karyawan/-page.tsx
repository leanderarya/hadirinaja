import { useMemo } from "react"

import {
  BackofficePage,
  useBackofficePageSession,
} from "@/components/backoffice/backoffice-page"
import { createApiDataSource } from "@/routes/dev-backoffice-karyawan/-api-data"
import { KaryawanWorkspaceShell } from "@/routes/dev-backoffice-karyawan/-workspace"

/**
 * Karyawan (production). It renders the same workspace the DEV preview uses,
 * but reads the real `/management/access`, `/management/employees` and
 * `/management/organization` endpoints. The 403 the shell already gates on is
 * re-checked here: a Supervisor without the email-link scope sees the inline
 * "no access" state rather than a redirect.
 */
export function KaryawanPage() {
  return (
    <BackofficePage activeRoute="karyawan" title="Karyawan">
      <KaryawanPageBody />
    </BackofficePage>
  )
}

export function KaryawanPageBody() {
  const session = useBackofficePageSession()
  const dataSource = useMemo(() => createApiDataSource(), [])
  const isOwner = session.roles.includes("owner")

  return (
    <KaryawanWorkspaceShell
      dataSource={dataSource}
      embedded
      selfMembershipId={session.auth.active_membership?.id}
      viewerRole={isOwner ? "owner" : "supervisor"}
    />
  )
}
