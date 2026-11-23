import { expect, it } from "vitest"
import {
  columnOrder,
  getVisibleColumnOrder,
  toggleVisibleColumn,
} from "./backoffice-overview-columns"

const row = {
  status: "Sudah ditinjau",
  employee: "Karyawan contoh 01",
  value: "1 sesi",
}
const labels = {
  status: "Status",
  employee: "Karyawan",
  value: "Jumlah sesi",
}

function renderedPairing(visibleColumns: readonly (keyof typeof row)[]) {
  const orderedColumns = getVisibleColumnOrder(visibleColumns)
  return {
    headers: orderedColumns.map((column) => labels[column]),
    cells: orderedColumns.map((column) => row[column]),
  }
}

it("keeps body cells paired when middle and first columns are hidden and restored", () => {
  let visible = [...columnOrder]
  expect(renderedPairing(visible)).toEqual({
    headers: ["Status", "Karyawan", "Jumlah sesi"],
    cells: ["Sudah ditinjau", "Karyawan contoh 01", "1 sesi"],
  })

  visible = toggleVisibleColumn(visible, "employee", false)
  expect(renderedPairing(visible)).toEqual({
    headers: ["Status", "Jumlah sesi"],
    cells: ["Sudah ditinjau", "1 sesi"],
  })
  visible = toggleVisibleColumn(visible, "employee", true)
  expect(renderedPairing(visible)).toEqual({
    headers: ["Status", "Karyawan", "Jumlah sesi"],
    cells: ["Sudah ditinjau", "Karyawan contoh 01", "1 sesi"],
  })

  visible = toggleVisibleColumn(visible, "status", false)
  expect(renderedPairing(visible)).toEqual({
    headers: ["Karyawan", "Jumlah sesi"],
    cells: ["Karyawan contoh 01", "1 sesi"],
  })
  visible = toggleVisibleColumn(visible, "status", true)
  expect(renderedPairing(visible)).toEqual({
    headers: ["Status", "Karyawan", "Jumlah sesi"],
    cells: ["Sudah ditinjau", "Karyawan contoh 01", "1 sesi"],
  })
})

it("does not allow hiding the final data column", () => {
  const remaining = toggleVisibleColumn(["value"], "value", false)
  expect(remaining).toEqual(["value"])
})
