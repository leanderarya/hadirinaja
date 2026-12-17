// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import {
  BACKOFFICE_MOTION_ATTR,
  BACKOFFICE_REDUCED_MOTION_CSS,
  BackofficeReducedMotion,
} from "./reduced-motion"

afterEach(cleanup)

describe("BackofficeReducedMotion", () => {
  it("renders the guard once, scoped to reduced motion", () => {
    render(<BackofficeReducedMotion />)
    const styles = document.querySelectorAll(
      "style[data-backoffice-reduced-motion]"
    )
    expect(styles).toHaveLength(1)
    expect(styles[0].textContent).toBe(BACKOFFICE_REDUCED_MOTION_CSS)
    expect(BACKOFFICE_REDUCED_MOTION_CSS).toContain(
      "@media (prefers-reduced-motion: reduce)"
    )
    expect(BACKOFFICE_REDUCED_MOTION_CSS).toContain(
      `[${BACKOFFICE_MOTION_ATTR}]`
    )
    expect(BACKOFFICE_REDUCED_MOTION_CSS).toContain(
      `[data-slot$='-overlay']:has(~ [${BACKOFFICE_MOTION_ATTR}])`
    )
  })
})
