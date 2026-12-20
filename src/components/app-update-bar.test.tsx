// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AppUpdateBar, AppUpdateBarView } from "./app-update-bar"

const mockState = {
  status: "idle" as "idle" | "available" | "applying",
  available: false,
  applying: false,
  held: false,
}

const applyMock = vi.fn(() => Promise.resolve())
const checksMock = vi.fn()

vi.mock("@/lib/pwa/update-store", () => ({
  useAppUpdate: () => mockState,
  useAppUpdateChecks: () => checksMock(),
  applyAppUpdate: () => applyMock(),
}))

beforeEach(() => {
  mockState.status = "idle"
  mockState.available = false
  mockState.applying = false
  mockState.held = false
  applyMock.mockClear()
  checksMock.mockClear()
})

afterEach(cleanup)

describe("AppUpdateBar", () => {
  it("renders nothing when no update is available or when held, while starting checks", () => {
    const { container, rerender } = render(<AppUpdateBar />)
    expect(checksMock).toHaveBeenCalledTimes(1)
    expect(container.firstChild).toBeNull()

    mockState.status = "available"
    mockState.available = true
    mockState.held = true
    rerender(<AppUpdateBar />)
    expect(container.firstChild).toBeNull()
  })

  it("renders a slim status line with icon, message, and 44px Perbarui button when available", () => {
    mockState.status = "available"
    mockState.available = true
    mockState.held = false

    render(<AppUpdateBar />)
    const status = screen.getByRole("status")
    expect(status.textContent).toContain("Versi baru tersedia")
    const icon = status.querySelector("svg")
    expect(icon).toBeTruthy()
    expect(icon?.getAttribute("class")).toContain("text-primary")
    expect(icon?.getAttribute("class")).not.toContain("text-warning-strong")

    const button = screen.getByRole("button", { name: "Perbarui" })
    expect(button.className).toContain("min-h-11")
    expect(button.className).toContain("nexus:min-h-11")
    fireEvent.click(button)
    expect(applyMock).toHaveBeenCalledTimes(1)
  })

  it("disables the button and shows Memperbarui… while applying", () => {
    const onApply = vi.fn()
    render(<AppUpdateBarView applying onApply={onApply} />)

    const button = screen.getByRole("button", { name: /Memperbarui…/ })
    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(button.querySelector('[data-icon="inline-start"]')).toBeTruthy()
  })
})
