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
} from "./-data"
import type { Employee } from "./-types"
import { KaryawanWorkspaceShell } from "./-workspace"

afterEach(cleanup)

/** 64 alphanumerics, exactly what the API hands back once. */
const TOKEN = "a1".repeat(32)
const LINK = `${window.location.origin}/activate#${TOKEN}`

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

const INVITED = {
  account: "invited" as const,
  invitationId: 5,
  invitedAt: "2026-11-29T01:00:00Z",
  expiresAt: "2099-01-01T00:00:00Z",
}

function snapshotWith(row: Employee): KaryawanSnapshot {
  return {
    tenantName: "Kopi Nusantara",
    outlets: [{ id: "7", apiId: 7, name: "Outlet Utara", businessUnitId: 3 }],
    employees: [row],
    looseMembers: [],
    resetsByEmployee: {},
    emailLinksByEmployee: {},
  }
}

/**
 * An API-shaped data source (no bootstrap, no email, no bulk): the roster
 * refetch returns the invited account WITHOUT the one-time token, like the
 * real GET /management/access does.
 */
function createSource(initial: Employee = employee()) {
  const clipboardWrite = vi.fn(async () => {})
  Object.defineProperty(window.navigator, "clipboard", {
    value: { writeText: clipboardWrite },
    configurable: true,
  })

  let roster = initial
  const createInvitation = vi.fn(async () => {
    roster = employee({ ...INVITED })
    return {
      ok: true as const,
      body: { email: "eka@example.test", activationToken: TOKEN },
    }
  })
  const reissueInvitation = vi.fn(async () => {
    roster = employee({ ...INVITED, invitationId: 6 })
    return {
      ok: true as const,
      body: { email: "eka@example.test", activationToken: TOKEN },
    }
  })
  const createEmployee = vi.fn(async () => {
    roster = employee({
      id: "9",
      apiId: 9,
      email: "budi@example.test",
      ...INVITED,
    })
    return {
      ok: true as const,
      body: employee({
        id: "9",
        apiId: 9,
        email: "budi@example.test",
        ...INVITED,
        activationToken: TOKEN,
      }),
    }
  })
  const stubClient: AccessClient = {
    changeRole: vi.fn(),
    replaceScope: vi.fn(),
    reissue: vi.fn(),
    createInvitation,
    setActive: vi.fn(),
    issueEmailChangeLink: vi.fn(),
    revokeEmailChangeLink: vi.fn(),
    copyEmailChangeLink: vi.fn(),
    cancelInvitation: vi.fn(),
    revokeMember: vi.fn(),
    issueReset: vi.fn(),
    revokeReset: vi.fn(),
    previewDeletion: vi.fn(),
    deletePermanently: vi.fn(),
    link: vi.fn(),
    unlink: vi.fn(),
  }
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
    todayDate: () => "2026-11-29",
    activationUrl: (token) => invitationLink(window.location.origin, token),
    resetUrl: () => null,
    emailChangeUrl: () => null,
    rekapHref: () => "#",
    previewProfile: vi.fn(),
    deleteProfile: vi.fn(),
    deleteIdentity: vi.fn(),
    archiveProfile: vi.fn(),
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
    createEmployee,
    updateProfile: vi.fn(),
    reissueInvitation,
    accessClient: () => stubClient,
  }
  return { clipboardWrite, source }
}

describe("Invitation link survives the roster refetch", () => {
  it("invite: the copy button and masked link stay after load wipes the token", async () => {
    const { clipboardWrite, source } = createSource()
    const setItem = vi.spyOn(Storage.prototype, "setItem")
    window.history.replaceState({}, "", "?tab=none&id=2")
    render(<KaryawanWorkspaceShell dataSource={source} viewerRole="owner" />)

    fireEvent.click(
      await screen.findByRole("button", { name: "Buat tautan undangan" })
    )

    // The refetched roster has no token, but the link UI is still there.
    await screen.findByRole("button", { name: "Salin tautan undangan" })
    expect(screen.getByText(/…\/activate#••••/).textContent).toContain(
      "· sekali pakai"
    )

    // The toast action copies the same link.
    fireEvent.click(screen.getByRole("button", { name: "Salin" }))
    await waitFor(() => expect(clipboardWrite).toHaveBeenCalledWith(LINK))

    // So does the section's copy button.
    fireEvent.click(
      screen.getByRole("button", { name: "Salin tautan undangan" })
    )
    await waitFor(() => expect(clipboardWrite).toHaveBeenCalledTimes(2))

    expect(setItem).not.toHaveBeenCalled()
    expect(window.localStorage.length).toBe(0)
    expect(window.sessionStorage.length).toBe(0)
  })

  it("reissue: the new link is copyable after the refetch", async () => {
    const { clipboardWrite, source } = createSource(employee({ ...INVITED }))
    window.history.replaceState({}, "", "?tab=pending&id=2")
    render(<KaryawanWorkspaceShell dataSource={source} viewerRole="owner" />)

    fireEvent.click(
      await screen.findByRole("button", { name: "Buat tautan undangan baru" })
    )

    const copy = await screen.findByRole("button", {
      name: "Salin tautan undangan",
    })
    fireEvent.click(copy)
    await waitFor(() => expect(clipboardWrite).toHaveBeenCalledWith(LINK))
  })

  it("add employee with email: the link is copyable once the sheet closes", async () => {
    const { clipboardWrite, source } = createSource()
    window.history.replaceState({}, "", "?tab=none&id=2")
    render(<KaryawanWorkspaceShell dataSource={source} viewerRole="owner" />)
    await screen.findByRole("button", { name: "Buat tautan undangan" })

    fireEvent.click(screen.getByRole("button", { name: "Tambah karyawan" }))
    const sheet = screen.getByRole("dialog")
    fireEvent.change(within(sheet).getByLabelText("Nama"), {
      target: { value: "Budi Santoso" },
    })
    fireEvent.change(within(sheet).getByLabelText("Email"), {
      target: { value: "budi@example.test" },
    })
    fireEvent.change(within(sheet).getByLabelText("Outlet utama"), {
      target: { value: "7" },
    })
    fireEvent.click(within(sheet).getByRole("button", { name: "Lanjut" }))

    fireEvent.click(
      within(sheet).getByRole("button", { name: "Tambah karyawan" })
    )

    const copy = await screen.findByRole("button", {
      name: "Salin tautan undangan",
    })
    fireEvent.click(copy)
    await waitFor(() => expect(clipboardWrite).toHaveBeenCalledWith(LINK))
  })

  it("drops the kept token once the account is accepted", async () => {
    const { clipboardWrite, source } = createSource()
    window.history.replaceState({}, "", "?tab=none&id=2")
    render(<KaryawanWorkspaceShell dataSource={source} viewerRole="owner" />)
    fireEvent.click(
      await screen.findByRole("button", { name: "Buat tautan undangan" })
    )
    await screen.findByRole("button", { name: "Salin tautan undangan" })

    // The invitation is accepted: the next roster no longer shows a link.
    ;(source.load as ReturnType<typeof vi.fn>).mockImplementation(async () => ({
      ok: true as const,
      body: snapshotWith(
        employee({
          ...INVITED,
          account: "active",
          membershipId: 102,
          activeSince: "2026-11-29T02:00:00Z",
        })
      ),
    }))
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }))

    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Salin tautan undangan" })
      ).toBeNull()
    )
    expect(screen.queryByText(/…\/activate#••••/)).toBeNull()
    expect(clipboardWrite).not.toHaveBeenCalled()
  })
})
