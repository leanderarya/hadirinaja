import { useCallback, useEffect, useRef, useState } from "react"

export type ToastState = { id: number; message: string; leaving: boolean }

const VISIBLE_MS = 4000
const EXIT_MS = 120

/** Single toast slot: 160ms enter, 120ms exit, no undo for unsendable actions. */
export function useToast() {
  const [toast, setToast] = useState<ToastState | null>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  const clear = useCallback(() => {
    for (const timer of timers.current) clearTimeout(timer)
    timers.current = []
  }, [])

  useEffect(() => clear, [clear])

  const show = useCallback(
    (message: string) => {
      clear()
      const id = Date.now()
      setToast({ id, message, leaving: false })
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
        }, VISIBLE_MS)
      )
    },
    [clear]
  )

  return { toast, show }
}

export function Toast({ toast }: { toast: ToastState | null }) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2"
    >
      {toast && (
        <div
          className={`pointer-events-auto flex max-w-[calc(100vw-2rem)] items-center gap-3 rounded-[8px] border border-border bg-card px-4 py-3 shadow-sm transition-[opacity,translate] ease-out starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none ${toast.leaving ? "translate-y-1 opacity-0 duration-120" : "translate-y-0 opacity-100 duration-160"}`}
          key={toast.id}
          role="status"
        >
          <span className="text-label">{toast.message}</span>
        </div>
      )}
    </div>
  )
}
