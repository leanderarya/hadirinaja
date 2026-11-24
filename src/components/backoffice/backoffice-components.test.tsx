// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { Inbox } from "lucide-react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { DataTable, DataTablePagination, visiblePages } from "./data-table"
import { EmptyState } from "./empty-state"
import { FilterBar, FilterChip, FilterSearch } from "./filter-bar"
import { PageHeader } from "./page-header"

afterEach(cleanup)

type Row = { id: string; name: string }
const rows: Row[] = [
  { id: "1", name: "Karyawan Contoh A" },
  { id: "2", name: "Karyawan Contoh B" },
]
const columns = [{ id: "name", header: "Nama", cell: (row: Row) => row.name }]

describe("PageHeader", () => {
  it("shows the title as the page heading with its count and actions", () => {
    render(
      <PageHeader
        actions={<button type="button">Tambah karyawan</button>}
        count={12}
        description="Profil dan penempatan."
        title="Tim"
      />
    )
    expect(screen.getByRole("heading", { level: 1, name: "Tim" })).toBeTruthy()
    expect(screen.getByText("12")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Tambah karyawan" })).toBeTruthy()
  })
})

describe("FilterBar", () => {
  it("labels the search, removes a chip and clears all filters", () => {
    const onSearch = vi.fn()
    const onRemove = vi.fn()
    const onClearAll = vi.fn()
    render(
      <FilterBar onClearAll={onClearAll}>
        <FilterSearch
          label="Cari karyawan"
          onChange={onSearch}
          placeholder="Nama atau ID"
          value=""
        />
        <FilterChip label="Status" onRemove={onRemove} value="Menunggu" />
      </FilterBar>
    )
    fireEvent.change(screen.getByRole("searchbox", { name: "Cari karyawan" }), {
      target: { value: "Rani" },
    })
    expect(onSearch).toHaveBeenCalledWith("Rani")
    fireEvent.click(screen.getByRole("button", { name: "Hapus filter Status" }))
    expect(onRemove).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole("button", { name: "Hapus semua filter" }))
    expect(onClearAll).toHaveBeenCalledOnce()
  })

  it("hides the clear action when no filter is active", () => {
    render(
      <FilterBar>
        <span>Kontrol</span>
      </FilterBar>
    )
    expect(
      screen.queryByRole("button", { name: "Hapus semua filter" })
    ).toBeNull()
  })
})

describe("DataTable", () => {
  it("selects a row by click and by keyboard", () => {
    const onRowSelect = vi.fn()
    render(
      <DataTable
        caption="Daftar karyawan"
        columns={columns}
        getRowId={(row) => row.id}
        onRowSelect={onRowSelect}
        rowLabel={(row) => `Buka detail ${row.name}`}
        rows={rows}
        selectedRowId="2"
      />
    )
    const first = screen.getByRole("row", {
      name: "Buka detail Karyawan Contoh A",
    })
    fireEvent.click(first)
    fireEvent.keyDown(first, { key: "Enter" })
    expect(onRowSelect).toHaveBeenCalledTimes(2)
    expect(
      screen
        .getByRole("row", { name: "Buka detail Karyawan Contoh B" })
        .getAttribute("aria-selected")
    ).toBe("true")
  })

  it("renders skeleton rows while loading and the empty state without rows", () => {
    const { rerender, container } = render(
      <DataTable
        caption="Daftar karyawan"
        columns={columns}
        getRowId={(row) => row.id}
        loading
        loadingRows={3}
        rows={[]}
      />
    )
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(3)
    expect(
      container
        .querySelector('[data-slot="table-container"]')
        ?.getAttribute("aria-busy")
    ).toBe("true")

    rerender(
      <DataTable
        caption="Daftar karyawan"
        columns={columns}
        empty={<EmptyState icon={Inbox} title="Belum ada karyawan" />}
        getRowId={(row) => row.id}
        rows={[]}
      />
    )
    expect(screen.getByRole("status").textContent).toContain(
      "Belum ada karyawan"
    )
  })
})

describe("DataTablePagination", () => {
  it("disables previous on the first page and moves to the chosen page", () => {
    const onPageChange = vi.fn()
    render(
      <DataTablePagination
        onPageChange={onPageChange}
        page={1}
        pageCount={3}
        rangeLabel="1–8 dari 20 karyawan"
      />
    )
    expect(
      (
        screen.getByRole("button", {
          name: "Halaman sebelumnya",
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
    expect(
      screen
        .getByRole("button", { name: "Halaman 1" })
        .getAttribute("aria-current")
    ).toBe("page")
    fireEvent.click(screen.getByRole("button", { name: "Halaman 3" }))
    expect(onPageChange).toHaveBeenCalledWith(3)
  })

  it("collapses long ranges around the current page", () => {
    expect(visiblePages(1, 5)).toEqual([1, 2, 3, 4, 5])
    expect(visiblePages(1, 20)).toEqual([1, 2, "gap", 20])
    expect(visiblePages(10, 20)).toEqual([1, "gap", 9, 10, 11, "gap", 20])
    expect(visiblePages(20, 20)).toEqual([1, "gap", 19, 20])
  })
})

describe("EmptyState", () => {
  it("announces errors as alerts", () => {
    render(
      <EmptyState
        description="Periksa koneksi."
        icon={Inbox}
        title="Data belum dapat dimuat"
        tone="error"
      />
    )
    expect(screen.getByRole("alert").textContent).toContain(
      "Data belum dapat dimuat"
    )
  })
})
