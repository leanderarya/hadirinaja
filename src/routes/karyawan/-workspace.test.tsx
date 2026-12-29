// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type {
  AccessClient,
  KaryawanDataSource,
  KaryawanSnapshot,
  ProfileDeletionPreview,
} from "./-data"
import type { Employee } from "./-types"
import { KaryawanWorkspaceShell } from "./-workspace"

beforeEach(() => {
  window.history.replaceState({}, "", "/karyawan")
})

afterEach(cleanup)

function employee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: "1",
    apiId: 1,
    name: "QA Ani",
    email: "ani@example.test",
    phone: null,
    outletId: "7",
    effectiveFrom: "2026-09-01",
    role: "employee",
    scopeOutletIds: [],
    account: "active",
    membershipId: 101,
    lastAttendanceAt: null,
    monthDays: 0,
    monthMinutes: 0,
    ...overrides,
  }
}

function snapshotWith(rows: Employee[]): KaryawanSnapshot {
  return {
    tenantName: "Kopi Nusantara",
    outlets: [{ id: "7", apiId: 7, name: "Outlet Utara", businessUnitId: 3 }],
    employees: rows,
    looseMembers: [],
    resetsByEmployee: {},
    emailLinksByEmployee: {},
  }
}

function defaultPreview(row: Employee): ProfileDeletionPreview {
  return {
    mode: "archive",
    history: { attendance_days: 2 },
    identity_history: { attendance_days: 2 },
    history_dates: {},
    active_sessions: 0,
    can_proceed: true,
    blocked_reason: null,
    can_delete_identity: true,
    identity_blocked_reason: null,
    employee: { id: row.apiId, name: row.name },
  }
}

function createSource({
  initial,
  archived = [],
  onSetActive,
  onRestore,
}: {
  initial: Employee[]
  archived?: Employee[]
  onSetActive?: (row: Employee, isActive: boolean) => void
  onRestore?: (row: Employee) => void
}) {
  let roster = [...initial]
  let archivedRoster = [...archived]
  const setActive = vi.fn(async (row: Employee, isActive: boolean) => {
    onSetActive?.(row, isActive)
    roster = roster.map((item) =>
      item.id === row.id
        ? { ...item, account: isActive ? "active" : "deactivated" }
        : item
    )
    return { ok: true as const, body: null }
  })
  const restoreProfile = vi.fn(async (row: Employee) => {
    onRestore?.(row)
    archivedRoster = archivedRoster.filter((item) => item.id !== row.id)
    roster = [...roster, { ...row, archivedAt: null }]
    return { ok: true as const, body: null }
  })
  const load = vi.fn(async () => ({
    ok: true as const,
    body: snapshotWith(roster),
  }))
  const loadArchived = vi.fn(async () => ({
    ok: true as const,
    body: archivedRoster,
  }))
  const source: KaryawanDataSource = {
    capabilities: {
      phone: false,
      bulk: false,
      deactivateReason: false,
      knowsEffectiveFrom: false,
      emailSending: false,
      roleGuard: () => null,
      canIssueEmailChangeLink: () => false,
    },
    now: () => new Date(),
    todayDate: () => "2026-12-29",
    activationUrl: () => null,
    resetUrl: () => null,
    emailChangeUrl: () => null,
    rekapHref: () => "#",
    previewProfile: vi.fn(async (row: Employee) => ({
      ok: true as const,
      body: defaultPreview(row),
    })),
    deleteProfile: vi.fn(),
    deleteIdentity: vi.fn(),
    archiveProfile: vi.fn(),
    restoreProfile,
    loadArchived,
    load,
    monthSummary: async () => ({
      ok: true as const,
      body: { lastAttendanceAt: null, daysPresent: 0, workedMinutes: 0 },
    }),
    createEmployee: vi.fn(),
    updateProfile: vi.fn(),
    reissueInvitation: vi.fn(),
    accessClient: (row: Employee) =>
      ({
        ...new Proxy({}, { get: () => vi.fn() }),
        setActive: (isActive: boolean) => setActive(row, isActive),
      }) as unknown as AccessClient,
  }
  return {
    source,
    load,
    loadArchived,
    setActive,
    restoreProfile,
    setArchivedRoster: (next: Employee[]) => {
      archivedRoster = next
    },
  }
}

// The keyboard and popstate listeners are re-bound in passive effects, which can
// run after the DOM already shows the new row. Flush them before the next event.
async function settledHeading(name: string) {
  await screen.findByRole("heading", { name })
  await act(async () => {})
}

describe("KaryawanWorkspace safety net", () => {
  it("moves selection with ArrowDown, j, ArrowUp, and k, and wraps around", async () => {
    const ani = employee({ id: "1", apiId: 1, name: "QA Ani" })
    const budi = employee({ id: "2", apiId: 2, name: "QA Budi" })
    const cici = employee({ id: "3", apiId: 3, name: "QA Cici" })
    const { source } = createSource({ initial: [ani, budi, cici] })

    render(<KaryawanWorkspaceShell dataSource={source} viewerRole="owner" />)
    await settledHeading("QA Ani")

    fireEvent.keyDown(window, { key: "ArrowDown" })
    await settledHeading("QA Budi")
    expect(new URLSearchParams(window.location.search).get("id")).toBe("2")

    fireEvent.keyDown(window, { key: "j" })
    await settledHeading("QA Cici")
    expect(new URLSearchParams(window.location.search).get("id")).toBe("3")

    // Wraps from last row back to first.
    fireEvent.keyDown(window, { key: "ArrowDown" })
    await settledHeading("QA Ani")
    expect(new URLSearchParams(window.location.search).get("id")).toBe("1")

    // Wraps backwards from first row to last.
    fireEvent.keyDown(window, { key: "k" })
    await settledHeading("QA Cici")
    expect(new URLSearchParams(window.location.search).get("id")).toBe("3")

    fireEvent.keyDown(window, { key: "ArrowUp" })
    await settledHeading("QA Budi")
    expect(new URLSearchParams(window.location.search).get("id")).toBe("2")
  })

  it("ignores j/k/arrow shortcuts while typing inside interactive controls", async () => {
    const ani = employee({ id: "1", apiId: 1, name: "QA Ani" })
    const budi = employee({ id: "2", apiId: 2, name: "QA Budi" })
    const { source } = createSource({ initial: [ani, budi] })

    render(<KaryawanWorkspaceShell dataSource={source} viewerRole="owner" />)
    await settledHeading("QA Ani")

    const nameInput = screen.getByLabelText("Nama")
    fireEvent.keyDown(nameInput, { key: "j" })
    fireEvent.keyDown(nameInput, { key: "ArrowDown" })
    expect(screen.getByRole("heading", { name: "QA Ani" })).toBeTruthy()
    expect(new URLSearchParams(window.location.search).get("id")).toBe("1")

    const outletSelect = screen.getByLabelText("Outlet utama")
    fireEvent.keyDown(outletSelect, { key: "k" })
    fireEvent.keyDown(outletSelect, { key: "ArrowUp" })
    expect(screen.getByRole("heading", { name: "QA Ani" })).toBeTruthy()

    const tablist = screen.getByRole("tablist")
    fireEvent.keyDown(tablist, { key: "j" })
    expect(screen.getByRole("heading", { name: "QA Ani" })).toBeTruthy()

    fireEvent.keyDown(window, { key: "j", ctrlKey: true })
    expect(screen.getByRole("heading", { name: "QA Ani" })).toBeTruthy()

    // Also ignored when originating from a dialog.
    fireEvent.click(screen.getByRole("button", { name: "Tambah karyawan" }))
    const dialog = await screen.findByRole("dialog")
    fireEvent.keyDown(dialog, { key: "j" })
    expect(new URLSearchParams(window.location.search).get("id")).toBe("1")
  })

  it("restores tab and selected employee on browser back (popstate)", async () => {
    const ani = employee({
      id: "1",
      apiId: 1,
      name: "QA Ani",
      account: "active",
    })
    const budi = employee({
      id: "2",
      apiId: 2,
      name: "QA Budi",
      account: "deactivated",
      membershipId: 102,
    })
    const { source } = createSource({ initial: [ani, budi] })

    window.history.replaceState({}, "", "/karyawan?tab=active&id=1")
    render(<KaryawanWorkspaceShell dataSource={source} viewerRole="owner" />)
    await settledHeading("QA Ani")

    fireEvent.click(screen.getByRole("tab", { name: /Nonaktif/i }))
    await settledHeading("QA Budi")
    expect(new URLSearchParams(window.location.search).get("tab")).toBe(
      "deactivated"
    )
    expect(new URLSearchParams(window.location.search).get("id")).toBe("2")

    // Simulate browser Back to the previous URL entry.
    window.history.replaceState({}, "", "/karyawan?tab=active&id=1")
    fireEvent.popState(window)

    await settledHeading("QA Ani")
    expect(
      screen
        .getByRole("tab", { name: /^Aktif\b/i })
        .getAttribute("aria-selected")
    ).toBe("true")
  })

  it("reactivates a deactivated employee after confirmation", async () => {
    const budi = employee({
      id: "2",
      apiId: 2,
      name: "QA Budi",
      account: "deactivated",
      membershipId: 102,
    })
    const { source, setActive, load } = createSource({ initial: [budi] })

    window.history.replaceState({}, "", "/karyawan?tab=deactivated&id=2")
    render(<KaryawanWorkspaceShell dataSource={source} viewerRole="owner" />)
    await settledHeading("QA Budi")

    const loadCallsBefore = load.mock.calls.length
    fireEvent.click(
      screen.getByRole("button", { name: "Aktifkan kembali akses" })
    )
    const dialog = await screen.findByRole("alertdialog")
    expect(
      within(dialog).getByText("Aktifkan kembali akses QA Budi?")
    ).toBeTruthy()
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Aktifkan akses" })
    )

    await waitFor(() => expect(setActive).toHaveBeenCalledWith(budi, true))
    await screen.findByText("Akses QA Budi diaktifkan kembali")
    await waitFor(() =>
      expect(load.mock.calls.length).toBeGreaterThan(loadCallsBefore)
    )
  })

  it("restores an archived employee and returns to the active roster", async () => {
    const dodi = employee({
      id: "4",
      apiId: 4,
      name: "QA Dodi",
      account: "none",
      archivedAt: "2026-12-20T01:00:00Z",
    })
    const { source, restoreProfile, load, loadArchived } = createSource({
      initial: [],
      archived: [dodi],
    })

    render(<KaryawanWorkspaceShell dataSource={source} viewerRole="owner" />)
    await screen.findByRole("button", { name: "Arsip" })
    fireEvent.click(screen.getByRole("button", { name: "Arsip" }))

    await waitFor(() => expect(loadArchived).toHaveBeenCalledTimes(1))
    await screen.findByText("Arsip karyawan · 1")
    await settledHeading("QA Dodi")

    const loadCallsBefore = load.mock.calls.length
    fireEvent.click(screen.getByRole("button", { name: "Pulihkan karyawan" }))

    await waitFor(() => expect(restoreProfile).toHaveBeenCalledWith(dodi))
    await screen.findByText("Karyawan dipulihkan. Atur ulang outlet utamanya.")
    await waitFor(() =>
      expect(screen.queryByText("Arsip karyawan · 1")).toBeNull()
    )
    await waitFor(() =>
      expect(load.mock.calls.length).toBeGreaterThan(loadCallsBefore)
    )
  })

  it("reloads archived employees when clicking Muat ulang in archive mode", async () => {
    const dodi = employee({
      id: "4",
      apiId: 4,
      name: "QA Dodi",
      account: "none",
      archivedAt: "2026-12-20T01:00:00Z",
    })
    const eka = employee({
      id: "5",
      apiId: 5,
      name: "QA Eka",
      account: "none",
      archivedAt: "2026-12-21T01:00:00Z",
    })
    const { source, load, loadArchived, setArchivedRoster } = createSource({
      initial: [],
      archived: [dodi],
    })

    render(<KaryawanWorkspaceShell dataSource={source} viewerRole="owner" />)
    await screen.findByRole("button", { name: "Arsip" })
    fireEvent.click(screen.getByRole("button", { name: "Arsip" }))
    await screen.findByText("Arsip karyawan · 1")
    expect(loadArchived).toHaveBeenCalledTimes(1)

    const loadCallsBefore = load.mock.calls.length
    setArchivedRoster([dodi, eka])
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }))

    await waitFor(() => expect(loadArchived).toHaveBeenCalledTimes(2))
    await screen.findByText("Arsip karyawan · 2")
    expect(load.mock.calls.length).toBe(loadCallsBefore)
  })
})
