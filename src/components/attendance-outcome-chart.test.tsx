// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { AttendanceOutcomeChart } from "./attendance-outcome-chart"

afterEach(cleanup)

describe("attendance outcome chart", () => {
  it("lists every status with its count in a stable order", () => {
    render(
      <AttendanceOutcomeChart
        outcomes={{ potential_absence: 5, present: 86, leave: 7 }}
      />
    )

    const rows = screen.getAllByRole("listitem")
    expect(rows).toHaveLength(8)
    expect(rows.map((row) => row.textContent)).toEqual([
      "Hadir86",
      "Kehadiran khusus0",
      "Cuti7",
      "Sakit0",
      "Izin0",
      "Belum ada hasil kehadiran0",
      "Potensi tidak hadir5",
      "Ketidakhadiran terkonfirmasi, menunggu penetapan hasil0",
    ])
  })

  it("keeps the layout and shows zero when the period has no records", () => {
    render(<AttendanceOutcomeChart outcomes={{}} />)

    const rows = screen.getAllByRole("listitem")
    expect(rows).toHaveLength(8)
    expect(rows[0].textContent).toContain("0")
    expect(screen.getByText("Hadir")).toBeTruthy()
    expect(
      screen.queryByText("Belum ada catatan status pada periode ini.")
    ).toBeNull()
  })

  it("switches between counts and shares of the period", () => {
    render(
      <AttendanceOutcomeChart
        outcomes={{ present: 75, potential_absence: 25 }}
      />
    )

    expect(screen.getByText("75")).toBeTruthy()
    expect(screen.getByText("25")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "Persentase" }))

    expect(screen.getByText("75%")).toBeTruthy()
    expect(screen.getByText("25%")).toBeTruthy()
    expect(screen.getAllByText("0%")).toHaveLength(6)
  })

  it("keeps an unknown status readable with a formatted label", () => {
    render(<AttendanceOutcomeChart outcomes={{ shift_swap_notice: 2 }} />)

    expect(screen.getByText("Shift swap notice")).toBeTruthy()
    expect(screen.getByText("2")).toBeTruthy()
  })
})
