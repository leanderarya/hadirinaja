// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { PasswordConfirmDialog } from "@/routes/dev-backoffice-karyawan/-access-dialogs"

afterEach(cleanup)

/**
 * Regression: the Owner's password manager filled the saved email into the
 * Karyawan search box when the reset-password dialog asked for the password,
 * because the password field had no form and no username field of its own.
 */
describe("Owner password confirmation and browser autofill", () => {
  it("keeps the password field in its own form with a username field", () => {
    render(
      <PasswordConfirmDialog
        confirmLabel="Buat tautan reset"
        description="Tautan berlaku 24 jam."
        id="reset"
        onOpenChange={vi.fn()}
        onSubmit={vi.fn()}
        open
        title="Reset kata sandi"
      />
    )
    const password = screen.getByLabelText("Kata sandi Anda")
    const form = password.closest("form")
    expect(form).not.toBeNull()
    const username = form?.querySelector('input[autocomplete="username"]')
    expect(username).not.toBeNull()
    expect(username?.getAttribute("tabindex")).toBe("-1")
    expect(password.getAttribute("autocomplete")).toBe("current-password")
  })

  it("submits with Enter in the password field", async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: true, body: {} })
    render(
      <PasswordConfirmDialog
        confirmLabel="Buat tautan reset"
        description="Tautan berlaku 24 jam."
        id="reset"
        onOpenChange={vi.fn()}
        onSubmit={onSubmit}
        open
        title="Reset kata sandi"
      />
    )
    const password = screen.getByLabelText("Kata sandi Anda")
    fireEvent.change(password, { target: { value: "rahasia" } })
    fireEvent.keyDown(password, { key: "Enter" })
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("rahasia"))
  })
})
