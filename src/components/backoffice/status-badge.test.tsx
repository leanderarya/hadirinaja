// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import {
  STATUS_TONE_VARIANT,
  StatusBadge,
  type StatusTone,
} from "./status-badge"

afterEach(cleanup)

const ROUTES = join(process.cwd(), "src/routes")

function backofficeFiles(): string[] {
  const files: string[] = []
  const walk = (path: string) => {
    if (statSync(path).isDirectory()) {
      for (const name of readdirSync(path)) walk(join(path, name))
    } else if (/\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path)) {
      files.push(path)
    }
  }
  for (const name of readdirSync(ROUTES)) {
    if (name.startsWith("dev-backoffice-")) walk(join(ROUTES, name))
  }
  return files
}

describe("StatusBadge", () => {
  it("maps each tone to one Badge variant", () => {
    expect(STATUS_TONE_VARIANT).toEqual({
      success: "success",
      info: "info",
      warning: "warning",
      neutral: "neutral",
      muted: "outline",
    })
  })

  it.each(
    Object.keys(STATUS_TONE_VARIANT) as StatusTone[]
  )("renders text for tone %s", (tone) => {
    render(<StatusBadge tone={tone}>Status</StatusBadge>)
    const badge = screen.getByText("Status")
    expect(badge.getAttribute("data-tone")).toBe(tone)
    expect(badge.className.includes("text-muted-foreground")).toBe(
      tone === "muted" || tone === "neutral"
    )
  })

  it("forwards extra props", () => {
    render(
      <StatusBadge data-testid="badge" tone="info">
        Aturan khusus
      </StatusBadge>
    )
    expect(screen.getByTestId("badge").textContent).toBe("Aturan khusus")
  })

  it("backoffice previews render statuses through StatusBadge, not raw Badge", () => {
    expect(backofficeFiles().length).toBeGreaterThan(20)
    const offenders = backofficeFiles().filter((file) =>
      /<Badge\b/.test(readFileSync(file, "utf8"))
    )
    expect(offenders).toEqual([])
  })

  it("backoffice previews use colour tokens, not hex classes", () => {
    // Hari ini's chart/card hex values are replaced in the visual pass.
    const offenders = backofficeFiles().filter(
      (file) =>
        !file.endsWith("dev-backoffice-hari-ini.tsx") &&
        /\[#[0-9a-f]{3,8}\]/i.test(readFileSync(file, "utf8"))
    )
    expect(offenders).toEqual([])
  })
})
