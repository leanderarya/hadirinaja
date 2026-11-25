import { useCallback, useState } from "react"
import { PageHeader } from "@/components/backoffice/page-header"
import {
  BackofficeToast,
  useBackofficeToast,
} from "@/components/backoffice/toast"
import { ActivityPanel } from "./-activity"
import { EntryCards } from "./-entries"
import {
  ACTIVITY,
  activeKioskCount,
  KIOSKS,
  kioskStatus,
  NOW,
  OUTLETS,
  SUPERVISOR_OUTLET_IDS,
} from "./-fixture"
import { KioskPanel } from "./-kiosk"
import type { KioskDevice, Simulation, Tab } from "./-types"

export function readTab(): Tab {
  if (typeof window === "undefined") return "kiosk"
  return new URLSearchParams(window.location.search).get("tab") === "riwayat"
    ? "riwayat"
    : "kiosk"
}

function writeTab(tab: Tab) {
  const url = new URL(window.location.href)
  if (tab === "kiosk") url.searchParams.delete("tab")
  else url.searchParams.set("tab", tab)
  window.history.replaceState({}, "", url)
}

function kioskCaption(devices: KioskDevice[]) {
  if (devices.length === 0) return "Belum ada kiosk"
  const expired = devices.filter((d) => kioskStatus(d) === "expired").length
  const revoked = devices.filter((d) => kioskStatus(d) === "revoked").length
  const parts = [
    expired > 0 && `${expired} perlu diperbarui`,
    revoked > 0 && `${revoked} dicabut`,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(" · ") : "Semua aktif"
}

export function LainnyaWorkspace({
  simulation,
  onRetry,
}: {
  simulation: Simulation
  onRetry: () => void
}) {
  const readOnly = simulation === "tidak-berwenang"
  const empty = simulation === "kosong"
  const [tab, setTab] = useState<Tab>(readTab)
  const [devices, setDevices] = useState<KioskDevice[]>(empty ? [] : KIOSKS)
  const { toast, show, dismiss, hold } = useBackofficeToast()

  const select = useCallback((next: Tab) => {
    setTab(next)
    writeTab(next)
  }, [])

  const activity = empty
    ? []
    : readOnly
      ? ACTIVITY.filter(
          (entry) =>
            entry.outlet_id !== null &&
            SUPERVISOR_OUTLET_IDS.includes(entry.outlet_id)
        )
      : ACTIVITY
  const scopeCaption = readOnly
    ? `Outlet yang dapat Anda akses: ${OUTLETS.filter(({ id }) =>
        SUPERVISOR_OUTLET_IDS.includes(id)
      )
        .map(({ name }) => name)
        .join(", ")} · hanya baca`
    : null
  const known = simulation !== "memuat" && simulation !== "gagal"

  function revoke(device: KioskDevice, _reason: string) {
    // The real API takes no reason (ManagementController::revokeKiosk); see ia-proposal.md.
    setDevices((current) =>
      current.map((item) =>
        item.id === device.id
          ? { ...item, revoked_at: NOW.toISOString() }
          : item
      )
    )
    show(`Akses ${device.name} dicabut`)
  }

  return (
    <main className="flex min-h-0 w-full max-w-[1440px] flex-1 flex-col gap-5 overflow-hidden p-5">
      <PageHeader
        className="shrink-0 md:min-h-8 md:items-center"
        title="Lainnya"
      />

      <EntryCards
        activeKiosks={known ? activeKioskCount(devices) : null}
        activityCount={known ? activity.length : null}
        inactiveKiosks={known ? kioskCaption(devices) : ""}
        loading={simulation === "memuat"}
        onSelect={select}
        readOnly={readOnly}
        tab={tab}
      />

      <section
        aria-labelledby="lainnya-panel-title"
        className="min-h-0 flex-1"
        id="lainnya-panel"
      >
        {tab === "kiosk" ? (
          <KioskPanel
            devices={devices}
            onIssued={(name, renewal) =>
              show(
                renewal
                  ? `Kode pembaruan untuk ${name} dibuat`
                  : `Kode untuk ${name} dibuat · kiosk muncul setelah dipasangkan`
              )
            }
            onRetry={onRetry}
            onRevoke={revoke}
            simulation={simulation}
          />
        ) : (
          <ActivityPanel
            entries={activity}
            onRetry={onRetry}
            scopeCaption={scopeCaption}
            simulation={simulation}
          />
        )}
      </section>

      <BackofficeToast onDismiss={dismiss} onHold={hold} toast={toast} />
    </main>
  )
}
