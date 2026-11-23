// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { AttendanceOutcomeChart } from "./attendance-outcome-chart"

afterEach(cleanup)

describe("attendance outcome chart", () => {
  it("lists only statuses present in the period, in stable order", () => {
    render(
      <AttendanceOutcomeChart
        outcomes={{ potential_absence: 5, present: 86, leave: 7 }}
      />
    )

    const labels = screen
      .getAllByRole("listitem")
      .map((item) => item.textContent)
    expect(labels).toEqual(["Hadir86", "Cuti7", "Potensi tidak hadir5"])
  })

  it("shows the empty state when no status has a count", () => {
    render(<AttendanceOutcomeChart outcomes={{ present: 0, leave: 0 }} />)

    expect(
      screen.getByText("Belum ada catatan status pada periode ini.")
    ).toBeTruthy()
    expect(screen.queryByRole("listitem")).toBeNull()
  })

  it("announces loading only before any data arrives", () => {
    const { rerender } = render(
      <AttendanceOutcomeChart state="loading" outcomes={{}} />
    )
    expect(screen.getByRole("status").textContent).toBe(
      "Memuat status kehadiran…"
    )

    rerender(
      <AttendanceOutcomeChart state="loading" outcomes={{ present: 12 }} />
    )
    expect(screen.queryByRole("status")).toBeNull()
    expect(screen.getByText("Hadir")).toBeTruthy()
    expect(screen.getByText("12")).toBeTruthy()
  })

  it("separates a failed read from an empty period", () => {
    render(<AttendanceOutcomeChart state="error" outcomes={{}} />)

    expect(
      screen.getByText("Status kehadiran belum dapat ditampilkan.")
    ).toBeTruthy()
    expect(
      screen.queryByText("Belum ada catatan status pada periode ini.")
    ).toBeNull()
  })

  it("keeps an unknown status readable with a formatted label", () => {
    render(<AttendanceOutcomeChart outcomes={{ shift_swap_notice: 2 }} />)

    expect(screen.getByText("Shift swap notice")).toBeTruthy()
    expect(screen.getByText("2")).toBeTruthy()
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
    expect(screen.queryByText("75")).toBeNull()
  })
})
