// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { Slider } from "./slider"

afterEach(cleanup)

describe("Slider", () => {
  it("puts the aria-label on the focusable thumb input", () => {
    render(<Slider aria-label="Geser radius absen" value={[100]} />)
    // The focusable element is the nested range input, not the root group.
    const input = document.querySelector<HTMLInputElement>("input[type=range]")
    expect(input).not.toBeNull()
    expect(input?.getAttribute("aria-label")).toBe("Geser radius absen")
    expect(input?.getAttribute("aria-labelledby")).toBeNull()
    // The thumb is hidden until base-ui measures the track, so query it as
    // hidden rather than by visible role.
    expect(screen.getByRole("slider", { hidden: true })).toBe(input)
  })

  it("forwards aria-labelledby to the thumb input", () => {
    render(
      <>
        <span id="radius-label">Geser radius absen</span>
        <Slider aria-labelledby="radius-label" value={[100]} />
      </>
    )
    const input = document.querySelector<HTMLInputElement>("input[type=range]")
    expect(input?.getAttribute("aria-labelledby")).toBe("radius-label")
    expect(input?.getAttribute("aria-label")).toBeNull()
  })

  it("names every thumb of a range slider", () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
    render(<Slider aria-label="Rentang" value={[20, 80]} />)
    const inputs =
      document.querySelectorAll<HTMLInputElement>("input[type=range]")
    expect(inputs).toHaveLength(2)
    for (const input of inputs)
      expect(input.getAttribute("aria-label")).toBe("Rentang")
    vi.unstubAllGlobals()
  })
})
