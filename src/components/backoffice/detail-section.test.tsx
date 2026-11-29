// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { DetailSection } from "./detail-section"

afterEach(cleanup)

describe("DetailSection", () => {
  it("is a region named by its overline heading", () => {
    render(
      <DetailSection id="akun" title="Akun & akses">
        <p>isi</p>
      </DetailSection>
    )
    const region = screen.getByRole("region", { name: "Akun & akses" })
    expect(region.getAttribute("data-detail-section")).toBe("akun")
    expect(region.className).toContain("gap-2")
    const heading = screen.getByRole("heading", { level: 3 })
    expect(heading.id).toBe("detail-akun")
    expect(heading.className).toContain("text-overline")
    expect(screen.getByText("isi")).toBeTruthy()
  })

  it("supports a custom id prefix and a heading action", () => {
    render(
      <DetailSection
        action={<button type="button">Ubah</button>}
        id="waktu"
        idPrefix="activity"
        title="Waktu"
      >
        <p>isi</p>
      </DetailSection>
    )
    expect(screen.getByRole("heading", { name: "Waktu" }).id).toBe(
      "activity-waktu"
    )
    expect(screen.getByRole("button", { name: "Ubah" })).toBeTruthy()
  })

  it("collapsible: a disclosure button that mounts content only when open", () => {
    render(
      <DetailSection
        collapsible
        contentId="history"
        id="riwayat"
        title="Riwayat · 2"
      >
        <p>baris</p>
      </DetailSection>
    )
    const toggle = screen.getByRole("button", { name: "Riwayat · 2" })
    expect(toggle.getAttribute("aria-expanded")).toBe("false")
    expect(toggle.getAttribute("aria-controls")).toBe("history")
    expect(screen.queryByText("baris")).toBeNull()
    fireEvent.click(toggle)
    expect(toggle.getAttribute("aria-expanded")).toBe("true")
    expect(screen.getByText("baris").parentElement?.id).toBe("history")
    expect(screen.getByRole("region", { name: "Riwayat · 2" })).toBeTruthy()
  })
})
