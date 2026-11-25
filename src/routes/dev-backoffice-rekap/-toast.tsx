import { Undo2 } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"

export const TOAST_VISIBLE_MS = 4000
const EXIT_MS = 120

export type ToastState = {
  id: number
  message: string
  leaving: boolean
  onUndo?: () => void
}

/**
 * Single toast slot, same contract as the Karyawan preview: bottom-center,
 * visible 4 s, 160 ms enter / 120 ms exit, optional "Batalkan".
 */
export function useToast() {
  const [toast, setToast] = useState<ToastState | null>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const sequence = useRef(0)

  const clear = useCallback(() => {
    for (const timer of timers.current) clearTimeout(timer)
    timers.current = []
  }, [])

  useEffect(() => clear, [clear])

  const dismiss = useCallback(() => {
    clear()
    setToast(null)
  }, [clear])

  const show = useCallback(
    (message: string, onUndo?: () => void) => {
      clear()
      sequence.current += 1
      const id = sequence.current
      setToast({ id, message, leaving: false, onUndo })
      timers.current.push(
        setTimeout(() => {
          setToast((current) =>
            current?.id === id ? { ...current, leaving: true } : current
          )
          timers.current.push(
            setTimeout(
              () =>
                setToast((current) => (current?.id === id ? null : current)),
              EXIT_MS
            )
          )
        }, TOAST_VISIBLE_MS)
      )
    },
    [clear]
  )

  return { toast, show, dismiss }
}

export function Toast({
  toast,
  onDismiss,
}: {
  toast: ToastState | null
  onDismiss: () => void
}) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2"
    >
      {toast && (
        <div
          className={`pointer-events-auto flex max-w-[calc(100vw-2rem)] items-center gap-3 rounded-[8px] border border-border bg-card shadow-sm transition-[opacity,translate] ease-out starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none ${toast.leaving ? "translate-y-1 opacity-0 duration-120" : "translate-y-0 opacity-100 duration-160"} ${toast.onUndo ? "py-2 pr-2 pl-4" : "px-4 py-3"}`}
          data-rekap-motion=""
          key={toast.id}
          role="status"
        >
          <span className="text-label">{toast.message}</span>
          {toast.onUndo && (
            <Button
              onClick={() => {
                const undo = toast.onUndo
                onDismiss()
                undo?.()
              }}
              size="sm"
              type="button"
              variant="ghost"
            >
              <Undo2 aria-hidden="true" data-icon="inline-start" />
              Batalkan
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
