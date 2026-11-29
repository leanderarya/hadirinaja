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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  getActivityEvents,
  getEmailChangeLinks,
  removePreviewActivityEvent,
  updateEmailChangeLink,
  upsertEmailChangeLink,
} from "@/components/backoffice/preview-store"
import { Route } from "./dev-backoffice-karyawan"
import {
  type AccessStore,
  changeRole,
  completeEmailChangeFromLink,
  FIXTURE_WRONG_PASSWORD,
  INITIAL_LOOSE_MEMBERS,
  issueActiveMemberEmailChangeLink,
  revokeActiveMemberEmailChangeLink,
  roleChangeGuard,
} from "./dev-backoffice-karyawan/-access-api"
import {
  fixtureToken,
  INITIAL_EMPLOYEES,
} from "./dev-backoffice-karyawan/-fixture"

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
  for (const link of getEmailChangeLinks()) {
    updateEmailChangeLink(link.token, {
      status:
        link.token === fixtureToken("email-change-preview-emp-04")
          ? "active"
          : "revoked",
      ...(link.employeeId === "emp-04"
        ? {
            currentEmail: "karyawan04@contoh.id",
            updatedEmail: undefined,
            usedAt: undefined,
          }
        : {}),
    })
  }
  for (const event of getActivityEvents()) removePreviewActivityEvent(event.id)
  vi.restoreAllMocks()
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
    expect(
      section.getByRole("button", { name: "Buat tautan ubah email" })
    ).toBeTruthy()
    // Old drafted role/outlet controls are gone.
    expect(screen.queryByLabelText("Peran")).toBeNull()
  })

  it("reflects an email change completed in another tab", async () => {
    open("?id=emp-04")
    upsertEmailChangeLink({
      token: fixtureToken("email-change-from-another-tab"),
      employeeId: "emp-04",
      employeeName: "Karyawan Contoh 04",
      currentEmail: "karyawan04@contoh.id",
      outletId: "utara",
      outletName: "Outlet Utara",
      expiresAt: "2026-11-27T01:40:00.000Z",
      status: "used",
      updatedEmail: "baru04@contoh.id",
    })

    await waitFor(
      () => expect(rowValue("Email masuk")).toBe("baru04@contoh.id"),
      WAIT
    )
  })

  it("guards role changes: no self change, last Owner stays", async () => {
    open("?id=emp-01")
    expect(
      within(access()).queryByRole("button", { name: "Ubah peran" })
    ).toBeNull()
    expect(
      within(access()).queryByRole("button", { name: "Ubah email" })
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
      within(access()).getByRole("button", { name: "Cabut tautan reset" })
    )
    const confirm = await screen.findByRole("alertdialog")
    fill(confirm, "Kata sandi Anda", "rahasia")
    fireEvent.click(
      within(confirm).getByRole("button", { name: "Cabut tautan reset" })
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
      within(blocked).getByText(/tidak bisa dihapus permanen/)
    ).toBeTruthy()
    expect(within(blocked).getByText(/catatan presensi/)).toBeTruthy()
    expect(within(dialog).queryByText("Kata sandi Anda")).toBeNull()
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

  it("lets the Owner create a link for a Supervisor, but not for themself", () => {
    open("?id=emp-02")
    expect(
      within(access()).getByRole("button", {
        name: "Buat tautan ubah email",
      })
    ).toBeTruthy()
    cleanup()

    open("?id=emp-01")
    expect(
      within(access()).queryByRole("button", {
        name: "Buat tautan ubah email",
      })
    ).toBeNull()
  })

  it("creates, copies, and revokes a one-time email-change link", async () => {
    open("?id=emp-04")
    fireEvent.click(
      screen.getByRole("button", { name: "Buat tautan ubah email" })
    )
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByLabelText("Password Anda")).toBeTruthy()
    fireEvent.click(within(dialog).getByRole("button", { name: "Buat tautan" }))
    expect(within(dialog).getByText("Tulis password Anda.")).toBeTruthy()
    fill(dialog, "Password Anda", FIXTURE_WRONG_PASSWORD)
    fireEvent.click(within(dialog).getByRole("button", { name: "Buat tautan" }))
    expect(
      (await within(dialog).findByRole("alert", {}, WAIT)).textContent
    ).toContain("Password Anda tidak sesuai.")

    fill(dialog, "Password Anda", "rahasia")
    fireEvent.click(within(dialog).getByRole("button", { name: "Buat tautan" }))
    const linkPanel = await screen.findByTestId("email-change-link", {}, WAIT)
    const anchor = within(linkPanel).getByRole("link")
    expect(anchor.getAttribute("href")).toMatch(
      /^http:\/\/127\.0\.0\.1:4176\/dev-backoffice-ubah-email#token=[a-f0-9]{64}$/
    )
    expect(
      within(linkPanel).getByText(/Tautan berlaku sampai 27 Nov 08\.40/)
    ).toBeTruthy()

    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    })
    fireEvent.click(
      within(linkPanel).getByRole("button", { name: "Salin tautan" })
    )
    await waitFor(
      () =>
        expect(within(linkPanel).getByRole("status").textContent).toContain(
          "Tautan disalin."
        ),
      WAIT
    )
    expect(writeText).toHaveBeenCalledWith(anchor.getAttribute("href"))

    fireEvent.click(within(linkPanel).getByRole("button", { name: "Tutup" }))
    expect(
      within(access()).getByTestId("email-change-link-status").textContent
    ).toContain("Tautan ubah email aktif sampai 27 Nov 08.40.")
    fireEvent.click(within(access()).getByRole("button", { name: "Cabut" }))
    await waitFor(
      () =>
        expect(
          within(access()).getByTestId("email-change-link-status").textContent
        ).toContain("Tautan ubah email sudah dicabut."),
      WAIT
    )
  })

  it("reissues an unactivated invitation after a separate confirmation", async () => {
    open("?tab=pending&id=emp-11")
    fireEvent.click(screen.getByRole("button", { name: "Ubah email" }))
    let dialog = await screen.findByRole("dialog")
    fill(dialog, "Email baru", "baru11@contoh.id")
    fireEvent.click(within(dialog).getByRole("button", { name: "Lanjutkan" }))
    expect(
      within(dialog).getByText(/Undangan lama.*tautan aktivasi baru/)
    ).toBeTruthy()
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Ubah email undangan" })
    )
    await waitFor(
      () => expect(rowValue("Email masuk")).toBe("baru11@contoh.id"),
      WAIT
    )
    expect(screen.getByTestId("account-status-line").textContent).toContain(
      "Undangan terkirim ke b***@contoh.id"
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

  it("validates email-change links, one-time completion, and role scope", () => {
    const initial = store()
    const issued = issueActiveMemberEmailChangeLink(initial, "emp-04", {
      password: "rahasia",
      token: fixtureToken("emp04-email-change-test"),
      viewerRole: "owner",
    })
    expect(issued.ok).toBe(true)
    if (!issued.ok) return
    const link = { ...issued.body, status: "active" as const }
    expect(link.expiresAt).toBe("2026-11-27T01:40:00.000Z")

    const completed = completeEmailChangeFromLink(initial, link, {
      email: "new04@contoh.id",
      confirmation: "new04@contoh.id",
      password: "rahasia",
    })
    expect(completed.ok).toBe(true)
    if (completed.ok)
      expect(
        completed.store.employees.find((candidate) => candidate.id === "emp-04")
          ?.email
      ).toBe("new04@contoh.id")

    const duplicate = completeEmailChangeFromLink(initial, link, {
      email: "akun.lepas@contoh.id",
      confirmation: "akun.lepas@contoh.id",
      password: "rahasia",
    })
    expect(duplicate.ok).toBe(false)
    if (!duplicate.ok)
      expect(duplicate.body.errors.email).toEqual([
        "Email sudah digunakan akun lain.",
      ])

    expect(revokeActiveMemberEmailChangeLink(initial, link).ok).toBe(true)
    expect(
      issueActiveMemberEmailChangeLink(initial, "emp-04", {
        password: FIXTURE_WRONG_PASSWORD,
        token: fixtureToken("wrong-password"),
        viewerRole: "owner",
      }).ok
    ).toBe(false)
    expect(
      issueActiveMemberEmailChangeLink(initial, "emp-01", {
        password: "rahasia",
        token: fixtureToken("owner-self"),
        viewerRole: "owner",
      }).ok
    ).toBe(false)
    expect(
      issueActiveMemberEmailChangeLink(initial, "emp-02", {
        password: "rahasia",
        token: fixtureToken("owner-supervisor"),
        viewerRole: "owner",
      }).ok
    ).toBe(true)
    expect(
      issueActiveMemberEmailChangeLink(initial, "emp-04", {
        password: "rahasia",
        token: fixtureToken("supervisor-in-scope"),
        viewerRole: "supervisor",
      }).ok
    ).toBe(true)
    expect(
      issueActiveMemberEmailChangeLink(initial, "emp-06", {
        password: "rahasia",
        token: fixtureToken("supervisor-out-of-scope"),
        viewerRole: "supervisor",
      }).ok
    ).toBe(false)
    expect(
      issueActiveMemberEmailChangeLink(initial, "emp-02", {
        password: "rahasia",
        token: fixtureToken("supervisor-role"),
        viewerRole: "supervisor",
      }).ok
    ).toBe(false)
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

  it("shows the allowed email-link action to a Supervisor for an in-scope Employee", async () => {
    open("?state=tidak-berwenang&id=emp-04")
    expect(rowValue("Peran")).toBe("Karyawan")
    expect(
      within(access()).getByRole("button", {
        name: "Buat tautan ubah email",
      })
    ).toBeTruthy()
    expect(
      within(access()).queryByRole("button", { name: "Ubah peran" })
    ).toBeNull()
  })
})
