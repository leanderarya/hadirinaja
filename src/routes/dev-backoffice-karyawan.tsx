import { createFileRoute, notFound } from "@tanstack/react-router"
import { useMemo } from "react"
import { BackofficePreviewShell } from "@/components/backoffice/backoffice-preview-shell"
import {
  DEV_STATE_LABELS,
  DEV_STATES,
  DevStatePopover,
  useDevState,
} from "@/components/backoffice/dev-state-popover"
import {
  CURRENT_MEMBERSHIP_ID,
  NOW,
  TENANT,
} from "./dev-backoffice-karyawan/-fixture"
import { createPreviewDataSource } from "./dev-backoffice-karyawan/-preview-data"
import type { Simulation } from "./dev-backoffice-karyawan/-types"
import { KaryawanWorkspaceShell } from "./dev-backoffice-karyawan/-workspace"

const KARYAWAN_STATES = [...DEV_STATES, "identity-blocked"] as const
const KARYAWAN_STATE_OPTIONS = KARYAWAN_STATES.map((id) => ({
  id,
  label:
    id === "identity-blocked"
      ? "Akun tertaut perlu dicabut"
      : DEV_STATE_LABELS[id],
}))

function KaryawanPreviewPage() {
  const [simulation, changeSimulation] = useDevState<Simulation>(
    KARYAWAN_STATES,
    "berisi"
  )
  const dataSource = useMemo(
    () => createPreviewDataSource({ latencyMs: 0, now: NOW, simulation }),
    [simulation]
  )
  return (
    <BackofficePreviewShell
      activeRoute="karyawan"
      devControls={
        <DevStatePopover
          id="karyawan-simulation"
          onChange={changeSimulation}
          options={KARYAWAN_STATE_OPTIONS}
          value={simulation}
        ></DevStatePopover>
      }
      organization={TENANT.name}
    >
      <KaryawanWorkspaceShell
        dataSource={dataSource}
        selfMembershipId={CURRENT_MEMBERSHIP_ID}
        viewerRole={simulation === "tidak-berwenang" ? "supervisor" : "owner"}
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
