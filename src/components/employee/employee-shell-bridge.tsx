import { createContext, useContext, useEffect, useRef } from "react"
import type { EmployeeOutletContext } from "@/components/employee-shell"

export type EmployeeShellChrome = {
  outletContext?: EmployeeOutletContext
  /** Pages that render their own full-screen layout (no topbar/nav dock). */
  chromeless?: boolean
}

type PublishChrome = (chrome: EmployeeShellChrome | null) => void

/**
 * Pages render below the shell (which the `/_employee` layout owns), but the
 * topbar's Outlet context is page data. Pages publish it downward-agnostic
 * through this context; the layout holds the state and feeds `EmployeeShell`.
 */
const EmployeeChromeContext = createContext<PublishChrome>(() => undefined)

export function EmployeeChromeProvider({
  children,
  publish,
}: {
  children: React.ReactNode
  publish: PublishChrome
}) {
  return (
    <EmployeeChromeContext.Provider value={publish}>
      {children}
    </EmployeeChromeContext.Provider>
  )
}

function chromeKey(chrome: EmployeeShellChrome | null): string {
  if (!chrome) return "none"
  if (chrome.chromeless) return "chromeless"
  if (!chrome.outletContext) return "empty"
  const { outlets, selectedOutletId, selectedOutletName } = chrome.outletContext
  return JSON.stringify({
    outlets,
    selectedOutletId,
    selectedOutletName: selectedOutletName ?? null,
    interactive: Boolean(chrome.outletContext.onChange),
  })
}

/**
 * Publishes this page's chrome (Outlet context) to the shell. Renders null;
 * re-publishes only when the serialized chrome actually changes.
 */
export function EmployeeChromePublisher({
  outletContext,
  chromeless,
}: {
  outletContext?: EmployeeOutletContext
  chromeless?: boolean
}) {
  const publish = useContext(EmployeeChromeContext)
  const chromeRef = useRef<EmployeeShellChrome | null>(
    chromeless ? { chromeless: true } : outletContext ? { outletContext } : null
  )
  chromeRef.current = chromeless
    ? { chromeless: true }
    : outletContext
      ? { outletContext }
      : null
  const key = chromeKey(chromeRef.current)
  const publishedKey = useRef<string | null>(null)

  useEffect(() => {
    if (publishedKey.current === key) return
    publishedKey.current = key
    publish(chromeRef.current)
  }, [publish, key])

  return null
}
