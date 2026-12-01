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
import { Route } from "./dev-backoffice-outlet"
import { validateOutlet } from "./dev-backoffice-outlet/-add-sheet"
import {
  clampRadius,
  OUTLETS,
  outsideCount,
} from "./dev-backoffice-outlet/-fixture"

const Page = Route.options.component as ComponentType

function open(search = "") {
  window.history.replaceState({}, "", `/dev-backoffice-outlet${search}`)
  return render(<Page />)
}

function detail() {
  return screen.getByRole("region", { name: "Rincian outlet" })
}

/** `useIsMobile` reads `innerWidth`, so a viewport is a width override. */
function setInnerWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: width,
  })
}

function setRadius(value: string) {
  const input = screen.getByLabelText("Radius absen") as HTMLInputElement
  fireEvent.change(input, { target: { value } })
  fireEvent.blur(input)
  return input
}

beforeEach(() => {
  window.history.replaceState({}, "", "/dev-backoffice-outlet")
})

afterEach(() => {
  cleanup()
  setInnerWidth(1024)
})

describe("development Outlet workspace", () => {
  it("clamps the radius to 10–500 m in steps of 5", () => {
    expect(clampRadius(5)).toBe(10)
    expect(clampRadius(73)).toBe(75)
    expect(clampRadius(900)).toBe(500)
    open("?id=utara")
    expect(setRadius("5").value).toBe("10")
    expect(screen.getByText("Minimal 10 m.")).toBeTruthy()
    expect(setRadius("900").value).toBe("500")
    expect(screen.getByText("Maksimal 500 m.")).toBeTruthy()
  })

  it("previews how many recent check-ins fall outside the new radius", () => {
    const utara = OUTLETS.find((outlet) => outlet.id === "utara")
    if (!utara) throw new Error("fixture")
    open("?id=utara")
    const consequence = () =>
      screen.getByTestId("radius-consequence").textContent
    const tone = () =>
      screen.getByTestId("radius-consequence").getAttribute("data-tone")
    expect(outsideCount(utara, 50)).toBe(2)
    expect(consequence()).toBe("2 karyawan di luar 50 m · 30 hari terakhir")
    expect(tone()).toBe("warning")
    setRadius("75")
    expect(consequence()).toBe("0 karyawan di luar 75 m · 30 hari terakhir")
    expect(tone()).toBe("neutral")
    setRadius("10")
    expect(consequence()).toBe(
      `${outsideCount(utara, 10)} karyawan di luar 10 m · 30 hari terakhir`
    )
  })

  it("edits photo and automatic checkout rules alongside radius", () => {
    open("?id=selatan")
    expect(screen.getByTestId("rule-source").textContent).toBe(
      "Aturan organisasi"
    )
    expect(screen.getByTestId("value-photoRequired").textContent).toBe("Wajib")
    expect(screen.getByTestId("value-forgotCheckoutHours").textContent).toBe(
      "16 jam"
    )
    expect(
      screen.getByRole("button", { name: "Atur khusus untuk Foto saat absen" })
    ).toBeTruthy()
    expect(
      screen.getByRole("button", {
        name: "Atur khusus untuk Absen keluar otomatis",
      })
    ).toBeTruthy()
    expect(
      screen.getByRole("button", { name: "Atur khusus untuk Cara absen" })
    ).toBeTruthy()
    fireEvent.click(
      screen.getByRole("button", { name: "Atur khusus untuk Foto saat absen" })
    )
    fireEvent.click(
      screen.getByRole("button", {
        name: "Atur khusus untuk Absen keluar otomatis",
      })
    )
    fireEvent.click(
      screen.getByRole("button", { name: "Atur khusus untuk Cara absen" })
    )
    expect(screen.getByRole("switch", { name: "Foto saat absen" })).toBeTruthy()
    expect(screen.getByLabelText("Absen keluar otomatis")).toBeTruthy()
    expect(screen.getByLabelText("Cara absen")).toBeTruthy()
    expect(screen.getByTestId("value-radiusMeters").textContent).toBe("100 m")
    expect(screen.getByTestId("inherit-radiusMeters").textContent).toBe(
      "Mengikuti organisasi"
    )
    expect(
      screen.getByRole("button", {
        name: "Ikuti organisasi untuk Foto saat absen",
      })
    ).toBeTruthy()
    expect(screen.queryByLabelText("Radius absen")).toBeNull()

    fireEvent.click(
      screen.getByRole("button", { name: "Atur khusus untuk Radius absen" })
    )
    expect(screen.getByTestId("inherit-radiusMeters").textContent).toBe(
      "Khusus outlet ini"
    )
    expect(
      (screen.getByLabelText("Radius absen") as HTMLInputElement).value
    ).toBe("100")

    cleanup()
    open("?id=timur")
    expect(
      (screen.getByLabelText("Absen keluar otomatis") as HTMLSelectElement)
        .value
    ).toBe("12")
  })

  it("edits an optional outlet address with a 500-character limit", () => {
    open("?id=utara")
    const address = screen.getByLabelText(
      "Alamat (opsional)"
    ) as HTMLTextAreaElement
    expect(address.value).toBe("Jl. Contoh Raya No. 12, Semarang")
    expect(address.maxLength).toBe(500)

    fireEvent.change(address, { target: { value: "Jl. Baru No. 8" } })
    expect(screen.getByRole("button", { name: "Simpan alamat" })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Simpan alamat" }))
    expect(
      (screen.getByLabelText("Alamat (opsional)") as HTMLTextAreaElement).value
    ).toBe("Jl. Baru No. 8")
    expect(screen.queryByRole("button", { name: "Simpan alamat" })).toBeNull()
    expect(
      within(screen.getByRole("list", { name: "Outlet" })).getByText(
        "Jl. Baru No. 8"
      )
    ).toBeTruthy()
  })

  it("hides lateness rules when the tenant has no schedules", () => {
    open("?id=selatan")
    expect(screen.queryByText("Toleransi terlambat")).toBeNull()
    cleanup()
    open("?id=org")
    expect(screen.queryByText("Toleransi terlambat")).toBeNull()
    expect(
      screen.getByRole("button", { name: "Info radius absen" })
    ).toBeTruthy()
    expect(screen.queryByText(/Akurasi GPS ponsel ikut dihitung/)).toBeNull()
  })

  it("schedules a change for tomorrow with a reason and keeps the current rule active", async () => {
    open("?id=utara")
    setRadius("75")
    const bar = screen.getByRole("region", { name: "Perubahan belum disimpan" })
    expect(
      (within(bar).getByLabelText("Berlaku mulai") as HTMLSelectElement).value
    ).toBe("tomorrow")
    fireEvent.click(
      within(bar).getByRole("button", { name: "Jadwalkan perubahan" })
    )
    expect(within(bar).getByRole("alert").textContent).toBe(
      "Isi alasan perubahan."
    )
    expect(screen.queryByTestId("scheduled-badge")).toBeNull()

    fireEvent.change(within(bar).getByLabelText("Alasan"), {
      target: { value: "Pelanggan parkir di luar mal" },
    })
    fireEvent.click(
      within(bar).getByRole("button", { name: "Jadwalkan perubahan" })
    )
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Radius Outlet Utara jadi 75 m mulai besok"
      )
    )
    expect(screen.getByTestId("scheduled-badge").textContent).toBe(
      "Perubahan terjadwal besok"
    )
    expect(
      screen.queryByRole("region", { name: "Perubahan belum disimpan" })
    ).toBeNull()
    // Current rule stays in force until tomorrow.
    expect(screen.getByTestId("radius-now").textContent).toBe(
      "Saat ini 50 m · 75 m mulai besok"
    )
    const row = within(screen.getByRole("list", { name: "Outlet" })).getByRole(
      "button",
      { name: /Outlet Utara/ }
    )
    expect(row.textContent).toContain("Radius 50 m")
    expect(row.textContent).toContain("Berubah besok")

    fireEvent.click(screen.getByRole("button", { name: /Riwayat perubahan/ }))
    const scheduled = document.querySelector("[data-change-status=scheduled]")
    expect(scheduled?.textContent).toContain("Terjadwal")
    expect(scheduled?.textContent).toContain("berlaku 27 Nov 2026")
    expect(scheduled?.textContent).toContain("Radius absen 50 m → 75 m")
    expect(
      document.querySelector("[data-change-status=active]")?.textContent
    ).toContain("berlaku 1 Okt 2026")
  })

  it("cancels a scheduled change and keeps the current rule", async () => {
    open("?id=utara")
    setRadius("75")
    fireEvent.change(screen.getByLabelText("Alasan"), {
      target: { value: "Uji pembatalan" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Jadwalkan perubahan" }))
    await waitFor(() =>
      expect(screen.getByTestId("scheduled-badge")).toBeTruthy()
    )

    fireEvent.click(screen.getByRole("button", { name: /Riwayat perubahan/ }))
    fireEvent.click(screen.getByRole("button", { name: "Batalkan perubahan" }))
    const dialog = await screen.findByRole("alertdialog")
    expect(dialog.textContent).toContain("Aturan saat ini tetap berlaku")
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Batalkan perubahan" })
    )
    await waitFor(() =>
      expect(screen.queryByTestId("scheduled-badge")).toBeNull()
    )
    expect(
      document.querySelector("[data-change-status=cancelled]")?.textContent
    ).toContain("Dibatalkan")
    expect(screen.getByRole("status").textContent).toContain(
      "Perubahan terjadwal dibatalkan"
    )
    expect(
      (screen.getByLabelText("Radius absen") as HTMLInputElement).value
    ).toBe("50")
  })

  it("opens the organization rules without a map", () => {
    open()
    fireEvent.click(screen.getByRole("button", { name: /Aturan organisasi/ }))
    const panel = detail()
    expect(
      within(panel).getByRole("heading", { name: "Aturan organisasi" })
    ).toBeTruthy()
    expect(
      screen.queryByRole("region", { name: /Peta batas lokasi/ })
    ).toBeNull()
    expect(screen.getByLabelText("Radius absen")).toBeTruthy()
    expect(screen.queryByText("Atur khusus")).toBeNull()
    expect(screen.getByTestId("radius-consequence").textContent).toBe(
      "2 karyawan di luar 100 m · 3 outlet · 30 hari terakhir"
    )
    expect(window.location.search).toContain("id=org")
  })

  it("validates the add-outlet sheet and selects the new outlet", async () => {
    expect(
      validateOutlet({
        name: "",
        address: "",
        coordinates: "x",
        radiusMeters: "5",
      })
    ).toEqual({
      name: "Isi nama outlet.",
      coordinates: "Tempel koordinat dengan format -6.9667, 110.4167.",
      radiusMeters: "Radius minimal 10 m.",
    })
    expect(
      validateOutlet({
        name: "Outlet Baru",
        address: "",
        coordinates: "-6.95, 110.42",
        radiusMeters: "50",
      })
    ).toEqual({})
    expect(
      validateOutlet({
        name: "Outlet Baru",
        address: "x".repeat(501),
        coordinates: "-6.95, 110.42",
        radiusMeters: "50",
      }).address
    ).toBe("Alamat maksimal 500 karakter.")
    open()
    fireEvent.click(screen.getAllByRole("button", { name: "Tambah outlet" })[0])
    const sheet = await screen.findByRole("dialog")
    const address = within(sheet).getByLabelText(
      "Alamat (opsional)"
    ) as HTMLTextAreaElement
    expect(address.maxLength).toBe(500)
    fireEvent.click(
      within(sheet).getByRole("button", { name: "Tambah outlet" })
    )
    expect(within(sheet).getByText("Isi nama outlet.")).toBeTruthy()
    fireEvent.change(within(sheet).getByLabelText("Nama outlet"), {
      target: { value: "Outlet Pelabuhan" },
    })
    fireEvent.change(within(sheet).getByLabelText("Alamat (opsional)"), {
      target: { value: "Jl. Contoh Pelabuhan 1" },
    })
    fireEvent.change(within(sheet).getByLabelText("Titik lokasi"), {
      target: { value: "-6.95, 110.42" },
    })
    fireEvent.click(
      within(sheet).getByRole("button", { name: "Tambah outlet" })
    )
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Outlet Pelabuhan" })
      ).toBeTruthy()
    )
    expect(screen.getByRole("status").textContent).toContain(
      "Outlet Pelabuhan ditambahkan"
    )
  })

  it("renders the Supervisor view read-only and scoped", () => {
    open("?state=tidak-berwenang")
    expect(screen.getByText(/Tampilan Supervisor, hanya baca/)).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Tambah outlet" })).toBeNull()
    const list = screen.getByRole("list", { name: "Outlet" })
    expect(
      within(list)
        .getAllByRole("button")
        .map((b) => b.id)
    ).toEqual(["outlet-row-org", "outlet-row-utara"])
    expect(screen.queryByLabelText("Radius absen")).toBeNull()
    expect(screen.getByTestId("value-radiusMeters").textContent).toBe("50 m")
    expect(screen.queryByRole("slider")).toBeNull()
    expect(screen.queryByRole("switch")).toBeNull()
    expect(screen.queryByLabelText("Alamat (opsional)")).toBeNull()
    expect(screen.queryByText(/\/500 karakter/)).toBeNull()
    expect(screen.queryByText("Atur khusus")).toBeNull()
    expect(screen.queryByText("Ikuti organisasi")).toBeNull()
  })

  it("covers empty, loading and failed states", () => {
    open("?state=kosong")
    expect(screen.getByText("Belum ada outlet")).toBeTruthy()
    expect(
      screen.getByRole("heading", { name: "Aturan organisasi" })
    ).toBeTruthy()
    cleanup()
    open("?state=memuat")
    expect(screen.getByRole("status", { name: "Memuat outlet…" })).toBeTruthy()
    cleanup()
    open("?state=gagal")
    expect(
      screen.getByText("Data outlet belum dapat dimuat. Coba lagi.")
    ).toBeTruthy()
  })

  it("opens the detail as a full-height sheet below md", () => {
    setInnerWidth(390)
    open("?id=utara")
    // The desktop column stays in the DOM but is hidden under `md`.
    expect(detail().className).toContain("hidden")
    const list = screen.getByRole("list", { name: "Outlet" })
    fireEvent.click(within(list).getAllByRole("button")[0])
    const drawer = screen.getByRole("dialog")
    expect(within(drawer).getByRole("button", { name: "Kembali" })).toBeTruthy()
    expect(drawer.getAttribute("aria-labelledby")).toBeTruthy()
    fireEvent.click(within(drawer).getByRole("button", { name: "Kembali" }))
    waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })
})
