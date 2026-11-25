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
import { ORGANIZATION } from "./dev-backoffice-outlet/-fixture"
import type { Simulation } from "./dev-backoffice-outlet/-types"
import { OutletWorkspace } from "./dev-backoffice-outlet/-workspace"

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

function OutletPreviewPage() {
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
      activeRoute="outlet"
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
          <PopoverContent align="end" className="w-64 gap-3">
            <PopoverHeader>
              <PopoverTitle className="text-label">Pratinjau DEV</PopoverTitle>
              <PopoverDescription className="text-caption">
                Data contoh offline. Tidak ada data produksi.
              </PopoverDescription>
            </PopoverHeader>
            <label className="flex flex-col gap-1" htmlFor="outlet-simulation">
              <span className="text-caption">Keadaan halaman</span>
              <NativeSelect
                className="w-full"
                id="outlet-simulation"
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
