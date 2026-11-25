import { createFileRoute, notFound } from "@tanstack/react-router"
import { BackofficePreviewShell } from "@/components/backoffice/backoffice-preview-shell"
import {
  DEV_STATES,
  DevStatePopover,
  devStateOptions,
  useDevState,
} from "@/components/backoffice/dev-state-popover"
import { ORGANIZATION } from "./dev-backoffice-lainnya/-fixture"
import type { Simulation } from "./dev-backoffice-lainnya/-types"
import { LainnyaWorkspace } from "./dev-backoffice-lainnya/-workspace"

function LainnyaPreviewPage() {
  const [simulation, changeSimulation] = useDevState<Simulation>(
    DEV_STATES,
    "berisi"
  )

  return (
    <BackofficePreviewShell
      activeRoute="lainnya"
      devControls={
        <DevStatePopover
          contentProps={{ "data-lainnya-motion": "" } as Record<string, string>}
          id="lainnya-simulation"
          onChange={changeSimulation}
          options={devStateOptions(DEV_STATES)}
          value={simulation}
        />
      }
      organization={ORGANIZATION.name}
    >
      <LainnyaWorkspace
        key={simulation}
        onRetry={() => changeSimulation("berisi")}
        simulation={simulation}
      />
    </BackofficePreviewShell>
  )
}

// Offline DEV preview: rarely used features (Kiosk, activity history, unused
// schedules, access summary) in one place. Fixture data only.
export const Route = createFileRoute("/dev-backoffice-lainnya")({
  // URL-driven fixture state is read on the client; skip SSR to avoid hydration mismatches.
  ssr: false,
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({ meta: [{ title: "Pratinjau Lainnya | HadirinAja" }] }),
  component: LainnyaPreviewPage,
})
