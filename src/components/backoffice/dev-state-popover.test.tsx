// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  DEV_STATE_LABELS,
  DEV_STATES,
  type DevState,
  DevStatePopover,
  devStateOptions,
  readDevState,
  useDevState,
} from "./dev-state-popover"

beforeEach(() => {
  window.history.replaceState({}, "", "/dev-backoffice-contoh")
})
afterEach(cleanup)

let mounts = 0
function Body({ state }: { state: DevState }) {
  const [mountId] = useState(() => ++mounts)
  return (
    <p data-testid="body">
      {state}#{mountId}
    </p>
  )
}

function Preview() {
  const [state, setState] = useDevState(DEV_STATES, "berisi")
  return (
    <>
      <DevStatePopover
        onChange={setState}
        options={devStateOptions(DEV_STATES)}
        value={state}
      >
        <label>
          <input type="checkbox" /> Opsi tambahan
        </label>
      </DevStatePopover>
      <Body key={state} state={state} />
    </>
  )
}

function openPopover() {
  fireEvent.click(
    screen.getByRole("button", { name: "Pratinjau DEV, atur keadaan" })
  )
}

describe("DevStatePopover", () => {
  it("uses one trigger name and the shared state labels", () => {
    render(<Preview />)
    openPopover()
    const select = screen.getByLabelText("Keadaan pratinjau")
    expect(
      [...(select as HTMLSelectElement).options].map((option) => option.text)
    ).toEqual(DEV_STATES.map((id) => DEV_STATE_LABELS[id]))
    expect(screen.getByText("Opsi tambahan")).toBeTruthy()
  })

  it("writes ?state= on change, omits the default and remounts the body", () => {
    mounts = 0
    render(<Preview />)
    expect(screen.getByTestId("body").textContent).toBe("berisi#1")
    openPopover()
    fireEvent.change(screen.getByLabelText("Keadaan pratinjau"), {
      target: { value: "gagal" },
    })
    expect(window.location.search).toBe("?state=gagal")
    expect(screen.getByTestId("body").textContent).toBe("gagal#2")
    fireEvent.change(screen.getByLabelText("Keadaan pratinjau"), {
      target: { value: "berisi" },
    })
    expect(window.location.search).toBe("")
  })

  it("keeps other search params when writing the state", () => {
    window.history.replaceState({}, "", "/dev-backoffice-contoh?case=a")
    render(<Preview />)
    openPopover()
    fireEvent.change(screen.getByLabelText("Keadaan pratinjau"), {
      target: { value: "kosong" },
    })
    expect(window.location.search).toBe("?case=a&state=kosong")
  })

  it("reads a valid state from the URL and ignores unknown ones", () => {
    window.history.replaceState({}, "", "/x?state=memuat")
    expect(readDevState(DEV_STATES, "berisi")).toBe("memuat")
    window.history.replaceState({}, "", "/x?state=sebagian")
    expect(readDevState(DEV_STATES, "berisi")).toBe("berisi")
    expect(readDevState(["berisi", "sebagian"], "berisi")).toBe("sebagian")
  })
})
