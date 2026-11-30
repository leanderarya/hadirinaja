// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { invitationLink } from "@/lib/invitation-link"
import type {
  AccessClient,
  KaryawanDataSource,
  KaryawanSnapshot,
  ProfileDeletionPreview,
} from "./-data"
import type { Employee } from "./-types"
import { KaryawanWorkspaceShell } from "./-workspace"

afterEach(cleanup)

function employee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: "2",
    apiId: 2,
    name: "QA Eka",
    email: "eka@example.test",
    phone: null,
    outletId: "7",
    effectiveFrom: "2026-09-01",
    role: "employee",
    scopeOutletIds: [],
    account: "none",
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

const preview = (row: Employee): ProfileDeletionPreview => ({
  mode: "archive",
  history: { attendance_days: 3 },
  active_sessions: 0,
  can_proceed: true,
  blocked_reason: null,
  employee: { id: row.apiId, name: row.name },
})

function createSource(initial: Employee[]) {
  let roster = initial
  const stubClient = new Proxy({}, { get: () => vi.fn() }) as AccessClient
  const previewProfile = vi.fn(async (row: Employee) => ({
    ok: true as const,
    body: preview(row),
  }))
  const archiveProfile = vi.fn(async (row: Employee) => {
    roster = roster.filter(({ id }) => id !== row.id)
    return { ok: true as const, body: null }
  })
  const source = {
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
    todayDate: () => "2026-11-30",
    activationUrl: (token: string) =>
      invitationLink(window.location.origin, token),
    resetUrl: () => null,
    emailChangeUrl: () => null,
    rekapHref: () => "#",
    previewProfile,
    deleteProfile: vi.fn(),
    archiveProfile,
    restoreProfile: vi.fn(),
    loadArchived: vi.fn(async () => ({ ok: true as const, body: [] })),
    load: vi.fn(async () => ({
      ok: true as const,
      body: snapshotWith(roster),
    })),
    monthSummary: async () => ({
      ok: true as const,
      body: { lastAttendanceAt: null, daysPresent: 0, workedMinutes: 0 },
    }),
    createEmployee: vi.fn(),
    updateProfile: vi.fn(),
    reissueInvitation: vi.fn(),
    accessClient: () => stubClient,
  } as unknown as KaryawanDataSource
  return { source, previewProfile, archiveProfile }
}

describe("Archive button after archiving another employee", () => {
  it("does not stay on 'Memeriksa riwayat…' for the next employee", async () => {
    const eka = employee()
    const budi = employee({ id: "3", apiId: 3, name: "QA Budi" })
    const { source, archiveProfile } = createSource([eka, budi])
    // Visit Budi first so his preview is cached, then go back to Eka.
    window.history.replaceState({}, "", "?tab=none&id=3")
    render(<KaryawanWorkspaceShell dataSource={source} viewerRole="owner" />)
    await screen.findByRole("button", { name: "Arsipkan karyawan" })
    fireEvent.click(screen.getAllByText("QA Eka")[0] as HTMLElement)
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Arsipkan karyawan" })
      ).toBeTruthy()
    )

    fireEvent.click(screen.getByRole("button", { name: "Arsipkan karyawan" }))
    fireEvent.click(await screen.findByRole("button", { name: "Arsipkan" }))
    await waitFor(() => expect(archiveProfile).toHaveBeenCalledTimes(1))

    // Budi is now on screen and can be archived right away.
    await waitFor(() => expect(screen.queryAllByText("QA Eka")).toHaveLength(0))
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Arsipkan karyawan" })
      ).toHaveProperty("disabled", false)
    )
    expect(screen.queryByText("Memeriksa riwayat…")).toBeNull()
  })
})
