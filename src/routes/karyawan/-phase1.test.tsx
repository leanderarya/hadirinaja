// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { DeleteDialog } from "./-access-dialogs"
import { profilePutBody } from "./-api-data"
import type { AccessClient } from "./-data"
import { blockerSentence } from "./-deletion-copy"
import { EmployeeDetail } from "./-detail"
import { draftOf, isDraftDirty, nameValidationError } from "./-fixture"
import { StatusPill } from "./-status"
import type { Employee, EmployeeDraft, KaryawanOutlet } from "./-types"

afterEach(cleanup)

const OUTLETS: KaryawanOutlet[] = [
  { id: "7", apiId: 7, name: "Outlet Utara", businessUnitId: 3 },
  { id: "8", apiId: 8, name: "Outlet Selatan", businessUnitId: 3 },
]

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
    account: "active",
    membershipId: 102,
    lastAttendanceAt: null,
    monthDays: 0,
    monthMinutes: 0,
    ...overrides,
  }
}

function draft(overrides: Partial<EmployeeDraft> = {}): EmployeeDraft {
  return {
    name: "QA Eka",
    outletId: "7",
    effectiveFrom: "",
    phone: "",
    ...overrides,
  }
}

function stubClient(): AccessClient {
  return {
    changeRole: vi.fn(),
    replaceScope: vi.fn(),
    reissue: vi.fn(),
    createInvitation: vi.fn(),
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
}

function renderDetail({
  dirty = false,
  draft: draftValue = draft(),
  readOnly = false,
}: {
  dirty?: boolean
  draft?: EmployeeDraft
  readOnly?: boolean
} = {}) {
  const onDraftChange = vi.fn()
  const onSave = vi.fn()
  render(
    <EmployeeDetail
      access={{
        canIssueEmailChangeLink: false,
        client: stubClient(),
        emailChangeUrl: () => null,
        emailLink: undefined,
        employees: [],
        looseMembers: [],
        outlets: OUTLETS,
        emailSending: false,
        rekapHref: () => "#",
        reset: undefined,
        roleGuard: () => null,
        selfId: undefined,
        viewerRole: readOnly ? "supervisor" : "owner",
      }}
      actions={{
        onResend: () => {},
        onInvite: () => {},
        onCopyLink: () => {},
        onCopyResetLink: () => {},
        onDeactivate: () => {},
        onReactivate: () => {},
        onDraftChange,
        onSave,
        onDiscard: () => {},
        onArchive: () => {},
        onDeleteIdentity: () => {},
        onRestore: () => {},
        archived: false,
        archivePending: false,
      }}
      dirty={dirty}
      draft={draftValue}
      employee={employee()}
      pending=""
      readOnly={readOnly}
      saveError=""
      showPhone={false}
    />
  )
  return { onDraftChange, onSave }
}

describe("Nama field in Profil kerja", () => {
  it("is the first field, before Outlet utama", () => {
    renderDetail()
    const section = screen
      .getByRole("region", { name: /Profil kerja/i })
      .closest("section") as HTMLElement
    const nameLabel = section.querySelector('label[for="karyawan-name"]')
    const outletLabel = section.querySelector('label[for="karyawan-outlet"]')
    expect(nameLabel).toBeTruthy()
    expect(outletLabel).toBeTruthy()
    expect(
      nameLabel?.compareDocumentPosition(outletLabel as Node)
    ).toBeGreaterThan(0)
  })

  it("edits join the draft", () => {
    const { onDraftChange } = renderDetail()
    fireEvent.change(screen.getByLabelText("Nama"), {
      target: { value: "  Budi Santoso " },
    })
    expect(onDraftChange).toHaveBeenCalledWith({ name: "  Budi Santoso " })
  })

  it("saves the trimmed name with the unchanged outlet and today as effective_from", () => {
    const body = profilePutBody(
      employee(),
      draft({ name: "  Budi Santoso " }),
      OUTLETS
    )
    expect(body.name).toBe("Budi Santoso")
    expect(body.outlet_id).toBe(7)
    expect(body.business_unit_id).toBe(3)
    expect(body.effective_from).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it("blocks save while the name is empty and explains why", () => {
    renderDetail({ dirty: true, draft: draft({ name: "" }) })
    expect(screen.getByText("Nama wajib diisi")).toBeTruthy()
    expect(
      (
        screen.getByRole("button", {
          name: "Simpan perubahan",
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
  })

  it("rejects names longer than 120 characters", () => {
    expect(nameValidationError("a".repeat(121))).toBe(
      "Nama maksimal 120 karakter"
    )
    expect(nameValidationError("a".repeat(120))).toBe("")
    expect(nameValidationError("   ")).toBe("Nama wajib diisi")
  })

  it("a name-only change is dirty", () => {
    expect(
      isDraftDirty(employee(), draft({ name: "Budi" }), {
        knowsEffectiveFrom: false,
      })
    ).toBe(true)
    // Same trimmed name is not dirty, even with stray spaces.
    expect(
      isDraftDirty(employee(), draft({ name: "QA Eka  " }), {
        knowsEffectiveFrom: false,
      })
    ).toBe(false)
  })

  it("the name input is disabled for a Supervisor (read-only viewer)", () => {
    renderDetail({ readOnly: true })
    expect((screen.getByLabelText("Nama") as HTMLInputElement).disabled).toBe(
      true
    )
    expect(draftOf(employee()).name).toBe("QA Eka")
  })
})

describe("Hapus permanen dialog", () => {
  const blockers = {
    "attendance_events.employee_id": 142,
    "management_change_events.subject": 3,
  }

  function renderDelete({
    onPreview,
    canDeactivate = true,
  }: {
    onPreview: () => Promise<unknown>
    canDeactivate?: boolean
  }) {
    const onDeactivate = vi.fn()
    const onOpenChange = vi.fn()
    render(
      <DeleteDialog
        canDeactivate={canDeactivate}
        employee={employee()}
        onDelete={vi.fn()}
        onDeactivate={onDeactivate}
        onOpenChange={onOpenChange}
        onPreview={onPreview as never}
        open
      />
    )
    return { onDeactivate, onOpenChange }
  }

  it("shows the blocker sentence and no confirmation inputs", async () => {
    renderDelete({
      onPreview: () =>
        Promise.resolve({
          ok: true,
          body: {
            can_delete: false,
            blockers,
            employee_id: 2,
            global_login_preserved: true,
          },
        }),
    })
    await waitFor(() =>
      expect(screen.getByText(blockerSentence("QA Eka", blockers))).toBeTruthy()
    )
    expect(screen.getByRole("button", { name: "Tutup" })).toBeTruthy()
    expect(
      screen.getByRole("button", { name: "Nonaktifkan akses" })
    ).toBeTruthy()
    expect(screen.queryByText("Kata sandi Anda")).toBeNull()
    expect(document.getElementById("delete-password")).toBeNull()
  })

  it("hides the deactivate shortcut for a member that cannot be deactivated", async () => {
    renderDelete({
      canDeactivate: false,
      onPreview: () =>
        Promise.resolve({
          ok: true,
          body: {
            can_delete: false,
            blockers,
            employee_id: 2,
            global_login_preserved: true,
          },
        }),
    })
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Tutup" })).toBeTruthy()
    )
    expect(
      screen.queryByRole("button", { name: "Nonaktifkan akses" })
    ).toBeNull()
  })

  it("Nonaktifkan akses closes the dialog and opens the deactivate flow", async () => {
    const { onDeactivate, onOpenChange } = renderDelete({
      onPreview: () =>
        Promise.resolve({
          ok: true,
          body: {
            can_delete: false,
            blockers,
            employee_id: 2,
            global_login_preserved: true,
          },
        }),
    })
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Nonaktifkan akses" })
      ).toBeTruthy()
    )
    fireEvent.click(screen.getByRole("button", { name: "Nonaktifkan akses" }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onDeactivate).toHaveBeenCalled()
  })

  it("keeps the email + reason + password form when the member can be deleted", async () => {
    renderDelete({
      onPreview: () =>
        Promise.resolve({
          ok: true,
          body: {
            can_delete: true,
            blockers: {},
            employee_id: 2,
            global_login_preserved: true,
          },
        }),
    })
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Hapus permanen" })
      ).toBeTruthy()
    )
    expect(document.getElementById("delete-email")).toBeTruthy()
    expect(document.getElementById("delete-reason")).toBeTruthy()
    expect(document.getElementById("delete-password")).toBeTruthy()
  })

  it("shows a preview error with Coba lagi, then loads on retry", async () => {
    let failing = true
    renderDelete({
      onPreview: () =>
        failing
          ? Promise.resolve({
              ok: false,
              status: 500,
              message: "Server error",
              errors: {},
            })
          : Promise.resolve({
              ok: true,
              body: {
                can_delete: false,
                blockers,
                employee_id: 2,
                global_login_preserved: true,
              },
            }),
    })
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy())
    failing = false
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }))
    await waitFor(() =>
      expect(screen.getByText(blockerSentence("QA Eka", blockers))).toBeTruthy()
    )
  })
})

describe("Akses nonaktif badge", () => {
  it("shows for a deactivated account", () => {
    render(<StatusPill employee={employee({ account: "deactivated" })} />)
    expect(screen.getByText("Akses nonaktif")).toBeTruthy()
  })

  it("does not show for a revoked access (no account)", () => {
    render(
      <StatusPill
        employee={employee({ account: "none", accessRevoked: true })}
      />
    )
    expect(screen.getByText("Belum diundang")).toBeTruthy()
    expect(screen.queryByText("Akses nonaktif")).toBeNull()
  })
})
