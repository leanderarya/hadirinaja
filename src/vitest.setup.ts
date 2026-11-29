import { beforeEach } from "vitest"

import { resetBackofficeCache } from "@/components/backoffice/backoffice-session-state"
import { resetEmployeeCache } from "@/components/employee/employee-session-state"

type JsdomTestGlobal = typeof globalThis & {
  jsdom?: { window: Window }
}

const testGlobal = globalThis as JsdomTestGlobal

if (typeof window !== "undefined" && testGlobal.jsdom) {
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: testGlobal.jsdom.window.localStorage,
  })
}

// The session store and SWR cache are module-level so they survive across
// navigations; reset them so one test's data never leaks into the next.
beforeEach(() => {
  resetBackofficeCache()
  resetEmployeeCache()
})
