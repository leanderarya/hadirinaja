// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AppInstallOptionView } from "./app-install-option"

afterEach(cleanup)

describe("AppInstallOptionView", () => {
  it("renders nothing when installed or unavailable in both variants", () => {
    const { container, rerender } = render(
      <AppInstallOptionView
        installState="unavailable"
        onInstall={() => undefined}
        variant="profile"
      />
    )
    expect(container.firstChild).toBeNull()

    rerender(
      <AppInstallOptionView
        installState="installed"
        onInstall={() => undefined}
        variant="profile"
      />
    )
    expect(container.firstChild).toBeNull()

    const listRender = render(
      <ul>
        <AppInstallOptionView
          installState="unavailable"
          onInstall={() => undefined}
          variant="lainnya"
        />
      </ul>
    )
    expect(listRender.container.querySelector("li")).toBeNull()

    listRender.rerender(
      <ul>
        <AppInstallOptionView
          installState="installed"
          onInstall={() => undefined}
          variant="lainnya"
        />
      </ul>
    )
    expect(listRender.container.querySelector("li")).toBeNull()
  })

  it("renders the profile row with min-h-12 and handles promptable and iOS states", () => {
    const onInstall = vi.fn()
    const { rerender } = render(
      <AppInstallOptionView
        installState="promptable"
        onInstall={onInstall}
        variant="profile"
      />
    )

    const button = screen.getByRole("button", { name: "Pasang aplikasi" })
    expect(button.className).toContain("min-h-12")
    fireEvent.click(button)
    expect(onInstall).toHaveBeenCalledTimes(1)

    rerender(
      <AppInstallOptionView
        installState="ios"
        onInstall={onInstall}
        variant="profile"
      />
    )
    const iosButton = screen.getByRole("button", { name: "Pasang aplikasi" })
    expect(iosButton.getAttribute("aria-expanded")).toBe("false")
    const controlsId = iosButton.getAttribute("aria-controls")
    expect(controlsId).toBeTruthy()

    fireEvent.click(iosButton)
    expect(iosButton.getAttribute("aria-expanded")).toBe("true")
    expect(onInstall).toHaveBeenCalledTimes(1)
    expect(
      screen.getByText("Buka menu Bagikan, lalu pilih Tambah ke Layar Utama.")
    ).toBeTruthy()
    expect(
      screen.getByText("Setelah dipasang, Anda mungkin perlu masuk lagi.")
    ).toBeTruthy()
    expect(document.getElementById(controlsId as string)).toBeTruthy()

    fireEvent.click(iosButton)
    expect(iosButton.getAttribute("aria-expanded")).toBe("false")
    expect(
      screen.queryByText("Buka menu Bagikan, lalu pilih Tambah ke Layar Utama.")
    ).toBeNull()
  })

  it("renders the lainnya Aplikasi card with 44px button in promptable and iOS states", () => {
    const onInstall = vi.fn()
    const { rerender } = render(
      <ul>
        <AppInstallOptionView
          installState="promptable"
          onInstall={onInstall}
          variant="lainnya"
        />
      </ul>
    )

    expect(screen.getByText("Aplikasi")).toBeTruthy()
    const installBtn = screen.getByRole("button", { name: "Pasang aplikasi" })
    expect(installBtn.className).toContain("min-h-11")
    expect(installBtn.className).toContain("nexus:min-h-11")
    fireEvent.click(installBtn)
    expect(onInstall).toHaveBeenCalledTimes(1)

    rerender(
      <ul>
        <AppInstallOptionView
          installState="ios"
          onInstall={onInstall}
          variant="lainnya"
        />
      </ul>
    )

    const iosBtn = screen.getByRole("button", { name: "Pasang aplikasi" })
    expect(iosBtn.getAttribute("aria-expanded")).toBe("false")
    fireEvent.click(iosBtn)
    expect(iosBtn.getAttribute("aria-expanded")).toBe("true")
    expect(
      screen.getByText("Buka menu Bagikan, lalu pilih Tambah ke Layar Utama.")
    ).toBeTruthy()
    expect(
      screen.getByText("Setelah dipasang, Anda mungkin perlu masuk lagi.")
    ).toBeTruthy()
  })
})
