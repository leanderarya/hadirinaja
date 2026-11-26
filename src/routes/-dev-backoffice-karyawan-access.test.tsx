// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import type { ComponentType } from "react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { Route } from "./dev-backoffice-karyawan"
import {
  type AccessStore,
  changeRole,
  FIXTURE_WRONG_PASSWORD,
  INITIAL_LOOSE_MEMBERS,
  roleChangeGuard,
} from "./dev-backoffice-karyawan/-access-api"
import { INITIAL_EMPLOYEES } from "./dev-backoffice-karyawan/-fixture"

const Page = Route.options.component as ComponentType
const WAIT = { timeout: 2000 }

function open(search = "") {
  window.history.replaceState({}, "", `/dev-backoffice-karyawan${search}`)
  return render(<Page />)
}

function access() {
  return screen.getByRole("region", { name: "Akun & akses" })
}

/** The value cell next to a row label in "Akun & akses". */
function rowValue(label: string) {
  const term = within(access())
    .getAllByRole("term")
    .find((node) => node.textContent === label)
  return term?.nextElementSibling?.textContent
}

async function menu(item: string) {
  fireEvent.click(within(access()).getByRole("button", { name: "Lainnya" }))
  fireEvent.click(await screen.findByRole("menuitem", { name: item }))
}

function fill(scope: HTMLElement, label: string | RegExp, value: string) {
  fireEvent.change(within(scope).getByLabelText(label), { target: { value } })
}

function store(): AccessStore {
  return {
    employees: INITIAL_EMPLOYEES,
    looseMembers: INITIAL_LOOSE_MEMBERS,
    resets: [],
    sequence: 0,
  }
}

beforeEach(() => {
  window.history.replaceState({}, "", "/dev-backoffice-karyawan")
})

afterEach(() => {
  cleanup()
})

describe("Karyawan · Akun & akses (fixture API)", () => {
  it("shows state as text rows with one quiet action each", () => {
    open("?id=emp-04")
    expect(rowValue("Peran")).toBe("Karyawan")
    expect(rowValue("Status akun")).toBe("Aktif")
    expect(rowValue("Email masuk")).toBe("karyawan04@contoh.id")
    expect(rowValue("Terakhir masuk")).toBeTruthy()
    const section = within(access())
    expect(section.getByRole("button", { name: "Ubah peran" })).toBeTruthy()
    expect(
      section.getByRole("button", { name: "Reset kata sandi" })
    ).toBeTruthy()
    expect(section.getByRole("button", { name: "Ganti email" })).toBeTruthy()
    // Old drafted role/outlet controls are gone.
    expect(screen.queryByLabelText("Peran")).toBeNull()
  })

  it("guards role changes: no self change, last Owner stays", async () => {
    open("?id=emp-01")
    expect(
      within(access()).queryByRole("button", { name: "Ubah peran" })
    ).toBeNull()
    expect(
      within(access()).queryByRole("button", { name: "Lainnya" })
    ).toBeNull()
    expect(
      within(access()).getByText(
        "Peran dan akses akun Anda sendiri hanya bisa diubah oleh Owner aktif lain."
      )
    ).toBeTruthy()

    // Last-Owner guard mirrors anotherOwner(): emp-04 as the only active Owner.
    const employees = INITIAL_EMPLOYEES.map((employee) =>
      employee.id === "emp-01"
        ? { ...employee, role: "employee" as const }
        : employee.id === "emp-04"
          ? { ...employee, role: "owner" as const }
          : employee
    )
    const target = employees.find((employee) => employee.id === "emp-04")
    if (!target) throw new Error("fixture")
    expect(roleChangeGuard(employees, target, "employee")).toBe(
      "Organisasi harus tetap memiliki Owner aktif."
    )
    expect(roleChangeGuard(employees, target, "owner")).toBeNull()
    const result = changeRole({ ...store(), employees }, "emp-04", {
      role: "supervisor",
      outlet_ids: [1],
      reason: "Uji guard",
      password: "rahasia",
    })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.status).toBe(422)
  })

  it("changes a role with reason and Owner password via PUT role", async () => {
    open("?id=emp-04")
    fireEvent.click(screen.getByRole("button", { name: "Ubah peran" }))
    const dialog = await screen.findByRole("dialog")
    const submit = within(dialog).getByRole("button", { name: "Ubah peran" })
    fill(dialog, "Peran baru", "supervisor")
    expect(
      within(dialog).getByRole("group", {
        name: "Outlet yang dapat diakses Supervisor",
      })
    ).toBeTruthy()
    expect(submit).toHaveProperty("disabled", true)
    fill(dialog, "Alasan", "Memimpin shift pagi")
    fill(dialog, "Kata sandi Anda", FIXTURE_WRONG_PASSWORD)
    fireEvent.click(submit)
    expect(
      (await within(dialog).findByRole("alert", {}, WAIT)).textContent
    ).toBe("Password Owner tidak sesuai.")

    fill(dialog, "Kata sandi Anda", "rahasia")
    fireEvent.click(submit)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), WAIT)
    expect(rowValue("Peran")).toBe("Supervisor")
    expect(rowValue("Outlet")).toBe("Outlet Utara")
    expect(screen.getByRole("status").textContent).toContain(
      "diubah ke Supervisor"
    )
  })

  it("shows the reset link once and revokes it", async () => {
    open("?id=emp-04")
    fireEvent.click(screen.getByRole("button", { name: "Reset kata sandi" }))
    const dialog = await screen.findByRole("dialog")
    fill(dialog, "Kata sandi Anda", "rahasia")
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Buat tautan reset" })
    )
    const panel = await screen.findByRole(
      "region",
      { name: "Tautan reset kata sandi" },
      WAIT
    )
    expect(within(panel).getByText("Tautan hanya tampil sekali")).toBeTruthy()
    expect(screen.getByTestId("reset-link").textContent).toMatch(
      /\/reset-password#[a-f0-9]{64}$/
    )
    expect(within(panel).getByText(/Berlaku sampai 09\.30 WIB/)).toBeTruthy()

    // Leave and come back: the token is never shown again.
    fireEvent.click(screen.getByRole("button", { name: /Karyawan Contoh 05/ }))
    fireEvent.click(screen.getByRole("button", { name: /Karyawan Contoh 04/ }))
    expect(
      screen.queryByRole("region", { name: "Tautan reset kata sandi" })
    ).toBeNull()
    expect(screen.queryByTestId("reset-link")).toBeNull()
    expect(
      within(access()).getByText(
        "Tautan reset aktif sampai 09.30 WIB. Tautan tidak bisa ditampilkan lagi."
      )
    ).toBeTruthy()

    fireEvent.click(
      within(access()).getByRole("button", { name: "Cabut tautan" })
    )
    const confirm = await screen.findByRole("alertdialog")
    fill(confirm, "Kata sandi Anda", "rahasia")
    fireEvent.click(
      within(confirm).getByRole("button", { name: "Cabut tautan" })
    )
    await waitFor(
      () =>
        expect(
          within(access()).getByText(
            "Tautan reset dicabut dan tidak bisa dipakai lagi."
          )
        ).toBeTruthy(),
      WAIT
    )
    expect(within(access()).queryByText(/Tautan reset aktif/)).toBeNull()
  })

  it("offers outlet scope only for a Supervisor and saves it via PUT outlet-scope", async () => {
    open("?id=emp-04")
    expect(rowValue("Outlet")).toBeUndefined()
    expect(
      screen.queryByRole("button", { name: "Ubah Outlet Supervisor" })
    ).toBeNull()
    cleanup()

    open("?id=emp-03")
    expect(rowValue("Outlet")).toBe("Outlet Selatan, Outlet Timur")
    fireEvent.click(
      screen.getByRole("button", { name: "Ubah Outlet Supervisor" })
    )
    const dialog = await screen.findByRole("dialog")
    fireEvent.click(
      within(dialog).getByRole("checkbox", { name: "Outlet Timur" })
    )
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Simpan Outlet" })
    )
    await waitFor(() => expect(rowValue("Outlet")).toBe("Outlet Selatan"), WAIT)
  })

  it("blocks permanent delete from the preview, else needs the typed email", async () => {
    open("?id=emp-04")
    await menu("Hapus permanen")
    let dialog = await screen.findByRole("alertdialog")
    const blocked = await within(dialog).findByRole(
      "region",
      { name: "Hasil pemeriksaan" },
      WAIT
    )
    expect(
      within(blocked).getByText("Tidak bisa dihapus permanen")
    ).toBeTruthy()
    expect(within(blocked).getByText(/Riwayat presensi/)).toBeTruthy()
    expect(
      within(dialog).queryByRole("button", { name: "Hapus permanen" })
    ).toBeNull()
    fireEvent.click(within(dialog).getByRole("button", { name: "Tutup" }))
    cleanup()

    open("?tab=deactivated&id=emp-16")
    await menu("Hapus permanen")
    dialog = await screen.findByRole("alertdialog")
    const preview = await within(dialog).findByRole(
      "region",
      { name: "Hasil pemeriksaan" },
      WAIT
    )
    expect(
      within(preview).getByText("Profil karyawan Karyawan Contoh 16")
    ).toBeTruthy()
    const submit = within(dialog).getByRole("button", {
      name: "Hapus permanen",
    })
    fill(dialog, "Alasan", "Data uji salah input")
    fill(dialog, "Kata sandi Anda", "rahasia")
    fill(dialog, /Ketik karyawan16@contoh.id/, "Karyawan Contoh 16")
    expect(submit).toHaveProperty("disabled", true)
    fill(dialog, /Ketik karyawan16@contoh.id/, " KARYAWAN16@contoh.id ")
    expect(submit).toHaveProperty("disabled", false)
    fireEvent.click(submit)
    await waitFor(
      () =>
        expect(screen.getByRole("status").textContent).toContain(
          "Karyawan Contoh 16 dihapus permanen"
        ),
      WAIT
    )
    expect(screen.getByRole("tab", { name: "Nonaktif 1" })).toBeTruthy()
  })

  it("explains Ganti email and pre-fills a new invitation", async () => {
    open("?id=emp-03")
    fireEvent.click(screen.getByRole("button", { name: "Ganti email" }))
    const dialog = await screen.findByRole("dialog")
    expect(
      within(dialog).getByText(
        "Email masuk tidak bisa diubah langsung. Kirim undangan ke email baru, lalu cabut akses lama."
      )
    ).toBeTruthy()
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Buat undangan ke email baru",
      })
    )
    expect(within(dialog).getByText("Karyawan Contoh 03")).toBeTruthy()
    expect(
      within(dialog)
        .getByRole("checkbox", { name: "Outlet Selatan" })
        .getAttribute("aria-checked")
    ).toBe("true")
    fill(dialog, "Email baru", "supervisor03@contoh.id")
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Kirim undangan" })
    )
    await waitFor(
      () =>
        expect(screen.getByTestId("account-status-line").textContent).toContain(
          "Undangan ke s***@contoh.id menunggu aktivasi"
        ),
      WAIT
    )
    // Old access stays until it is revoked.
    expect(rowValue("Email masuk")).toBe("karyawan03@contoh.id")
  })

  it("cancels and reissues invitations via the invitation endpoints", async () => {
    open("?tab=pending&id=emp-11")
    fireEvent.click(screen.getByRole("button", { name: "Ganti email" }))
    let dialog = await screen.findByRole("dialog")
    fill(dialog, "Email baru", "baru11@contoh.id")
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Kirim undangan" })
    )
    await waitFor(
      () => expect(rowValue("Email masuk")).toBe("baru11@contoh.id"),
      WAIT
    )

    await menu("Batalkan undangan")
    dialog = await screen.findByRole("alertdialog")
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Batalkan undangan" })
    )
    await waitFor(
      () =>
        expect(
          screen.getByRole("tab", { name: /Belum punya akun 3/ })
        ).toBeTruthy(),
      WAIT
    )
  })

  it("unlinks an account from a profile and links an account to a profile", async () => {
    open("?id=emp-05")
    await menu("Lepas akun dari profil")
    const dialog = await screen.findByRole("alertdialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Lepas akun" }))
    await waitFor(
      () =>
        expect(
          screen.getByRole("tab", { name: /Belum punya akun 3/ })
        ).toBeTruthy(),
      WAIT
    )

    fireEvent.click(screen.getByRole("tab", { name: /Belum punya akun/ }))
    fireEvent.click(screen.getByRole("button", { name: /Karyawan Contoh 13/ }))
    fireEvent.click(screen.getByRole("button", { name: "Hubungkan akun" }))
    const link = await screen.findByRole("dialog")
    expect(
      within(link).getByRole("option", { name: /Karyawan Contoh 05/ })
    ).toBeTruthy()
    fireEvent.click(
      within(link).getByRole("button", { name: "Hubungkan akun" })
    )
    await waitFor(
      () => expect(screen.getByRole("tab", { name: /Aktif 9/ })).toBeTruthy(),
      WAIT
    )
  })

  it("keeps Akun & akses read-only for a Supervisor viewer", () => {
    open("?state=tidak-berwenang&id=emp-02")
    expect(rowValue("Peran")).toBe("Supervisor")
    expect(rowValue("Outlet")).toBe("Outlet Utara")
    expect(within(access()).queryAllByRole("button")).toHaveLength(0)
    expect(
      within(access()).getByText(
        "Akses ke pengelolaan akun tidak tersedia untuk akun Anda."
      )
    ).toBeTruthy()
  })
})
