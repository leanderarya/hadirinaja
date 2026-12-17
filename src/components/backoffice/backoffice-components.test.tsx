// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { Inbox } from "lucide-react"
import { afterEach, describe, expect, it } from "vitest"

import { EmptyState } from "./empty-state"
import { PageHeader } from "./page-header"

afterEach(cleanup)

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
