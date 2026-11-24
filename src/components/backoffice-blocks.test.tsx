// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { Users } from "lucide-react"
import { afterEach, describe, expect, it } from "vitest"

import { PanelCard, RateBar, StatCard } from "./backoffice-blocks"

afterEach(cleanup)

describe("StatCard", () => {
  it("shows the label, value, hint and an accessible info trigger", () => {
    render(
      <StatCard
        hint="96 dari 120 hari kerja tercatat"
        icon={Users}
        info="Hari kerja dengan presensi sah dibagi hari kerja terjadwal."
        label="Tingkat kehadiran"
        value="80%"
      />
    )

    expect(screen.getByText("Tingkat kehadiran")).toBeTruthy()
    expect(screen.getByText("80%")).toBeTruthy()
    expect(screen.getByText("96 dari 120 hari kerja tercatat")).toBeTruthy()
    expect(
      screen.getByRole("button", { name: "Tentang Tingkat kehadiran" })
    ).toBeTruthy()
  })

  it("omits the info trigger when no definition is given", () => {
    render(<StatCard label="Tinjauan tertunda" value={3} />)

    expect(screen.queryByRole("button")).toBeNull()
  })
})

describe("PanelCard", () => {
  it("renders the title, description, actions and content", () => {
    render(
      <PanelCard
        actions={<button type="button">Lihat semua</button>}
        description="9 permintaan dalam periode."
        title="Persetujuan"
      >
        <p>Isi panel</p>
      </PanelCard>
    )

    expect(screen.getByText("Persetujuan")).toBeTruthy()
    expect(screen.getByText("9 permintaan dalam periode.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Lihat semua" })).toBeTruthy()
    expect(screen.getByText("Isi panel")).toBeTruthy()
  })
})

describe("RateBar", () => {
  it("exposes the ratio as a labelled progressbar", () => {
    render(<RateBar label="Keterisian shift Pagi" value={40} />)

    const bar = screen.getByRole("progressbar", {
      name: "Keterisian shift Pagi",
    })
    expect(bar.getAttribute("aria-valuenow")).toBe("40")
    expect(bar.getAttribute("aria-valuetext")).toBe("40%")
    expect(screen.getByText("40%")).toBeTruthy()
  })

  it("clamps out-of-range values and keeps custom value text", () => {
    render(<RateBar label="Keterisian" value={150} valueText="3 dari 2" />)

    const bar = screen.getByRole("progressbar", { name: "Keterisian" })
    expect(bar.getAttribute("aria-valuenow")).toBe("100")
    expect(bar.getAttribute("aria-valuetext")).toBe("3 dari 2")
  })
})
