// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { Button } from "./button"
import { Input } from "./input"
import { NativeSelect, NativeSelectOption } from "./native-select"
import { Select, SelectTrigger, SelectValue } from "./select"

afterEach(cleanup)

describe("Nexus control-height scale", () => {
  it("gives Button one height scale: default 36, sm 32, lg 40", () => {
    render(
      <div>
        <Button>default</Button>
        <Button size="sm">sm</Button>
        <Button size="lg">lg</Button>
      </div>
    )
    const [def, sm, lg] = screen.getAllByRole("button")
    expect(def.className).toContain("nexus:h-9")
    expect(sm.className).toContain("nexus:h-8")
    expect(lg.className).toContain("nexus:h-10")
  })

  it("gives Input a default 36 and sm 32 / lg 40", () => {
    render(
      <div>
        <Input aria-label="default" />
        <Input aria-label="sm" size="sm" />
        <Input aria-label="lg" size="lg" />
      </div>
    )
    expect(screen.getByLabelText("default").className).toContain("nexus:h-9")
    expect(screen.getByLabelText("sm").className).toContain(
      "nexus:data-[size=sm]:h-8"
    )
    expect(screen.getByLabelText("lg").className).toContain(
      "nexus:data-[size=lg]:h-10"
    )
  })

  it("gives NativeSelect a default 36 and sm 32 / lg 40", () => {
    render(
      <div>
        <NativeSelect aria-label="default">
          <NativeSelectOption value="a">A</NativeSelectOption>
        </NativeSelect>
        <NativeSelect aria-label="sm" size="sm">
          <NativeSelectOption value="a">A</NativeSelectOption>
        </NativeSelect>
        <NativeSelect aria-label="lg" size="lg">
          <NativeSelectOption value="a">A</NativeSelectOption>
        </NativeSelect>
      </div>
    )
    expect(screen.getByLabelText("default").className).toContain("nexus:h-9")
    expect(screen.getByLabelText("sm").className).toContain(
      "nexus:data-[size=sm]:h-8"
    )
    expect(screen.getByLabelText("lg").className).toContain(
      "nexus:data-[size=lg]:h-10"
    )
  })

  it("gives SelectTrigger a default 36 and sm 32 / lg 40", () => {
    render(
      <Select defaultValue="a">
        <SelectTrigger aria-label="trigger" data-testid="trigger">
          <SelectValue />
        </SelectTrigger>
      </Select>
    )
    const trigger = screen.getByTestId("trigger")
    expect(trigger.className).toContain("nexus:data-[size=default]:h-9")
    expect(trigger.className).toContain("nexus:data-[size=sm]:h-8")
    expect(trigger.className).toContain("nexus:data-[size=lg]:h-10")
  })
})
