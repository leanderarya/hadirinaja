import { Undo2 } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export const TOAST_VISIBLE_MS = 4000
/** An undo needs time to read and reach. */
export const TOAST_ACTION_VISIBLE_MS = 6000
export const TOAST_EXIT_MS = 120

export type BackofficeToastAction = {
  /** Default "Batalkan" (undo a just-done action). */
  label?: string
  onClick: () => void
}

export type BackofficeToastState = {
  id: number
  message: string
  leaving: boolean
  action?: BackofficeToastAction
}

/**
 * Single toast slot shared by the backoffice previews: 4 s, or 6 s with an
 * action; the countdown pauses while the toast is hovered or focused.
 */
export function useBackofficeToast() {
  const [toast, setToast] = useState<BackofficeToastState | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sequence = useRef(0)
  const countdown = useRef<{
    id: number
    remaining: number
    startedAt: number
  }>(null)

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }, [])

  useEffect(() => clear, [clear])

  const dismiss = useCallback(() => {
    clear()
    countdown.current = null
    setToast(null)
  }, [clear])

  const run = useCallback(
    (id: number, ms: number) => {
      clear()
      countdown.current = { id, remaining: ms, startedAt: Date.now() }
      timer.current = setTimeout(() => {
        countdown.current = null
        setToast((current) =>
          current?.id === id ? { ...current, leaving: true } : current
        )
        timer.current = setTimeout(
          () => setToast((current) => (current?.id === id ? null : current)),
          TOAST_EXIT_MS
        )
      }, ms)
    },
    [clear]
  )

  const show = useCallback(
    (message: string, action?: BackofficeToastAction) => {
      sequence.current += 1
      const id = sequence.current
      setToast({ id, message, leaving: false, action })
      run(id, action ? TOAST_ACTION_VISIBLE_MS : TOAST_VISIBLE_MS)
    },
    [run]
  )

  /** Pause (hover/focus) or resume the countdown of the visible toast. */
  const hold = useCallback(
    (paused: boolean) => {
      const active = countdown.current
      if (!active) return
      if (paused) {
        if (!timer.current) return
        clear()
        active.remaining -= Date.now() - active.startedAt
      } else if (!timer.current) {
        run(active.id, Math.max(active.remaining, 0))
      }
    },
    [clear, run]
  )

  return { toast, show, dismiss, hold }
}

/**
 * Bottom-center by default. The live region stays mounted (empty) so screen
 * readers register it before the first message; pass `className` to move it,
 * e.g. above a fixed decision footer.
 */
export function BackofficeToast({
  className,
  onDismiss,
  onHold,
  toast,
}: {
  className?: string
  onDismiss: () => void
  onHold?: (paused: boolean) => void
  toast: BackofficeToastState | null
}) {
  return (
    <div
      aria-live="polite"
      className={cn(
        "pointer-events-none fixed bottom-5 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 justify-center",
        className
      )}
      role="status"
    >
      {toast && (
        // biome-ignore lint/a11y/noStaticElementInteractions: hover/focus only pause the countdown; the action is a real button.
        <div
          className={cn(
            "pointer-events-auto flex items-center gap-3 rounded-[8px] border border-border bg-card shadow-sm transition-[opacity,translate] ease-out starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none",
            toast.leaving
              ? "translate-y-1 opacity-0 duration-120"
              : "translate-y-0 opacity-100 duration-160",
            toast.action ? "py-2 pr-2 pl-4" : "px-4 py-3"
          )}
          data-backoffice-toast=""
          key={toast.id}
          onBlur={() => onHold?.(false)}
          onFocus={() => onHold?.(true)}
          onMouseEnter={() => onHold?.(true)}
          onMouseLeave={() => onHold?.(false)}
        >
          <span className="text-label">{toast.message}</span>
          {toast.action && (
            <Button
              onClick={() => {
                const action = toast.action
                onDismiss()
                action?.onClick()
              }}
              size="sm"
              type="button"
              variant="ghost"
            >
              <Undo2 aria-hidden="true" data-icon="inline-start" />
              {toast.action.label ?? "Batalkan"}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
