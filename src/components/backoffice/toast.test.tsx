// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  BackofficeToast,
  TOAST_ACTION_VISIBLE_MS,
  TOAST_EXIT_MS,
  TOAST_VISIBLE_MS,
  useBackofficeToast,
} from "./toast"

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const undo = vi.fn()

function Harness() {
  const { toast, show, dismiss, hold } = useBackofficeToast()
  return (
    <>
      <button onClick={() => show("Disimpan")} type="button">
        Biasa
      </button>
      <button
        onClick={() => show("Disetujui", { onClick: undo })}
        type="button"
      >
        Dengan batal
      </button>
      <BackofficeToast onDismiss={dismiss} onHold={hold} toast={toast} />
    </>
  )
}

const message = (text: string) => screen.queryByText(text)

describe("BackofficeToast", () => {
  it("keeps an empty polite status region mounted before the first toast", () => {
    render(<Harness />)
    const region = screen.getByRole("status")
    expect(region.getAttribute("aria-live")).toBe("polite")
    expect(region.textContent).toBe("")
    expect(region.className).toContain("bottom-5")
  })

  it("shows a plain toast for 4 s, then exits in 120 ms", () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole("button", { name: "Biasa" }))
    const toast = message("Disimpan")?.parentElement
    expect(toast?.className).toContain("motion-reduce:transition-none")
    act(() => vi.advanceTimersByTime(TOAST_VISIBLE_MS - 1))
    expect(toast?.className).toContain("opacity-100")
    act(() => vi.advanceTimersByTime(1))
    expect(message("Disimpan")?.parentElement?.className).toContain("opacity-0")
    act(() => vi.advanceTimersByTime(TOAST_EXIT_MS))
    expect(message("Disimpan")).toBeNull()
  })

  it("keeps a toast with an action for 6 s", () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole("button", { name: "Dengan batal" }))
    act(() => vi.advanceTimersByTime(TOAST_VISIBLE_MS + TOAST_EXIT_MS))
    expect(message("Disetujui")).toBeTruthy()
    act(() =>
      vi.advanceTimersByTime(
        TOAST_ACTION_VISIBLE_MS - TOAST_VISIBLE_MS + TOAST_EXIT_MS
      )
    )
    expect(message("Disetujui")).toBeNull()
  })

  it("undo runs the action and dismisses the toast", () => {
    undo.mockClear()
    render(<Harness />)
    fireEvent.click(screen.getByRole("button", { name: "Dengan batal" }))
    fireEvent.click(screen.getByRole("button", { name: "Batalkan" }))
    expect(undo).toHaveBeenCalledOnce()
    expect(message("Disetujui")).toBeNull()
  })

  it("pauses the countdown while hovered and resumes on leave", () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole("button", { name: "Dengan batal" }))
    const toast = message("Disetujui")?.parentElement as HTMLElement
    act(() => vi.advanceTimersByTime(5000))
    fireEvent.mouseEnter(toast)
    act(() => vi.advanceTimersByTime(30_000))
    expect(message("Disetujui")).toBeTruthy()
    fireEvent.mouseLeave(toast)
    act(() => vi.advanceTimersByTime(999))
    expect(message("Disetujui")?.parentElement?.className).toContain(
      "opacity-100"
    )
    act(() => vi.advanceTimersByTime(1 + TOAST_EXIT_MS))
    expect(message("Disetujui")).toBeNull()
  })
})
