import { createFileRoute, notFound } from "@tanstack/react-router"
import { useState } from "react"
import { BackofficePreviewShell } from "@/components/backoffice/backoffice-preview-shell"
import {
  DEV_STATES,
  DevStatePopover,
  devStateOptions,
  useDevState,
} from "@/components/backoffice/dev-state-popover"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { TENANT } from "./dev-backoffice-karyawan/-fixture"
import type { Simulation } from "./dev-backoffice-karyawan/-types"
import {
  KaryawanWorkspace,
  type PendingEmailConfirmationControl,
} from "./dev-backoffice-karyawan/-workspace"

function KaryawanPreviewPage() {
  const [simulation, changeSimulation] = useDevState<Simulation>(
    DEV_STATES,
    "berisi"
  )
  const [usesKiosk, setUsesKiosk] = useState(TENANT.usesKiosk)
  const [pendingEmailConfirmations, setPendingEmailConfirmations] = useState<
    PendingEmailConfirmationControl[]
  >([])
  function updatePendingEmailConfirmation(
    employeeId: string,
    pending: PendingEmailConfirmationControl | null
  ) {
    setPendingEmailConfirmations((current) =>
      pending
        ? [
            ...current.filter(
              (confirmation) => confirmation.employeeId !== employeeId
            ),
            pending,
          ]
        : current.filter(
            (confirmation) => confirmation.employeeId !== employeeId
          )
    )
  }

  return (
    <BackofficePreviewShell
      activeRoute="karyawan"
      devControls={
        <DevStatePopover
          id="karyawan-simulation"
          onChange={changeSimulation}
          options={devStateOptions(DEV_STATES)}
          value={simulation}
        >
          <label className="flex items-center gap-2 text-[12px]">
            <Checkbox checked={usesKiosk} onCheckedChange={setUsesKiosk} />
            Organisasi memakai kiosk
          </label>
          {pendingEmailConfirmations.map((confirmation) => (
            <div
              className="flex flex-col gap-2 border-t border-border pt-3"
              key={confirmation.employeeId}
            >
              <p className="text-caption">
                {confirmation.employeeName}: {confirmation.email}
              </p>
              <Button
                aria-label={`Simulasikan konfirmasi email untuk ${confirmation.employeeName}`}
                onClick={confirmation.onConfirm}
                size="sm"
                type="button"
                variant="outline"
              >
                Simulasikan konfirmasi email
              </Button>
            </div>
          ))}
        </DevStatePopover>
      }
      organization={TENANT.name}
    >
      <KaryawanWorkspace
        onRetry={() => changeSimulation("berisi")}
        onPendingEmailConfirmationChange={updatePendingEmailConfirmation}
        simulation={simulation}
        usesKiosk={usesKiosk}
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
