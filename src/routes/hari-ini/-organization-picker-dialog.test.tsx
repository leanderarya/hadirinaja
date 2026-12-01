// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { apiRequest, logout } = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  logout: vi.fn().mockResolvedValue(undefined),
}))

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiRequest,
}))
vi.mock("@/components/management-sidebar", () => ({
  useLogout: () => ({ busy: false, error: "", logout }),
}))

import { ApiError, type AuthSession } from "@/lib/api"
import { OrganizationPickerDialog } from "./-organization-picker-dialog"

const memberships: AuthSession["memberships"] = [
  {
    id: 1,
    tenant: { id: 21, name: "Kopi Contoh" },
    roles: ["owner"],
  },
  {
    id: 2,
    tenant: { id: 22, name: "Teh Contoh" },
    roles: ["supervisor", "employee"],
  },
]

function authSession(activeMembershipId: number | null): AuthSession {
  return {
    user: { id: 5, name: "Sari", email: "sari@example.test" },
    features: { kiosk_enabled: false },
    memberships,
    active_membership:
      memberships.find((membership) => membership.id === activeMembershipId) ??
      null,
  }
}

const originalLocation = window.location

function renderPicker(options?: {
  activeId?: number | null
  required?: boolean
}) {
  return render(
    <OrganizationPickerDialog
      authSession={authSession(
        options?.activeId === undefined ? 1 : options.activeId
      )}
      onOpenChange={vi.fn()}
      open
      required={options?.required ?? false}
    />
  )
}

beforeEach(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...originalLocation, assign: vi.fn() },
  })
  apiRequest.mockReset()
  logout.mockClear()
})

afterEach(() => {
  cleanup()
  Object.defineProperty(window, "location", {
    configurable: true,
    value: originalLocation,
  })
})

describe("OrganizationPickerDialog", () => {
  it("marks the active organization without rendering it as a disabled button", () => {
    renderPicker()
    const name = screen.getByText("Kopi Contoh")
    const active = name.closest('[aria-current="true"]')
    expect(active).toBeTruthy()
    expect(active?.tagName).toBe("DIV")
    expect(active?.textContent).toContain("Owner")
    expect(active?.textContent).toContain("Sedang digunakan")
    expect(screen.queryByRole("button", { name: /Kopi Contoh/ })).toBeNull()
    expect(
      screen.getByRole("button", { name: /Tambah organisasi/ })
    ).toBeTruthy()
  })

  it("stacks dialog content and keeps required logout secondary", () => {
    renderPicker({ required: true, activeId: null })
    const dialog = screen.getByRole("dialog", { name: "Pilih organisasi" })
    const header = dialog.querySelector('[data-slot="dialog-header"]')
    const body = header?.nextElementSibling
    const logout = screen.getByRole("button", { name: "Keluar dari akun" })
    expect(dialog.className).toContain("flex-col")
    expect(dialog.className).not.toContain("grid-rows-")
    expect(body?.className).toContain("flex-1")
    expect(logout.className).toContain("hover:bg-accent")
    expect(logout.className).not.toContain("border-border bg-surface")

    fireEvent.keyDown(document, { key: "Escape" })
    expect(
      screen.getByRole("dialog", { name: "Pilih organisasi" })
    ).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Tutup" })).toBeNull()
  })

  it("does not offer organization creation without an Owner membership", () => {
    const supervisorSession = {
      ...authSession(2),
      memberships: [memberships[1]],
      active_membership: memberships[1],
    }
    render(
      <OrganizationPickerDialog
        authSession={supervisorSession}
        onOpenChange={vi.fn()}
        open
        required={false}
      />
    )
    expect(
      screen.queryByRole("button", { name: /Tambah organisasi/ })
    ).toBeNull()
  })

  it("switches organization and uses a full-page dashboard navigation", async () => {
    apiRequest.mockResolvedValue({ active_membership: memberships[1] })
    renderPicker()
    fireEvent.click(screen.getByRole("button", { name: /Teh Contoh/ }))
    await waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith("/auth/tenant", {
        method: "POST",
        body: { membership_id: 2 },
      })
    )
    expect(window.location.assign).toHaveBeenCalledWith("/hari-ini")
  })

  it("validates a blank name and creates an organization with a trimmed name", async () => {
    apiRequest.mockResolvedValue({
      active_membership: {
        id: 3,
        tenant: { id: 23, name: "Teh Poci" },
        roles: ["owner"],
      },
    })
    renderPicker()
    fireEvent.click(screen.getByRole("button", { name: /Tambah organisasi/ }))
    const input = screen.getByLabelText("Nama organisasi")
    const attendanceMode = screen.getByLabelText(
      "Cara absen"
    ) as HTMLSelectElement
    expect(attendanceMode.value).toBe("personal")
    expect(
      attendanceMode.querySelector<HTMLOptionElement>('option[value="kiosk"]')
        ?.disabled
    ).toBe(true)
    expect(
      attendanceMode.querySelector<HTMLOptionElement>('option[value="hybrid"]')
        ?.disabled
    ).toBe(true)
    fireEvent.click(screen.getByRole("button", { name: "Buat organisasi" }))
    expect(await screen.findByText("Nama organisasi wajib diisi.")).toBeTruthy()
    expect(apiRequest).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: "  Teh Poci  " } })
    fireEvent.click(screen.getByRole("button", { name: "Buat organisasi" }))
    await waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith("/auth/tenants", {
        method: "POST",
        body: {
          name: "Teh Poci",
          attendance_policy: {
            attendance_mode: "personal",
            require_personal_photo: false,
            auto_checkout_hours: 16,
            radius_meters: 100,
          },
        },
      })
    )
    expect(window.location.assign).toHaveBeenCalledWith("/outlet")
  })

  it("shows a server validation error under the name field", async () => {
    apiRequest.mockRejectedValue(
      new ApiError("Data tidak valid", 422, undefined, {
        name: ["Nama organisasi sudah digunakan."],
      })
    )
    renderPicker()
    fireEvent.click(screen.getByRole("button", { name: /Tambah organisasi/ }))
    fireEvent.change(screen.getByLabelText("Nama organisasi"), {
      target: { value: "Kopi Contoh" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Buat organisasi" }))
    expect(
      await screen.findByText("Nama organisasi sudah digunakan.")
    ).toBeTruthy()
    expect(window.location.assign).not.toHaveBeenCalled()
  })

  it("locks retry after an uncertain result until the list is refreshed", async () => {
    apiRequest
      .mockRejectedValueOnce(new Error("network failure"))
      .mockResolvedValueOnce({
        ...authSession(null),
        memberships: [
          ...memberships,
          {
            id: 3,
            tenant: { id: 23, name: "Teh Poci" },
            roles: ["owner"],
          },
        ],
        active_membership: {
          id: 3,
          tenant: { id: 23, name: "Teh Poci" },
          roles: ["owner"],
        },
      })
    renderPicker({ required: true, activeId: null })
    fireEvent.click(screen.getByRole("button", { name: /Tambah organisasi/ }))
    fireEvent.change(screen.getByLabelText("Nama organisasi"), {
      target: { value: "Teh Poci" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Buat organisasi" }))
    const retry = await screen.findByRole("button", {
      name: /Muat ulang daftar/,
    })
    expect(
      screen.getByRole("button", { name: "Buat organisasi" })
    ).toHaveProperty("disabled", true)
    fireEvent.click(retry)
    await waitFor(() =>
      expect(window.location.assign).toHaveBeenCalledWith("/outlet")
    )
    expect(apiRequest).toHaveBeenCalledTimes(2)
  })
})
