// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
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
  identity_history: { attendance_days: 3 },
  history_dates: {
    attendance_days: { first_date: "2026-11-01", last_date: "2026-11-30" },
  },
  active_sessions: 0,
  can_proceed: true,
  blocked_reason: null,
  can_delete_identity: true,
  identity_blocked_reason: null,
  employee: { id: row.apiId, name: row.name },
})

function createSource(
  initial: Employee[],
  previewOverrides: Partial<ProfileDeletionPreview> = {}
) {
  let roster = initial
  const stubClient = new Proxy({}, { get: () => vi.fn() }) as AccessClient
  const previewProfile = vi.fn(async (row: Employee) => ({
    ok: true as const,
    body: { ...preview(row), ...previewOverrides },
  }))
  const archiveProfile = vi.fn(async (row: Employee) => {
    roster = roster.filter(({ id }) => id !== row.id)
    return { ok: true as const, body: null }
  })
  const deleteIdentity = vi.fn(async (row: Employee) => {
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
    deleteIdentity,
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
  return { source, previewProfile, archiveProfile, deleteIdentity }
}

describe("Archive button after archiving another employee", () => {
  it("requires a case-insensitive typed name before deleting identity", async () => {
    const eka = employee()
    const { source, deleteIdentity } = createSource([eka])
    window.history.replaceState({}, "", "?tab=none&id=2")
    render(<KaryawanWorkspaceShell dataSource={source} viewerRole="owner" />)

    fireEvent.click(
      await screen.findByRole("button", { name: "Hapus permanen…" })
    )
    expect(
      await screen.findByText(/Riwayat yang tetap tercatat tanpa nama:/)
    ).toBeTruthy()
    expect(await screen.findByText(/3 hari absen \(1–30 Nov\)/)).toBeTruthy()
    const dialog = screen.getByRole("alertdialog")
    const confirm = within(dialog).getByLabelText(
      "Ketik nama karyawan untuk mengonfirmasi"
    )
    const remove = within(dialog).getByRole("button", {
      name: "Hapus permanen",
    })
    expect(remove).toHaveProperty("disabled", true)
    fireEvent.change(confirm, { target: { value: "  qa eka  " } })
    expect(remove).toHaveProperty("disabled", false)
    fireEvent.click(remove)
    await waitFor(() =>
      expect(deleteIdentity).toHaveBeenCalledWith(eka, "QA Eka")
    )
  })

  it("shows only a close action when identity deletion is blocked", async () => {
    const eka = employee()
    const { source, deleteIdentity } = createSource([eka], {
      can_delete_identity: false,
      identity_blocked_reason: "Cabut peran Owner/Supervisor dulu",
    })
    window.history.replaceState({}, "", "?tab=none&id=2")
    render(<KaryawanWorkspaceShell dataSource={source} viewerRole="owner" />)

    fireEvent.click(
      await screen.findByRole("button", { name: "Hapus permanen…" })
    )
    const dialog = await screen.findByRole("alertdialog")
    expect(
      within(dialog).getByText(
        "Cabut peran Owner/Supervisor dulu di Akun & akses."
      )
    ).toBeTruthy()
    expect(within(dialog).getByText(/3 hari absen \(1–30 Nov\)/)).toBeTruthy()
    expect(
      within(dialog).queryByLabelText("Ketik nama karyawan untuk mengonfirmasi")
    ).toBeNull()
    expect(
      within(dialog).queryByRole("button", { name: "Hapus permanen" })
    ).toBeNull()
    expect(within(dialog).getByRole("button", { name: "Tutup" })).toBeTruthy()
    expect(deleteIdentity).not.toHaveBeenCalled()
  })

  it("does not reopen the archive dialog after canceling identity deletion", async () => {
    const eka = employee()
    const { source } = createSource([eka])
    window.history.replaceState({}, "", "?tab=none&id=2")
    render(<KaryawanWorkspaceShell dataSource={source} viewerRole="owner" />)

    fireEvent.click(
      await screen.findByRole("button", { name: "Hapus permanen…" })
    )
    const dialog = await screen.findByRole("alertdialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }))
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
  })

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
