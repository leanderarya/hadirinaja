// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { afterEach, describe, expect, it } from "vitest"

import { KpiTabs } from "./kpi-tabs"

afterEach(cleanup)

const ITEMS = [
  { id: "a", label: "Aktif", value: 9, hint: "tertua 3 hari" },
  { id: "b", label: "Menunggu", value: 3 },
  { id: "c", label: "Nonaktif", value: null, muted: true },
] as const

function Harness({ loading = false }: { loading?: boolean }) {
  const [selected, setSelected] = useState<"a" | "b" | "c">("a")
  return (
    <>
      <KpiTabs
        className="grid-cols-3"
        controls="daftar"
        idPrefix="kpi"
        items={ITEMS}
        label="Status"
        loading={loading}
        onSelect={setSelected}
        selected={selected}
      />
      <div id="daftar">{selected}</div>
    </>
  )
}

const tab = (name: string | RegExp) => screen.getByRole("tab", { name })

describe("KpiTabs", () => {
  it("renders one named tablist with label + value tabs", () => {
    render(<Harness />)
    expect(screen.getByRole("tablist", { name: "Status" })).toBeTruthy()
    expect(tab("Aktif 9").getAttribute("aria-selected")).toBe("true")
    expect(tab("Aktif 9").getAttribute("aria-controls")).toBe("daftar")
    expect(tab("Aktif 9").id).toBe("kpi-a")
    expect(tab("Nonaktif").textContent).toContain("—")
    expect(screen.getByText("tertua 3 hari")).toBeTruthy()
  })

  it("uses a roving tabindex and a 2 px ring on the selected tab", () => {
    render(<Harness />)
    expect(tab(/Aktif/).tabIndex).toBe(0)
    expect(tab(/Menunggu/).tabIndex).toBe(-1)
    expect(tab(/Aktif/).className).toContain("ring-2")
    expect(tab(/Menunggu/).className).not.toContain("ring-2")
  })

  it("Arrow/Home/End move focus and selection, wrapping at the ends", () => {
    render(<Harness />)
    fireEvent.keyDown(tab(/Aktif/), { key: "ArrowRight" })
    expect(tab(/Menunggu/).getAttribute("aria-selected")).toBe("true")
    expect(document.activeElement).toBe(tab(/Menunggu/))
    fireEvent.keyDown(tab(/Menunggu/), { key: "End" })
    expect(document.activeElement).toBe(tab(/Nonaktif/))
    fireEvent.keyDown(tab(/Nonaktif/), { key: "ArrowRight" })
    expect(tab(/Aktif/).getAttribute("aria-selected")).toBe("true")
    fireEvent.keyDown(tab(/Aktif/), { key: "ArrowLeft" })
    expect(tab(/Nonaktif/).getAttribute("aria-selected")).toBe("true")
    fireEvent.keyDown(tab(/Nonaktif/), { key: "Home" })
    expect(document.activeElement).toBe(tab(/Aktif/))
    expect(screen.getByText("a", { selector: "#daftar" })).toBeTruthy()
  })

  it("click selects", () => {
    render(<Harness />)
    fireEvent.click(tab(/Menunggu/))
    expect(tab(/Menunggu/).getAttribute("aria-selected")).toBe("true")
  })

  it("loading renders 92 px skeletons and no tabs", () => {
    const { container } = render(<Harness loading />)
    expect(screen.queryAllByRole("tab")).toHaveLength(0)
    expect(container.querySelectorAll(".h-\\[92px\\]")).toHaveLength(3)
  })
})
