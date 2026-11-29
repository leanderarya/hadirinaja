// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { BackofficePreviewShell } from "./backoffice-preview-shell"
import { DevStatePopover, devStateOptions } from "./dev-state-popover"
import {
  BACKOFFICE_MOTION_ATTR,
  BACKOFFICE_REDUCED_MOTION_CSS,
} from "./reduced-motion"

afterEach(cleanup)

describe("BackofficeReducedMotion", () => {
  it("the shell renders the guard once, scoped to reduced motion", () => {
    render(
      <BackofficePreviewShell activeRoute="outlet">
        <main />
      </BackofficePreviewShell>
    )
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

  it("the DEV popover content carries the motion attribute", () => {
    render(
      <DevStatePopover
        onChange={() => {}}
        options={devStateOptions(["berisi", "memuat"])}
        value="berisi"
      />
    )
    fireEvent.click(
      screen.getByRole("button", { name: "Pratinjau DEV, atur keadaan" })
    )
    expect(
      document.querySelector(
        `[data-slot=popover-content][${BACKOFFICE_MOTION_ATTR}]`
      )
    ).toBeTruthy()
  })
})
