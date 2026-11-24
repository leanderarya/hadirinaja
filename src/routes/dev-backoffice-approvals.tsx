import { createFileRoute, notFound } from "@tanstack/react-router"
import { type ComponentType, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  installOfflineBackofficeApi,
  type OfflinePreviewMode,
} from "@/lib/offline-backoffice-api"
import { Route as ApprovalsRoute } from "./approvals"

/**
 * Offline review surface for Persetujuan. DEV only.
 *
 * Renders the real approvals page against read-only sample data. The page's
 * automatic review discovery and every decision are answered locally, so
 * opening this preview never reaches the API or creates records.
 */

const ApprovalsPage = ApprovalsRoute.options.component as ComponentType

const MODES: Array<{ value: OfflinePreviewMode; label: string }> = [
  { value: "filled", label: "Terisi" },
  { value: "empty", label: "Kosong" },
  { value: "loading", label: "Memuat" },
  { value: "failed", label: "Gagal" },
]

function OfflineApprovalsPreview() {
  const [mode, setMode] = useState<OfflinePreviewMode>("filled")
  const modeRef = useRef(mode)
  modeRef.current = mode
  const [release] = useState(() =>
    installOfflineBackofficeApi(() => modeRef.current)
  )

  useEffect(() => release, [release])

  return (
    <>
      <ApprovalsPage key={mode} />
      <div
        aria-label="Pratinjau offline"
        className="fixed bottom-24 end-4 z-50 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-3 shadow-sm md:bottom-4"
        role="region"
      >
        <p className="text-label font-semibold">Pratinjau offline</p>
        <p className="text-caption text-muted-foreground">
          Komponen asli dengan data contoh. Tidak ada permintaan ke API dan
          tidak ada data yang dibuat.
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

export const Route = createFileRoute("/dev-backoffice-approvals")({
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({
    meta: [{ title: "Pratinjau offline persetujuan | HadirinAja" }],
  }),
  component: OfflineApprovalsPreview,
})
