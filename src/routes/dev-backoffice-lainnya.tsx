import { createFileRoute, notFound } from "@tanstack/react-router"
import { useSyncExternalStore } from "react"
import { BackofficePreviewShell } from "@/components/backoffice/backoffice-preview-shell"
import {
  DEV_STATES,
  DevStatePopover,
  devStateOptions,
  useDevState,
} from "@/components/backoffice/dev-state-popover"
import { PageHeader } from "@/components/backoffice/page-header"
import {
  getActivityEvents,
  subscribe as subscribePreviewStore,
} from "@/components/backoffice/preview-store"
import {
  previewEntries,
  previewScopeCaption,
  previewSupervisorEntries,
} from "./dev-backoffice-lainnya/-data"
import { ROLE_SUMMARY } from "./dev-backoffice-lainnya/-fixture"
import type { Simulation } from "./dev-backoffice-lainnya/-types"
import { LainnyaWorkspace } from "./dev-backoffice-lainnya/-workspace"

function LainnyaPreviewPage() {
  const [simulation, changeSimulation] = useDevState<Simulation>(
    DEV_STATES,
    "berisi"
  )
  // Re-render when shared preview-store activity (email links, corrections)
  // changes, so the preview keeps mirroring the other DEV pages.
  useSyncExternalStore(
    subscribePreviewStore,
    getActivityEvents,
    getActivityEvents
  )

  const readOnly = simulation === "tidak-berwenang"
  const empty = simulation === "kosong"
  const all = readOnly ? previewSupervisorEntries() : previewEntries()
  const entries = empty ? [] : all

  return (
    <BackofficePreviewShell
      activeRoute="lainnya"
      devControls={
        <DevStatePopover
          id="lainnya-simulation"
          onChange={changeSimulation}
          options={devStateOptions(DEV_STATES)}
          value={simulation}
        />
      }
      organization="Organisasi Contoh"
    >
      <main className="flex min-h-0 w-full max-w-[1440px] flex-1 flex-col gap-5 overflow-hidden p-5">
        <PageHeader
          className="shrink-0 md:min-h-8 md:items-center"
          title="Lainnya"
        />
        <LainnyaWorkspace
          activityCount={
            simulation === "memuat" || simulation === "gagal"
              ? null
              : entries.length
          }
          entries={entries}
          onCloseDetail={() => undefined}
          onOpenDetail={async (entry) => ({ ...entry, details: null })}
          onRetry={() => changeSimulation("berisi")}
          readOnly={readOnly}
          roleSummary={ROLE_SUMMARY}
          scopeCaption={readOnly ? previewScopeCaption() : null}
          simulation={simulation}
        />
      </main>
    </BackofficePreviewShell>
  )
}

// Offline DEV preview: activity history, unused schedules, and access summary.
// Fixture data only.
export const Route = createFileRoute("/dev-backoffice-lainnya")({
  // URL-driven fixture state is read on the client; skip SSR to avoid hydration mismatches.
  ssr: false,
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({ meta: [{ title: "Pratinjau Lainnya | HadirinAja" }] }),
  component: LainnyaPreviewPage,
})
