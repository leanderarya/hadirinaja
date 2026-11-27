import { createFileRoute, notFound } from "@tanstack/react-router"
import { BackofficePreviewShell } from "@/components/backoffice/backoffice-preview-shell"
import {
  DEV_STATES,
  DevStatePopover,
  devStateOptions,
  useDevState,
} from "@/components/backoffice/dev-state-popover"
import { TENANT } from "./dev-backoffice-karyawan/-fixture"
import type { Simulation } from "./dev-backoffice-karyawan/-types"
import { KaryawanWorkspace } from "./dev-backoffice-karyawan/-workspace"

function KaryawanPreviewPage() {
  const [simulation, changeSimulation] = useDevState<Simulation>(
    DEV_STATES,
    "berisi"
  )
  return (
    <BackofficePreviewShell
      activeRoute="karyawan"
      devControls={
        <DevStatePopover
          id="karyawan-simulation"
          onChange={changeSimulation}
          options={devStateOptions(DEV_STATES)}
          value={simulation}
        ></DevStatePopover>
      }
      organization={TENANT.name}
    >
      <KaryawanWorkspace
        onRetry={() => changeSimulation("berisi")}
        simulation={simulation}
      />
    </BackofficePreviewShell>
  )
}

// Offline DEV preview: Tim + Akses merged into one Karyawan workspace. Fixture data only.
export const Route = createFileRoute("/dev-backoffice-karyawan")({
  // URL-driven fixture state is read on the client; skip SSR to avoid hydration mismatches.
  ssr: false,
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({ meta: [{ title: "Pratinjau Karyawan | HadirinAja" }] }),
  component: KaryawanPreviewPage,
})
