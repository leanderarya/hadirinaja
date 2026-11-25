// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { afterEach, describe, expect, it } from "vitest"

import { SelectableRow, selectableRowFrame } from "./selectable-row"

afterEach(cleanup)

function List() {
  const [selected, setSelected] = useState("a")
  return (
    <ul>
      {["a", "b"].map((id) => (
        <li key={id}>
          <SelectableRow
            className="pl-[13px]"
            onSelect={() => setSelected(id)}
            selected={selected === id}
          >
            Baris {id}
          </SelectableRow>
        </li>
      ))}
    </ul>
  )
}

const row = (name: string) => screen.getByRole("button", { name })

describe("SelectableRow", () => {
  it("marks only the selected row with aria-current", () => {
    render(<List />)
    expect(row("Baris a").getAttribute("aria-current")).toBe("true")
    expect(row("Baris b").getAttribute("aria-current")).toBeNull()
  })

  it("selects on click and on Enter (native button)", () => {
    render(<List />)
    fireEvent.click(row("Baris b"))
    expect(row("Baris b").getAttribute("aria-current")).toBe("true")
    expect(row("Baris a").getAttribute("aria-current")).toBeNull()
    // A real <button type="button"> turns Enter/Space into click.
    expect(row("Baris a").tagName).toBe("BUTTON")
    expect(row("Baris a").getAttribute("type")).toBe("button")
  })

  it("always reserves the 3 px accent so selection never shifts content", () => {
    render(<List />)
    for (const name of ["Baris a", "Baris b"]) {
      const classes = row(name).className.split(" ")
      expect(classes).toContain("border-l-[3px]")
      expect(classes).toContain("pl-[13px]")
    }
    expect(row("Baris a").className).toContain("border-l-primary")
    expect(row("Baris b").className).toContain("border-l-transparent")
    expect(row("Baris a").className).toContain("bg-muted/60")
    expect(row("Baris b").className).toContain("hover:bg-muted/40")
    expect(row("Baris a").className).toContain("motion-reduce:transition-none")
    expect(row("Baris a").className).toContain("-outline-offset-2")
  })

  it("keeps the accent when the caller adds a side border colour", () => {
    render(
      <SelectableRow
        className="border-t border-t-border"
        onSelect={() => {}}
        selected
      >
        Baris
      </SelectableRow>
    )
    expect(row("Baris").className).toContain("border-l-primary")
  })

  it("exposes the frame for rows that wrap extra controls", () => {
    expect(selectableRowFrame(false)).toContain("border-l-[3px]")
    expect(selectableRowFrame(true)).toContain("border-l-primary")
  })
})
