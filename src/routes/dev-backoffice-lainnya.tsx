import { createFileRoute, notFound } from "@tanstack/react-router"
import { useState } from "react"
import { BackofficePreviewShell } from "@/components/backoffice/backoffice-preview-shell"
import { Badge } from "@/components/ui/badge"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { ORGANIZATION } from "./dev-backoffice-lainnya/-fixture"
import type { Simulation } from "./dev-backoffice-lainnya/-types"
import { LainnyaWorkspace } from "./dev-backoffice-lainnya/-workspace"

const SIMULATIONS: { id: Simulation; label: string }[] = [
  { id: "berisi", label: "Berisi" },
  { id: "memuat", label: "Memuat" },
  { id: "kosong", label: "Kosong" },
  { id: "gagal", label: "Gagal" },
  { id: "tidak-berwenang", label: "Tidak berwenang (Supervisor)" },
]

function readSimulation(): Simulation {
  if (typeof window === "undefined") return "berisi"
  const value = new URLSearchParams(window.location.search).get("state")
  return SIMULATIONS.some(({ id }) => id === value)
    ? (value as Simulation)
    : "berisi"
}

function LainnyaPreviewPage() {
  const [simulation, setSimulation] = useState<Simulation>(readSimulation)

  function changeSimulation(next: Simulation) {
    setSimulation(next)
    const url = new URL(window.location.href)
    if (next === "berisi") url.searchParams.delete("state")
    else url.searchParams.set("state", next)
    window.history.replaceState({}, "", url)
  }

  return (
    <BackofficePreviewShell
      activeRoute="lainnya"
      devControls={
        <Popover>
          <PopoverTrigger
            render={
              <button
                aria-label="Pratinjau DEV, atur keadaan"
                className="rounded-sm focus-visible:outline-2 focus-visible:outline-primary"
                type="button"
              />
            }
          >
            <Badge variant="outline">Pratinjau DEV</Badge>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            className="w-64 gap-3"
            data-lainnya-motion=""
          >
            <PopoverHeader>
              <PopoverTitle className="text-label">Pratinjau DEV</PopoverTitle>
              <PopoverDescription className="text-caption">
                Data contoh offline. Tidak ada data produksi.
              </PopoverDescription>
            </PopoverHeader>
            <label className="flex flex-col gap-1" htmlFor="lainnya-simulation">
              <span className="text-caption">Keadaan halaman</span>
              <NativeSelect
                className="w-full"
                id="lainnya-simulation"
                onChange={(event) =>
                  changeSimulation(event.target.value as Simulation)
                }
                value={simulation}
              >
                {SIMULATIONS.map(({ id, label }) => (
                  <NativeSelectOption key={id} value={id}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
          </PopoverContent>
        </Popover>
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
