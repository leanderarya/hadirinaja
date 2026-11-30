import { ShieldAlert } from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"

import {
  BackofficePage,
  useBackofficePageSession,
} from "@/components/backoffice/backoffice-page"
import {
  getSessionSnapshot,
  revalidateBackofficeSession,
  updateActiveOrganizationName,
} from "@/components/backoffice/backoffice-session-store"
import { EmptyState } from "@/components/backoffice/empty-state"
import {
  BackofficeToast,
  useBackofficeToast,
} from "@/components/backoffice/toast"
import { ApiError, apiRequest } from "@/lib/api"
import { createLainnyaApiSource } from "@/lib/backoffice/lainnya-api"
import {
  getCachedSnapshot,
  isError,
  revalidate,
} from "@/lib/backoffice/swr-cache"
import { swrKeys } from "@/lib/backoffice/swr-keys"
import type {
  ActivityDetailEntry,
  AuditEntry,
  LainnyaData,
  RoleSummary,
  Simulation,
} from "@/routes/dev-backoffice-lainnya/-types"
import { LainnyaWorkspace } from "@/routes/dev-backoffice-lainnya/-workspace"
import { KioskSheet } from "./-kiosk"
import { RenameOrganizationDialog } from "./-rename-organization-dialog"

const EMPTY_ROLES: RoleSummary = { owner: 0, supervisor: 0, employee: 0 }

/**
 * Lainnya. T6 replaces `LainnyaPageBody` with the activity and link entries.
 */
export function LainnyaPage() {
  return (
    <BackofficePage activeRoute="lainnya" title="Lainnya">
      <LainnyaPageBody />
    </BackofficePage>
  )
}

export function LainnyaPageBody() {
  const session = useBackofficePageSession()
  const source = useMemo(
    () => createLainnyaApiSource(session.auth),
    [session.auth]
  )
  const { toast, show, dismiss, hold } = useBackofficeToast()

  const [status, setStatus] = useState<
    "loading" | "ready" | "error" | "forbidden"
  >(() =>
    getCachedSnapshot<LainnyaData>(swrKeys.lainnya()).data ? "ready" : "loading"
  )
  const [data, setData] = useState<LainnyaData | null>(
    () => getCachedSnapshot<LainnyaData>(swrKeys.lainnya()).data ?? null
  )
  const [error, setError] = useState("")

  const [renameOpen, setRenameOpen] = useState(false)
  const [kioskOpen, setKioskOpen] = useState(false)
  const [kioskLoading, setKioskLoading] = useState(false)
  const [kioskError, setKioskError] = useState("")
  const [pairing, setPairing] = useState<{
    code: string
    expiresAt: string
  } | null>(null)

  const load = useCallback(
    async (options: { force?: boolean } = {}) => {
      // A fresh read replaces the seeded skeleton only when nothing is cached.
      if (!getCachedSnapshot<LainnyaData>(swrKeys.lainnya()).data)
        setStatus("loading")
      setError("")
      try {
        const next = await revalidate(swrKeys.lainnya(), () => source.load(), {
          force: options.force,
        })
        setData(next)
        setStatus("ready")
      } catch (caught) {
        if (!isError(caught)) return
        if (caught instanceof ApiError && caught.status === 403) {
          setStatus("forbidden")
          return
        }
        setStatus("error")
        setError(
          caught instanceof ApiError
            ? caught.message
            : "Lainnya belum dapat dimuat. Periksa koneksi, lalu coba lagi."
        )
      }
    },
    [source]
  )

  useEffect(() => {
    void load()
  }, [load])

  const reloadKiosks = useCallback(async () => {
    setKioskLoading(true)
    setKioskError("")
    try {
      const kiosks = await source.listKiosks()
      setData((current) => (current ? { ...current, kiosks } : current))
    } catch (caught) {
      setKioskError(
        caught instanceof ApiError
          ? caught.message
          : "Perangkat kiosk belum dapat dimuat."
      )
    } finally {
      setKioskLoading(false)
    }
  }, [source])

  function openKiosk() {
    setKioskOpen(true)
    void reloadKiosks()
  }

  async function openDetail(
    entry: AuditEntry
  ): Promise<ActivityDetailEntry | null> {
    try {
      return await source.loadDetail(entry)
    } catch (caught) {
      show(
        caught instanceof ApiError
          ? caught.message
          : "Rincian aktivitas belum dapat dimuat."
      )
      return null
    }
  }

  async function pairKiosk(input: { outletId: number; name: string }) {
    const result = await source.issuePairingCode(input)
    setPairing(result)
    show("Kode pemasangan kiosk dibuat. Masukkan pada perangkat sebelum habis.")
  }

  async function revokeKiosk(id: number) {
    await source.revokeKiosk(id)
    const kiosks = await source.listKiosks()
    setData((current) => (current ? { ...current, kiosks } : current))
    show("Akses perangkat kiosk dicabut.")
  }

  async function renameOrganization(name: string) {
    try {
      await apiRequest<{ tenant: { id: number; name: string } }>(
        "/management/organization",
        { method: "PUT", body: { name } }
      )
      updateActiveOrganizationName(name)
      show("Nama organisasi diperbarui.")
    } catch (caught) {
      if (caught instanceof ApiError && caught.status < 500) throw caught

      const latest = await revalidateBackofficeSession({ force: true })
      const latestSnapshot = getSessionSnapshot()
      const latestName =
        latest.state.status === "ready"
          ? latest.state.session.tenantName
          : latestSnapshot.state.status === "ready"
            ? latestSnapshot.state.session.tenantName
            : ""
      if (latestName === name) {
        updateActiveOrganizationName(name)
        show("Nama organisasi diperbarui.")
        return
      }
      throw new Error(
        `Hasil perubahan belum pasti. Nama organisasi saat ini: ${latestName || "belum dapat dimuat"}. Muat ulang sesi sebelum mencoba lagi.`
      )
    }
  }

  const simulation: Simulation =
    status === "loading"
      ? "memuat"
      : status === "error"
        ? "gagal"
        : data?.entries.length === 0
          ? "kosong"
          : "berisi"

  const readOnly = data?.readOnly ?? !session.roles.includes("owner")
  const roleSummary = data?.roleSummary ?? EMPTY_ROLES
  const kiosk = data?.kioskEnabled
    ? {
        enabled: true,
        canManage: !readOnly,
        deviceCount: data.kiosks.length,
        onOpen: readOnly ? undefined : openKiosk,
      }
    : {
        enabled: false,
        canManage: false,
        deviceCount: 0,
      }

  return (
    <>
      {status === "forbidden" ? (
        <section
          aria-label="Lainnya"
          className="flex min-h-0 flex-1 items-center justify-center rounded-[var(--radius-card)] border border-border bg-card p-6"
        >
          <EmptyState
            icon={ShieldAlert}
            title="Anda tidak punya akses ke bagian ini."
          />
        </section>
      ) : (
        <LainnyaWorkspace
          accessHref="/karyawan"
          activityCount={data ? data.activityCount : null}
          entries={data?.entries ?? []}
          kiosk={kiosk}
          onCloseDetail={() => undefined}
          onOpenDetail={openDetail}
          onRetry={() => void load({ force: true })}
          onRenameOrganization={
            session.roles.includes("owner")
              ? () => setRenameOpen(true)
              : undefined
          }
          organizationName={session.tenantName}
          readOnly={readOnly}
          roleSummary={roleSummary}
          scheduleMode="text"
          scopeCaption={data?.scopeCaption ?? null}
          simulation={simulation}
        />
      )}

      {status === "error" ? (
        <p className="sr-only" role="alert">
          {error}
        </p>
      ) : null}

      <RenameOrganizationDialog
        name={session.tenantName}
        onOpenChange={setRenameOpen}
        onSave={renameOrganization}
        open={renameOpen}
      />

      <KioskSheet
        devices={data?.kiosks ?? []}
        loadError={kioskError}
        loading={kioskLoading}
        onOpenChange={(open) => {
          setKioskOpen(open)
          if (!open) setPairing(null)
        }}
        onPair={pairKiosk}
        onReload={reloadKiosks}
        onRevoke={revokeKiosk}
        open={kioskOpen}
        outlets={data?.outlets ?? []}
        pairing={pairing}
      />

      <BackofficeToast onDismiss={dismiss} onHold={hold} toast={toast} />
    </>
  )
}
