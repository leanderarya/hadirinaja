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

  it("shows cross-outlet origin chip, reason, and note on the board row and detail sheet", () => {
    const crossRow: BoardRow = {
      employee: { id: "12", name: "Rani Bantu", outlet_id: "5" },
      outlet: { id: "5", name: "Outlet Kemang", radius_meters: 25 },
      presence: "bekerja",
      indicators: ["cross_outlet_checkin", "location_low_accuracy"],
      session: {
        id: "105",
        status: "active",
        check_in_at: "2026-12-15T01:15:00Z",
        check_out_at: null,
        home_outlet: { id: "3", name: "Outlet Pusat" },
        cross_outlet_reason: "lainnya",
        cross_outlet_note: "Menggantikan shift barista",
        indicators: ["cross_outlet_checkin", "location_low_accuracy"],
        check_in: {
          at: "2026-12-15T01:15:00Z",
          distance_meters: 12,
          accuracy_meters: 10,
          photo_available: false,
        },
        check_out: null,
      },
    }
    const groups: OutletGroup[] = [
      {
        outlet: crossRow.outlet,
        total: 1,
        present: 1,
        rows: [crossRow],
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
          selectedId="12"
        />
        <AttendanceDetailSheet
          canCorrect={false}
          date="2026-12-15"
          links={{ rekap: ({ employee }) => `/rekap?employee=${employee}` }}
          now={new Date("2026-12-15T02:00:00Z")}
          onClose={vi.fn()}
          photo={{}}
          row={crossRow}
        />
      </>
    )

    const boardRow = document.querySelector('[data-employee="12"]')
    expect(boardRow?.textContent).toContain("Beda outlet · dari Outlet Pusat")
    expect(boardRow?.textContent).toContain(
      "Lainnya · Menggantikan shift barista"
    )
    expect(boardRow?.textContent).toContain("Akurasi rendah")

    const sheet = screen.getByRole("dialog")
    expect(
      within(sheet).getByText("Beda outlet · dari Outlet Pusat")
    ).toBeTruthy()
    expect(
      within(sheet).getByText("Alasan: Lainnya — Menggantikan shift barista")
    ).toBeTruthy()
    expect(
      within(sheet).getAllByText("Akurasi rendah").length
    ).toBeGreaterThanOrEqual(2)
  })
})
