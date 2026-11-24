import { createFileRoute, notFound } from "@tanstack/react-router"
import { type ComponentType, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  installOfflineBackofficeApi,
  type OfflinePreviewMode,
} from "@/lib/offline-backoffice-api"
import { Route as ReportsRoute } from "./reports.index"

/**
 * Offline review surface for the management UI. DEV only.
 *
 * Renders the real reports overview component against sample data, so the
 * shell, sidebar, metric cards, chart and states can be reviewed without an
 * API or a signed-in session. Sample data is labelled as such on the strip.
 */

const ReportsPage = ReportsRoute.options.component as ComponentType

const MODES: Array<{ value: OfflinePreviewMode; label: string }> = [
  { value: "filled", label: "Terisi" },
  { value: "empty", label: "Kosong" },
  { value: "loading", label: "Memuat" },
  { value: "failed", label: "Gagal" },
]

function OfflineBackofficePreview() {
  const [mode, setMode] = useState<OfflinePreviewMode>("filled")
  const modeRef = useRef(mode)
  modeRef.current = mode
  const [release] = useState(() =>
    installOfflineBackofficeApi(() => modeRef.current)
  )

  useEffect(() => release, [release])

  return (
    <>
      <ReportsPage key={mode} />
      <div
        aria-label="Pratinjau offline"
        className="fixed bottom-24 end-4 z-50 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-3 shadow-sm md:bottom-4"
        role="region"
      >
        <p className="text-label font-semibold">Pratinjau offline</p>
        <p className="text-caption text-muted-foreground">
          Komponen asli dengan data contoh. Tidak ada permintaan ke API.
        </p>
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
    </>
  )
}

export const Route = createFileRoute("/dev-backoffice-preview")({
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({
    meta: [{ title: "Pratinjau offline backoffice | HadirinAja" }],
  }),
  component: OfflineBackofficePreview,
})
