// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AttendanceBoard } from "@/components/backoffice/hari-ini/board"
import { AttendanceDetailSheet } from "@/components/backoffice/hari-ini/detail-sheet"
import type { BoardRow, OutletGroup } from "@/lib/backoffice/hari-ini"

afterEach(cleanup)

const lowAccuracyRow: BoardRow = {
  employee: { id: "11", name: "Budi Santoso", outlet_id: "3" },
  outlet: { id: "3", name: "Outlet Karangawen", radius_meters: 25 },
  presence: "bekerja",
  indicators: ["location_low_accuracy"],
  session: {
    id: "99",
    status: "active",
    check_in_at: "2026-12-15T01:00:00Z",
    check_out_at: null,
    indicators: ["location_low_accuracy"],
    check_in: {
      at: "2026-12-15T01:00:00Z",
      distance_meters: 28,
      accuracy_meters: 39,
      photo_available: false,
    },
    check_out: null,
  },
}

describe("Hari Ini low-accuracy indicator", () => {
  it("shows Akurasi rendah on the board row and as a chip in the detail sheet", () => {
    const groups: OutletGroup[] = [
      {
        outlet: lowAccuracyRow.outlet,
        total: 1,
        present: 1,
        rows: [lowAccuracyRow],
      },
    ]

    render(
      <>
        <AttendanceBoard
          emptyLabel="Kosong"
          groups={groups}
          now={new Date("2026-12-15T02:00:00Z")}
          onSelect={vi.fn()}
          photo={{}}
          selectedId="11"
        />
        <AttendanceDetailSheet
          canCorrect={false}
          date="2026-12-15"
          links={{ rekap: ({ employee }) => `/rekap?employee=${employee}` }}
          now={new Date("2026-12-15T02:00:00Z")}
          onClose={vi.fn()}
          photo={{}}
          row={lowAccuracyRow}
        />
      </>
    )

    const boardRow = document.querySelector('[data-employee="11"]')
    expect(boardRow?.textContent).toContain("Akurasi rendah")
    expect(boardRow?.textContent).not.toContain("Perlu dicek")

    const sheet = screen.getByRole("dialog")
    expect(
      within(sheet).getAllByText("Akurasi rendah").length
    ).toBeGreaterThanOrEqual(2)
  })
})
