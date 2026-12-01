import { useMemo } from "react"

import {
  BackofficePage,
  useBackofficePageSession,
} from "@/components/backoffice/backoffice-page"
import {
  getCachedSnapshot,
  invalidate,
  invalidatePrefix,
  revalidate,
} from "@/lib/backoffice/swr-cache"
import { swrKeys } from "@/lib/backoffice/swr-keys"
import { createApiDataSource } from "@/routes/dev-backoffice-karyawan/-api-data"
import type {
  AccessClient,
  KaryawanDataSource,
  KaryawanSnapshot,
  MutationFailure,
  MutationResult,
} from "@/routes/dev-backoffice-karyawan/-data"
import { KaryawanWorkspaceShell } from "@/routes/dev-backoffice-karyawan/-workspace"

/** The cache key is scoped by role: the server returns a different roster. */
function rosterKey(viewerRole: "owner" | "supervisor") {
  return `${swrKeys.karyawan()}:${viewerRole}`
}

function isFailure(value: unknown): value is MutationFailure {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { ok?: unknown }).ok === false
  )
}

/**
 * Production data source with a read-through cache. `load` serves the cached
 * roster and revalidates in the background; every mutation drops the cache so
 * the workspace's own refresh reads fresh data.
 */
export function createCachedKaryawanSource(
  viewerRole: "owner" | "supervisor"
): KaryawanDataSource {
  const base = createApiDataSource()
  const key = rosterKey(viewerRole)

  // A synchronous seed lets a revisited page render instantly, no skeleton.
  const bootstrap = (): MutationResult<KaryawanSnapshot> | null => {
    const cached = getCachedSnapshot<KaryawanSnapshot>(key)
    return cached.data ? { ok: true, body: cached.data } : null
  }

  async function load(
    options: { force?: boolean } = {}
  ): Promise<MutationResult<KaryawanSnapshot>> {
    try {
      const snapshot = await revalidate(
        key,
        async () => {
          const result = await base.load()
          if (!result.ok) throw result
          return result.body
        },
        { force: options.force }
      )
      return { ok: true, body: snapshot }
    } catch (caught) {
      if (isFailure(caught)) return caught
      throw caught
    }
  }

  /** Keep the cache honest: drop it after a successful mutation. A rename
   * also invalidates the Hari ini / Rekap boards, which cache employee names. */
  function invalidating<T>(call: () => Promise<T>): Promise<T> {
    return call().then((result) => {
      if (!isFailure(result)) {
        invalidate(key)
        invalidatePrefix("hari-ini:board:")
        invalidatePrefix("rekap:report:")
      }
      return result
    })
  }

  function wrapClient(client: AccessClient): AccessClient {
    const wrapped: Partial<AccessClient> = {}
    for (const name of Object.keys(client) as (keyof AccessClient)[]) {
      const method = client[name] as (...args: unknown[]) => Promise<unknown>
      wrapped[name] = ((...args: unknown[]) =>
        invalidating(() => method(...args))) as never
    }
    return wrapped as AccessClient
  }

  return {
    ...base,
    bootstrap,
    load,
    backgroundRevalidate: (deliver) => {
      void load().then(deliver)
    },
    createEmployee: (input) => invalidating(() => base.createEmployee(input)),
    updateProfile: (employee, draft) =>
      invalidating(() => base.updateProfile(employee, draft)),
    reissueInvitation: (employee, email) =>
      invalidating(() => base.reissueInvitation(employee, email)),
    deleteProfile: (employee) =>
      invalidating(() => base.deleteProfile(employee)),
    deleteIdentity: (employee, confirmName) =>
      invalidating(() => base.deleteIdentity(employee, confirmName)),
    archiveProfile: (employee) =>
      invalidating(() => base.archiveProfile(employee)),
    restoreProfile: (employee) =>
      invalidating(() => base.restoreProfile(employee)),
    accessClient: (employee) => wrapClient(base.accessClient(employee)),
  }
}

/**
 * Karyawan (production). It renders the same workspace the DEV preview uses,
 * but reads the real `/management/access`, `/management/employees` and
 * `/management/organization` endpoints through the shared SWR cache. The 403
 * the shell already gates on is re-checked here: a Supervisor without the
 * email-link scope sees the inline "no access" state rather than a redirect.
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
  const isOwner = session.roles.includes("owner")
  const viewerRole = isOwner ? "owner" : "supervisor"
  const dataSource = useMemo(
    () => createCachedKaryawanSource(viewerRole),
    [viewerRole]
  )

  return (
    <KaryawanWorkspaceShell
      dataSource={dataSource}
      embedded
      selfMembershipId={session.auth.active_membership?.id}
      viewerRole={viewerRole}
    />
  )
}
