import { createFileRoute, notFound } from "@tanstack/react-router"
import { type ComponentType, useEffect, useRef, useState } from "react"
import {
  SchedulingActionsMenu,
  SchedulingToolbar,
} from "@/components/scheduling-toolbar"
import { Button } from "@/components/ui/button"
import {
  installOfflineBackofficeApi,
  type OfflinePreviewMode,
} from "@/lib/offline-backoffice-api"
import { WeeklyPlanner } from "./-weekly-planner"

const MODES: Array<{ value: OfflinePreviewMode; label: string }> = [
  { value: "filled", label: "Terisi" },
  { value: "empty", label: "Kosong" },
  { value: "loading", label: "Memuat" },
  { value: "failed", label: "Gagal" },
]

function SchedulingPreview() {
  const [mode, setMode] = useState<OfflinePreviewMode>("filled")
  const [toolbarLayout, setToolbarLayout] = useState<"header" | "strip">(
    "header"
  )
  const [weekStart, setWeekStart] = useState("2026-11-23")
  const [outletId, setOutletId] = useState("901")
  const [businessUnitId, setBusinessUnitId] = useState("31")
  const [selectedAction, setSelectedAction] = useState("")
  const modeRef = useRef(mode)
  modeRef.current = mode
  const [release] = useState(() =>
    installOfflineBackofficeApi(() => modeRef.current)
  )
  useEffect(() => release, [release])

  const Planner = WeeklyPlanner as ComponentType<{
    outletId: number
    outletName: string
    weekStart: string
    templates: never[]
    isOwner: boolean
    onBusyChange: (busy: boolean) => void
    onPublished: () => void
  }>
  return (
    <main className="mx-auto flex min-w-0 max-w-5xl flex-col gap-6 p-4 pb-32 md:p-8">
      <header>
        <h1 className="text-title">Jadwal · Outlet Contoh</h1>
      </header>
      <SchedulingToolbar
        weekStart={weekStart}
        outletId={outletId}
        outlets={[{ id: 901, name: "Outlet Contoh" }]}
        units={[{ id: 31, name: "Operasional" }]}
        businessUnitId={businessUnitId}
        onBusinessUnitChange={setBusinessUnitId}
        layout={toolbarLayout}
        onWeekChange={setWeekStart}
        onOutletChange={setOutletId}
        actions={
          <SchedulingActionsMenu
            isOwner
            onManageAssignments={() => setSelectedAction("Kelola penugasan")}
            onViewExceptions={() => setSelectedAction("Lihat pengecualian")}
            onAddShift={() => setSelectedAction("Tambah shift")}
          />
        }
      />
      <p aria-live="polite" className="text-caption">
        {selectedAction}
      </p>
      <Planner
        key={`${mode}:${outletId}:${weekStart}`}
        outletId={Number(outletId)}
        outletName="Outlet Contoh"
        weekStart={weekStart}
        templates={[]}
        isOwner
        onBusyChange={() => {}}
        onPublished={() => {}}
      />
      <div
        aria-label="Pratinjau offline"
        className="fixed top-4 end-4 z-50 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-3 shadow-sm"
        role="region"
      >
        <p className="text-label font-semibold">Pratinjau offline</p>
        <p className="text-caption text-muted-foreground">
          Komponen asli dengan data contoh. Tidak ada permintaan ke API.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            aria-label="Versi toolbar A"
            aria-pressed={toolbarLayout === "header"}
            onClick={() => setToolbarLayout("header")}
            size="sm"
            variant={toolbarLayout === "header" ? "default" : "outline"}
          >
            Toolbar A
          </Button>
          <Button
            aria-label="Versi toolbar B"
            aria-pressed={toolbarLayout === "strip"}
            onClick={() => setToolbarLayout("strip")}
            size="sm"
            variant={toolbarLayout === "strip" ? "default" : "outline"}
          >
            Toolbar B
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {MODES.map((option) => (
            <Button
              aria-pressed={mode === option.value}
              key={option.value}
              onClick={() => setMode(option.value)}
              size="sm"
              variant={mode === option.value ? "default" : "outline"}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </div>
    </main>
  )
}

export const Route = createFileRoute("/dev-scheduling-preview")({
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({
    meta: [{ title: "Pratinjau offline jadwal | HadirinAja" }],
  }),
  component: SchedulingPreview,
})
