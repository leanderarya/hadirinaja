import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useAppUpdateHold } from "@/lib/pwa/update-store"
import { cn } from "@/lib/utils"

/**
 * Bottom bar of a detail pane while it holds unsaved edits. "Buang" drops the
 * draft; the primary action saves (or schedules) it. An error replaces the
 * message and is announced. Extra fields (e.g. effective date + reason) go in
 * `children`, above the button row.
 */
export function DirtySaveBar({
  children,
  className,
  disabled = false,
  error,
  message = "Belum disimpan.",
  onDiscard,
  onPrimary,
  pending = false,
  primaryLabel,
}: {
  children?: ReactNode
  className?: string
  /** Blocks the primary action while the draft fails validation. */
  disabled?: boolean
  error?: string
  message?: ReactNode
  onDiscard: () => void
  onPrimary: () => void
  pending?: boolean
  primaryLabel: string
}) {
  useAppUpdateHold(true)

  return (
    <div
      aria-label="Perubahan belum disimpan"
      className={cn(
        "flex shrink-0 flex-col gap-3 border-t border-border bg-card px-5 py-3 transition-[opacity,translate] duration-160 ease-out starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none",
        className
      )}
      role="region"
    >
      {children}
      <div className="flex items-center gap-2">
        <p
          className={cn("flex-1 text-caption", error && "text-destructive")}
          role={error ? "alert" : undefined}
        >
          {error || message}
        </p>
        <Button onClick={onDiscard} size="sm" type="button" variant="ghost">
          Buang
        </Button>
        <Button
          disabled={pending || disabled}
          onClick={onPrimary}
          size="sm"
          type="button"
        >
          {pending && <Spinner data-icon="inline-start" />}
          {primaryLabel}
        </Button>
      </div>
    </div>
  )
}
