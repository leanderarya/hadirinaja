import { createFileRoute, notFound } from "@tanstack/react-router"
import { BackofficePreviewShell } from "@/components/backoffice/backoffice-preview-shell"
import {
  DEV_STATES,
  DevStatePopover,
  devStateOptions,
  useDevState,
} from "@/components/backoffice/dev-state-popover"
import { ORGANIZATION } from "./dev-backoffice-outlet/-fixture"
import type { Simulation } from "./dev-backoffice-outlet/-types"
import { OutletWorkspace } from "./dev-backoffice-outlet/-workspace"

function OutletPreviewPage() {
  const [simulation, changeSimulation] = useDevState<Simulation>(
    DEV_STATES,
    "berisi"
  )

  return (
    <BackofficePreviewShell
      activeRoute="outlet"
      devControls={
        <DevStatePopover
          id="outlet-simulation"
          onChange={changeSimulation}
          options={devStateOptions(DEV_STATES)}
          value={simulation}
        />
      }
      organization={ORGANIZATION.name}
    >
      <OutletWorkspace
        key={simulation}
        onRetry={() => changeSimulation("berisi")}
        simulation={simulation}
      />
    </BackofficePreviewShell>
  )
}

// Offline DEV preview: Outlet + attendance rules in one place. Fixture data only.
export const Route = createFileRoute("/dev-backoffice-outlet")({
  // URL-driven fixture state is read on the client; skip SSR to avoid hydration mismatches.
  ssr: false,
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({ meta: [{ title: "Pratinjau Outlet | HadirinAja" }] }),
  component: OutletPreviewPage,
})
