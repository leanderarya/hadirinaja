// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import type { ComponentType } from "react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  getActivityEvents,
  getEmailChangeLinks,
  removePreviewActivityEvent,
  updateEmailChangeLink,
  upsertEmailChangeLink,
} from "@/components/backoffice/preview-store"
import {
  fixtureToken,
  INITIAL_EMPLOYEES,
} from "./dev-backoffice-karyawan/-fixture"
import { Route as DevRoute } from "./dev-backoffice-ubah-email"
import { Route as PublicRoute } from "./ubah-email"

const DevPage = DevRoute.options.component as ComponentType
const PublicPage = PublicRoute.options.component as ComponentType

function openDev(search = "") {
  window.history.replaceState({}, "", `/dev-backoffice-ubah-email${search}`)
  return render(<DevPage />)
}

function resetSharedPreview() {
  for (const link of getEmailChangeLinks()) {
    const initialEmail =
      INITIAL_EMPLOYEES.find(({ id }) => id === link.employeeId)?.email ?? ""
    updateEmailChangeLink(link.token, {
      status: "active",
      currentEmail: initialEmail,
      updatedEmail: undefined,
      usedAt: undefined,
    })
  }
  for (const event of getActivityEvents()) removePreviewActivityEvent(event.id)
}

beforeEach(() => {
  window.history.replaceState({}, "", "/dev-backoffice-ubah-email")
})

afterEach(() => {
  cleanup()
  resetSharedPreview()
})

describe("public email-change preview", () => {
  it("shows the employee greeting and all three labelled fields", async () => {
    openDev()
    expect(
      await screen.findByText(
        "Halo Karyawan Contoh 04, email saat ini k***@contoh.id."
      )
    ).toBeTruthy()
    expect(screen.getByLabelText("Email baru")).toBeTruthy()
    expect(screen.getByLabelText("Konfirmasi email baru")).toBeTruthy()
    expect(screen.getByLabelText("Password Anda")).toBeTruthy()
  })

  it("validates the form, updates the email, and consumes the link once", async () => {
    openDev()
    const submit = await screen.findByRole("button", { name: "Perbarui email" })
    fireEvent.click(submit)
    expect(await screen.findByText("Tulis email baru.")).toBeTruthy()
    expect(screen.getByText("Konfirmasi email baru.")).toBeTruthy()
    expect(screen.getByText("Tulis password saat ini.")).toBeTruthy()

    fireEvent.change(screen.getByLabelText("Email baru"), {
      target: { value: "baru04@contoh.id" },
    })
    fireEvent.change(screen.getByLabelText("Konfirmasi email baru"), {
      target: { value: "baru04@contoh.id" },
    })
    fireEvent.change(screen.getByLabelText("Password Anda"), {
      target: { value: "rahasia" },
    })
    fireEvent.click(submit)

    expect(
      await screen.findByText(
        "Email diperbarui. Silakan masuk lagi dengan email baru."
      )
    ).toBeTruthy()
    expect(
      getEmailChangeLinks().find(
        (link) => link.token === fixtureToken("email-change-preview-emp-04")
      )
    ).toMatchObject({
      status: "used",
      updatedEmail: "baru04@contoh.id",
    })
    expect(getActivityEvents()).toContainEqual(
      expect.objectContaining({
        type: "employee-email-changed",
        employeeName: "Karyawan Contoh 04",
      })
    )

    cleanup()
    openDev("?flow=terpakai")
    expect(
      await screen.findByText(
        "Tautan ini sudah digunakan. Masuk dengan email yang baru."
      )
    ).toBeTruthy()
  })

  it("switches DEV between validation and expired states", async () => {
    openDev()
    fireEvent.click(
      screen.getByRole("button", { name: "Pratinjau DEV, atur keadaan" })
    )
    fireEvent.change(await screen.findByLabelText("Keadaan halaman"), {
      target: { value: "validasi" },
    })
    expect(await screen.findByText("Tulis email baru.")).toBeTruthy()
    fireEvent.change(screen.getByLabelText("Keadaan halaman"), {
      target: { value: "kedaluwarsa" },
    })
    expect(
      await screen.findByText(/Tautan ini kedaluwarsa atau sudah dicabut/)
    ).toBeTruthy()
  })

  it("opens a fixture link on the public route and reports duplicate email", async () => {
    const token = fixtureToken("email-change-public-link")
    upsertEmailChangeLink({
      token,
      employeeId: "emp-04",
      employeeName: "Karyawan Contoh 04",
      currentEmail: "karyawan04@contoh.id",
      outletId: "utara",
      outletName: "Outlet Utara",
      expiresAt: "2026-11-27T01:40:00.000Z",
      status: "active",
    })
    window.history.replaceState({}, "", `/ubah-email#token=${token}`)
    render(<PublicPage />)

    fireEvent.change(await screen.findByLabelText("Email baru"), {
      target: { value: "akun.lepas@contoh.id" },
    })
    fireEvent.change(screen.getByLabelText("Konfirmasi email baru"), {
      target: { value: "akun.lepas@contoh.id" },
    })
    fireEvent.change(screen.getByLabelText("Password Anda"), {
      target: { value: "rahasia" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Perbarui email" }))

    await waitFor(() =>
      expect(screen.getByText("Email sudah digunakan akun lain.")).toBeTruthy()
    )
    expect(screen.queryByText(/Email diperbarui/)).toBeNull()
  })
})
