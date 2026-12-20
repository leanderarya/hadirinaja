// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import type { ComponentType } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }))
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiRequest,
}))
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({ options }),
}))

import { Route } from "./login"

const Page = Route.options.component as ComponentType

beforeEach(() => {
  apiRequest.mockReset()
  window.history.replaceState({}, "", "/login")
  // The session probe resolves as "no session".
  apiRequest.mockRejectedValue(new Error("Unauthorized"))
})

afterEach(cleanup)

/** The Masuk button stays disabled until the session probe settles. */
async function renderReady() {
  render(<Page />)
  await waitFor(() =>
    expect(
      (screen.getByRole("button", { name: "Masuk" }) as HTMLButtonElement)
        .disabled
    ).toBe(false)
  )
}

function fill(field: "identifier" | "password", value: string) {
  fireEvent.change(screen.getByLabelText(labelFor(field)), {
    target: { value },
  })
}

function labelFor(field: "identifier" | "password") {
  return field === "identifier" ? "Email atau nomor telepon" : "Kata sandi"
}

describe("Login page", () => {
  it("opts out of native validation so it can render Indonesian messages", async () => {
    await renderReady()
    const form = document.querySelector("form")
    expect(form?.hasAttribute("novalidate")).toBe(true)
  })

  it("shows both inline errors and focuses the first invalid field", async () => {
    await renderReady()
    fireEvent.click(screen.getByRole("button", { name: "Masuk" }))

    const identifier = screen.getByLabelText("Email atau nomor telepon")
    const password = screen.getByLabelText("Kata sandi")
    expect(screen.getByText("Email atau nomor wajib diisi.")).toBeTruthy()
    expect(screen.getByText("Kata sandi wajib diisi.")).toBeTruthy()
    expect(identifier.getAttribute("aria-invalid")).toBe("true")
    expect(password.getAttribute("aria-invalid")).toBe("true")
    expect(identifier.getAttribute("aria-describedby")).toBe("identifier-error")
    expect(password.getAttribute("aria-describedby")).toBe("password-error")
    expect(document.activeElement).toBe(identifier)
    // The empty submit must not reach the API.
    expect(apiRequest).toHaveBeenCalledTimes(1)
    expect(apiRequest).toHaveBeenCalledWith("/auth/me")
  })

  it("focuses the password when only the password is missing", async () => {
    await renderReady()
    fill("identifier", "sari@example.test")
    fireEvent.click(screen.getByRole("button", { name: "Masuk" }))

    expect(screen.queryByText("Email atau nomor wajib diisi.")).toBeNull()
    expect(screen.getByText("Kata sandi wajib diisi.")).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText("Kata sandi"))
    expect(apiRequest).toHaveBeenCalledTimes(1)
  })

  it("clears the inline error once the field is edited", async () => {
    await renderReady()
    fireEvent.click(screen.getByRole("button", { name: "Masuk" }))
    expect(screen.getByText("Email atau nomor wajib diisi.")).toBeTruthy()
    fill("identifier", "sari@example.test")
    expect(screen.queryByText("Email atau nomor wajib diisi.")).toBeNull()
  })

  it("shows the HadirinAja brand text with a decorative logo mark", async () => {
    await renderReady()
    const label = screen.getByText("HadirinAja")
    const mark = label.parentElement?.querySelector("svg")
    expect(mark?.getAttribute("aria-hidden")).toBe("true")
  })
})
