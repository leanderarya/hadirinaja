import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { BackofficeToastAction } from "@/components/backoffice/toast"
import {
  failureText,
  type KaryawanDataSource,
  type KaryawanSnapshot,
} from "./-data"
import { EMPTY_SNAPSHOT, effectiveStatus } from "./-fixture"
import {
  filterRosterRows,
  scopeEmployees,
  summarizeRoster,
} from "./-roster-view"
import type { Employee, KpiSummary } from "./-types"
import { readUrlState, type UrlState, writeUrlState } from "./-workspace-url"

export function useRoster({
  dataSource,
  forbidden,
  onToast,
  viewerRole,
}: {
  dataSource: KaryawanDataSource
  forbidden: boolean
  onToast: (message: string, action?: BackofficeToastAction) => void
  viewerRole: "owner" | "supervisor"
}) {
  const bootstrap = useRef(dataSource.bootstrap?.() ?? null)
  const boot = bootstrap.current
  const [status, setStatus] = useState<
    "loading" | "ready" | "error" | "forbidden"
  >(
    boot
      ? boot.ok
        ? "ready"
        : boot.status === 403
          ? "forbidden"
          : "error"
      : "loading"
  )
  const [loadError, setLoadError] = useState(
    boot && !boot.ok ? failureText(boot) : ""
  )
  const [snapshot, setSnapshot] = useState<KaryawanSnapshot>(
    boot?.ok ? boot.body : EMPTY_SNAPSHOT
  )
  const [url, setUrlState] = useState<UrlState>(() => readUrlState())
  const [archivedMode, setArchivedMode] = useState(false)
  const [archivedEmployees, setArchivedEmployees] = useState<Employee[]>([])
  const ticket = useRef(0)
  /**
   * The API returns a one-time activation token only in the mutation response,
   * never in GET /access, so every refetch wipes it from the snapshot. Tokens
   * issued while this page is open live here and are merged back after each
   * load while the account stays invited; they never touch storage or the URL.
   */
  const issuedTokens = useRef(
    new Map<string, { token: string; issuedAt: number }>()
  )

  const rememberToken = useCallback((employeeId: string, token: string) => {
    issuedTokens.current.set(employeeId, { token, issuedAt: Date.now() })
  }, [])

  /** Re-attach session-issued tokens after a refetch replaces the roster. */
  const applySnapshot = useCallback(
    (body: KaryawanSnapshot): KaryawanSnapshot => {
      if (!issuedTokens.current.size) return body
      return {
        ...body,
        employees: body.employees.map((employee) => {
          const issued = issuedTokens.current.get(employee.id)
          if (!issued) return employee
          if (effectiveStatus(employee) !== "invited") {
            // Accepted, cancelled, revoked or expired: the token is dead.
            issuedTokens.current.delete(employee.id)
            return employee
          }
          return employee.activationToken
            ? employee
            : { ...employee, activationToken: issued.token }
        }),
      }
    },
    []
  )

  const load = useCallback(
    (options: { force?: boolean } = {}) => {
      const current = ++ticket.current
      // The preview answers synchronously; keep its retry instant like before.
      // A forced reload (Muat ulang) must reach the server, so it skips the seed.
      const sync = options.force ? null : dataSource.bootstrap?.()
      if (sync) {
        if (sync.ok) {
          setSnapshot(applySnapshot(sync.body))
          setStatus("ready")
          setLoadError("")
        } else {
          setLoadError(failureText(sync))
          setStatus("error")
        }
        return
      }
      setStatus("loading")
      setLoadError("")
      void dataSource.load(options).then((result) => {
        if (ticket.current !== current) return
        if (!result.ok) {
          // A 403 keeps the page and shows the inline "no access" state.
          if (result.status === 403) {
            setStatus("forbidden")
            return
          }
          setLoadError(failureText(result))
          setStatus("error")
          return
        }
        setSnapshot(applySnapshot(result.body))
        setStatus("ready")
      })
    },
    [applySnapshot, dataSource]
  )

  // Keep the silent refresh on a ref so the effect does not re-run when the
  // data source hands back a new callback identity.
  const backgroundRevalidate = useRef(dataSource.backgroundRevalidate)
  backgroundRevalidate.current = dataSource.backgroundRevalidate

  useEffect(() => {
    if (forbidden) {
      setStatus("ready")
      setSnapshot(EMPTY_SNAPSHOT)
      return
    }
    // A bootstrap result is already on screen; refresh it silently so a
    // revisited page renders cached data at once but still revalidates.
    if (bootstrap.current) {
      if (bootstrap.current.ok && backgroundRevalidate.current) {
        backgroundRevalidate.current((result) => {
          if (result.ok) setSnapshot(applySnapshot(result.body))
        })
      }
      return
    }
    load()
    return () => {
      ticket.current += 1
    }
  }, [applySnapshot, forbidden, load])

  const urlRef = useRef(url)
  urlRef.current = url
  const setUrl = useCallback((next: Partial<UrlState>, replace = false) => {
    const updated = { ...urlRef.current, ...next }
    urlRef.current = updated
    writeUrlState(updated, replace)
    setUrlState(updated)
  }, [])

  useEffect(() => {
    const onPop = () => {
      urlRef.current = readUrlState()
      setUrlState(urlRef.current)
    }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])

  // The preview store notifies after an email change in another tab.
  useEffect(() => {
    if (!dataSource.subscribe) return
    return dataSource.subscribe(() => {
      if (bootstrap.current?.ok || status === "ready") void load()
    })
  }, [dataSource, load, status])

  const employees = archivedMode ? archivedEmployees : snapshot.employees
  const ready = status === "ready"

  // Production receives an already-scoped roster from the server. The preview
  // models the Supervisor scope locally, so it filters by the fixture outlets.
  const scoped = useMemo(() => {
    const supervisorOutlets = dataSource.capabilities.supervisorOutletIds
    return scopeEmployees(employees, viewerRole, supervisorOutlets)
  }, [dataSource, employees, viewerRole])

  const summary = useMemo<KpiSummary>(
    () => summarizeRoster(scoped, ready),
    [ready, scoped]
  )

  const rows = useMemo(
    () => filterRosterRows(scoped, ready, archivedMode, url),
    [archivedMode, ready, scoped, url]
  )

  /** Refetch the roster after a successful mutation. */
  const refresh = useCallback(async () => {
    const result = await dataSource.load({ force: true })
    if (result.ok) setSnapshot(applySnapshot(result.body))
    return result
  }, [applySnapshot, dataSource])

  /** Muat ulang: always fetch fresh data for the list on screen. */
  function reload() {
    if (archivedMode) {
      void showArchived()
      return
    }
    load({ force: true })
  }

  async function showArchived() {
    const result = await dataSource.loadArchived()
    if (!result.ok) {
      onToast(failureText(result))
      return
    }
    setArchivedEmployees(result.body)
    setArchivedMode(true)
    setUrl({ id: "", outlet: "all", role: "all" })
  }

  function showActive() {
    setArchivedMode(false)
    setUrl({ tab: "active", id: "", outlet: "all", role: "all" })
    load()
  }

  const patch = useCallback((id: string, changes: Partial<Employee>) => {
    setSnapshot((current) => ({
      ...current,
      employees: current.employees.map((employee) =>
        employee.id === id ? { ...employee, ...changes } : employee
      ),
    }))
  }, [])

  return {
    archivedEmployees,
    archivedMode,
    employees,
    load,
    loadError,
    patch,
    ready,
    refresh,
    reload,
    rememberToken,
    rows,
    scoped,
    setArchivedEmployees,
    setArchivedMode,
    setUrl,
    showActive,
    showArchived,
    snapshot,
    status,
    summary,
    url,
  }
}
