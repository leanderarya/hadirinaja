// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { DirtySaveBar } from "./dirty-save-bar"

afterEach(cleanup)

const bar = () =>
  screen.getByRole("region", { name: "Perubahan belum disimpan" })

describe("DirtySaveBar", () => {
  it("is a named region with the default message and no alert", () => {
    render(
      <DirtySaveBar
        onDiscard={() => {}}
        onPrimary={() => {}}
        primaryLabel="Simpan perubahan"
      />
    )
    expect(bar().textContent).toContain("Belum disimpan.")
    expect(screen.queryByRole("alert")).toBeNull()
    expect(bar().className).toContain("motion-reduce:transition-none")
  })

  it("announces an error in place of the message", () => {
    render(
      <DirtySaveBar
        error="Isi alasan perubahan."
        onDiscard={() => {}}
        onPrimary={() => {}}
        primaryLabel="Jadwalkan perubahan"
      />
    )
    const alert = screen.getByRole("alert")
    expect(alert.textContent).toBe("Isi alasan perubahan.")
    expect(alert.className).toContain("text-destructive")
    expect(bar().textContent).not.toContain("Belum disimpan.")
  })

  it("pending disables the primary action and shows a spinner", () => {
    render(
      <DirtySaveBar
        onDiscard={() => {}}
        onPrimary={() => {}}
        pending
        primaryLabel="Simpan perubahan"
      />
    )
    const primary = screen.getByRole("button", { name: /Simpan perubahan/ })
    expect(primary.hasAttribute("disabled")).toBe(true)
    expect(primary.querySelector('[data-icon="inline-start"]')).toBeTruthy()
  })

  it("Buang calls onDiscard, the primary calls onPrimary", () => {
    const onDiscard = vi.fn()
    const onPrimary = vi.fn()
    render(
      <DirtySaveBar
        onDiscard={onDiscard}
        onPrimary={onPrimary}
        primaryLabel="Simpan perubahan"
      >
        <label>
          Alasan <input />
        </label>
      </DirtySaveBar>
    )
    expect(screen.getByRole("textbox", { name: "Alasan" })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Buang" }))
    fireEvent.click(screen.getByRole("button", { name: "Simpan perubahan" }))
    expect(onDiscard).toHaveBeenCalledOnce()
    expect(onPrimary).toHaveBeenCalledOnce()
  })
})
