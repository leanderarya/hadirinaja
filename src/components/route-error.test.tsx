// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { isConnectionError, RouteError } from "./route-error"

let reloadSpy: ReturnType<typeof vi.fn>
let consoleErrorSpy: ReturnType<typeof vi.spyOn>
const originalLocation = window.location
const originalOnLine = navigator.onLine

function setOnLine(value: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value,
  })
}

beforeEach(() => {
  reloadSpy = vi.fn()
  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      ...originalLocation,
      reload: reloadSpy,
    },
  })
  setOnLine(true)
  document.title = "Outlet | HadirinAja"
  consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  consoleErrorSpy.mockRestore()
  Object.defineProperty(window, "location", {
    configurable: true,
    value: originalLocation,
  })
  setOnLine(originalOnLine)
})

describe("isConnectionError", () => {
  it.each([
    "Unable to preload CSS for http://127.0.0.1/assets/outlet-geofence-map-vh-t_kPv.css",
    "Failed to fetch dynamically imported module: http://127.0.0.1/assets/outlet.js",
    "error loading dynamically imported module: http://127.0.0.1/assets/outlet.js",
    "Importing a module script failed.",
  ])("classifies chunk/CSS load failure: %s", (message) => {
    expect(isConnectionError(new TypeError(message))).toBe(true)
  })

  it("does not classify plain Failed to fetch as a chunk failure when online", () => {
    expect(isConnectionError(new TypeError("Failed to fetch"))).toBe(false)
  })

  it("classifies unrelated errors as connection errors when offline", () => {
    setOnLine(false)
    expect(isConnectionError(new Error("Boom from loader"))).toBe(true)
  })
})

describe("RouteError", () => {
  it("renders Indonesian connection copy, hides technical details, logs error, and sets title without duplicating <title>", () => {
    const error = new Error(
      "Unable to preload CSS for http://127.0.0.1/assets/outlet-geofence-map-vh-t_kPv.css"
    )
    error.stack = "Error: secret\n    at secretFile.tsx:42:9"

    const { unmount } = render(<RouteError error={error} />)

    const main = screen.getByRole("alert")
    expect(main.tagName).toBe("MAIN")
    expect(
      screen.getByRole("heading", { name: "Halaman belum bisa dibuka" })
    ).toBeTruthy()
    expect(screen.getByText("Periksa koneksi, lalu coba lagi.")).toBeTruthy()

    const text = document.body.textContent ?? ""
    expect(text).not.toContain("Unable to preload CSS")
    expect(text).not.toContain("outlet-geofence-map")
    expect(text).not.toContain("secretFile.tsx")
    expect(text).not.toContain("Something went wrong")

    expect(consoleErrorSpy).toHaveBeenCalledWith(error)
    expect(document.title).toBe("Halaman belum bisa dibuka | HadirinAja")
    expect(document.head.querySelectorAll("title")).toHaveLength(1)

    const button = screen.getByRole("button", { name: "Coba lagi" })
    expect(button.className).toContain("min-h-11")
    expect(button.className).toContain("nexus:min-h-11")

    unmount()
    expect(document.title).toBe("Outlet | HadirinAja")
  })

  it("renders generic copy for plain Failed to fetch and other non-chunk errors when online", () => {
    const error = new TypeError("Failed to fetch")
    render(<RouteError error={error} />)

    expect(
      screen.getByRole("heading", {
        name: "Terjadi kendala saat membuka halaman",
      })
    ).toBeTruthy()
    expect(
      screen.getByText(
        "Coba lagi. Jika masih terjadi, hubungi admin organisasi Anda."
      )
    ).toBeTruthy()
    expect(document.body.textContent).not.toContain("Failed to fetch")
    expect(document.title).toBe(
      "Terjadi kendala saat membuka halaman | HadirinAja"
    )
  })

  it("renders connection copy when offline with an unrelated error", () => {
    setOnLine(false)
    render(<RouteError error={new Error("Unexpected database failure")} />)

    expect(
      screen.getByRole("heading", { name: "Halaman belum bisa dibuka" })
    ).toBeTruthy()
    expect(document.body.textContent).not.toContain(
      "Unexpected database failure"
    )
  })

  it("reloads exactly once on click and never automatically", () => {
    vi.useFakeTimers()
    render(
      <RouteError error={new Error("Importing a module script failed.")} />
    )

    vi.advanceTimersByTime(60_000)
    window.dispatchEvent(new Event("online"))
    expect(reloadSpy).not.toHaveBeenCalled()

    const button = screen.getByRole("button", { name: "Coba lagi" })
    fireEvent.click(button)
    expect(reloadSpy).toHaveBeenCalledTimes(1)
  })

  it("catches a rejected lazy route component via router defaultErrorComponent", async () => {
    const rootRoute = createRootRoute({
      component: () => <Outlet />,
    })
    const lazyFailRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/outlet",
      component: lazyRouteComponent(() =>
        Promise.reject(
          new Error(
            "Failed to fetch dynamically imported module: /assets/outlet-chunk.js"
          )
        )
      ),
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([lazyFailRoute]),
      defaultErrorComponent: RouteError,
      history: createMemoryHistory({ initialEntries: ["/outlet"] }),
    })

    render(<RouterProvider router={router} />)

    expect(
      await screen.findByRole("heading", { name: "Halaman belum bisa dibuka" })
    ).toBeTruthy()
    expect(document.body.textContent).not.toContain("Something went wrong")
    expect(document.body.textContent).not.toContain("outlet-chunk.js")
  })

  it("catches a rejected route loader via router defaultErrorComponent", async () => {
    const rootRoute = createRootRoute({
      component: () => <Outlet />,
    })
    const loaderFailRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/broken",
      loader: async () => {
        throw new Error("internal loader crash at secret.ts:12")
      },
      component: () => <div>Should not render</div>,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([loaderFailRoute]),
      defaultErrorComponent: RouteError,
      history: createMemoryHistory({ initialEntries: ["/broken"] }),
    })

    render(<RouterProvider router={router} />)

    expect(
      await screen.findByRole("heading", {
        name: "Terjadi kendala saat membuka halaman",
      })
    ).toBeTruthy()
    expect(document.body.textContent).not.toContain("Something went wrong")
    expect(document.body.textContent).not.toContain("secret.ts:12")
  })
})
