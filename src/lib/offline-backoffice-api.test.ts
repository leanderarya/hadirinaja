// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  installOfflineBackofficeApi,
  type OfflinePreviewMode,
} from "./offline-backoffice-api"

describe("offline backoffice API", () => {
  let realFetch: typeof fetch
  let realCalls: string[]

  beforeEach(() => {
    realCalls = []
    realFetch = vi.fn(async (input: RequestInfo | URL) => {
      realCalls.push(String(input))
      return { ok: true, status: 200, json: async () => ({}) } as Response
    }) as unknown as typeof fetch
    globalThis.fetch = realFetch
  })

  afterEach(() => {
    globalThis.fetch = realFetch
  })

  function install(mode: OfflinePreviewMode = "filled") {
    return installOfflineBackofficeApi(() => mode)
  }

  it("answers the three reports endpoints with sample data", async () => {
    install()

    const session = await (await fetch("/api/v1/auth/me")).json()
    expect(session).toMatchObject({
      active_membership: { tenant: { name: "Organisasi contoh" } },
    })

    const filters = await (
      await fetch("/api/v1/management/reports/filters")
    ).json()
    expect(filters).toMatchObject({ maximum_days: 31 })

    const dashboard = await (
      await fetch("/api/v1/management/reports/dashboard?from=2026-11-01")
    ).json()
    expect(dashboard.outcomes).toMatchObject({ present: 96 })
    expect(realCalls).toEqual([])
  })

  it("serves offline scheduling data for the preview route", async () => {
    const release = install()
    const shifts = await (
      await fetch("/api/v1/management/scheduling/outlets/901/shift-pattern")
    ).json()
    expect(shifts).toMatchObject({
      shifts: expect.arrayContaining([
        expect.objectContaining({ name: "Pagi contoh" }),
        expect.objectContaining({ name: "Sore contoh" }),
      ]),
    })

    const week = await (
      await fetch(
        "/api/v1/management/scheduling/planner/outlets/901/weeks/2026-11-23"
      )
    ).json()
    expect(week).toMatchObject({
      week_start: "2026-11-23",
      draft: {
        entries: expect.arrayContaining([
          expect.objectContaining({ status: "work" }),
        ]),
      },
    })
    expect(week.employees).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Karyawan Contoh A" }),
      ])
    )
    expect(realCalls).toEqual([])
    release()
  })

  it("serves the empty and failed states on request", async () => {
    const release = install("empty")
    const empty = await (
      await fetch("/api/v1/management/reports/dashboard")
    ).json()
    expect(empty.outcomes).toEqual({})

    release()
    install("failed")
    const failed = await fetch("/api/v1/management/reports/dashboard")
    expect(failed.status).toBe(500)
    expect(((await failed.json()) as { message: string }).message).toContain(
      "sengaja digagalkan"
    )
  })

  it("holds the loading state open", async () => {
    install("loading")

    const outcome = await Promise.race([
      fetch("/api/v1/management/reports/dashboard").then(() => "settled"),
      Promise.resolve("pending"),
    ])

    expect(outcome).toBe("pending")
  })

  it("leaves non-API requests alone and restores fetch on release", async () => {
    const release = install()

    await fetch("https://example.test/asset.png")
    expect(realCalls).toEqual(["https://example.test/asset.png"])

    const missing = await fetch("/api/v1/management/reports/unknown")
    expect(missing.status).toBe(404)

    release()
    expect(globalThis.fetch).toBe(realFetch)
  })

  it("serves the approvals queue read-only in every mode", async () => {
    let mode: OfflinePreviewMode = "filled"
    installOfflineBackofficeApi(() => mode)

    const queue = (await (
      await fetch("/api/v1/management/approvals?status=pending")
    ).json()) as { pending_count: number; requests: Array<{ type: string }> }
    expect(queue.pending_count).toBe(4)
    expect(queue.requests.map((item) => item.type)).toEqual([
      "attendance_correction",
      "leave",
      "overtime",
      "attendance_review",
    ])

    mode = "empty"
    const empty = (await (
      await fetch("/api/v1/management/approvals")
    ).json()) as { requests: unknown[] }
    expect(empty.requests).toEqual([])

    mode = "failed"
    expect((await fetch("/api/v1/management/approvals")).status).toBe(500)
    expect(realCalls).toEqual([])
  })

  it("never sends a write to the network, including review discovery", async () => {
    install()

    const csrf = await fetch("http://127.0.0.1:3010/sanctum/csrf-cookie")
    expect(csrf.status).toBe(204)

    const discover = await fetch(
      "/api/v1/management/attendance/reviews/discover",
      { method: "POST", body: "{}" }
    )
    expect(discover.status).toBe(200)
    expect(await discover.json()).toEqual({ discovered: 0 })

    for (const [path, method] of [
      ["/api/v1/management/approvals/9001/decision", "POST"],
      ["/api/v1/management/attendance/finalizations", "POST"],
      ["/api/v1/management/approvals/9001/reversal", "POST"],
      ["/api/v1/management/correction-evidence/retention", "PUT"],
    ] as const) {
      const response = await fetch(path, { method })
      expect(response.status).toBe(403)
    }

    expect(realCalls).toEqual([])
  })
})
