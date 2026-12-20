import { TanStackDevtools } from "@tanstack/react-devtools"
import {
  ClientOnly,
  createRootRoute,
  HeadContent,
  Scripts,
  useRouterState,
} from "@tanstack/react-router"
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools"
import { Agentation } from "agentation"
import { lazy, Suspense, useEffect } from "react"

// The toast portal renders nothing until a toast fires; keeping it out of
// the entry chunk removes sonner from the first-paint critical path.
const Toaster = lazy(() =>
  import("@/components/ui/sonner").then((module) => ({
    default: module.Toaster,
  }))
)

import interLatinWoff2 from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url"
import {
  themeForLocation,
  useDefaultThemeClaimed,
} from "@/lib/backoffice-theme"
import { documentTitle } from "@/lib/document-title"
import "@/lib/pwa/install-prompt"
import { registerServiceWorker } from "@/lib/pwa/register"
import appCss from "../styles.css?url"

export const Route = createRootRoute({
  head: ({ matches }) => ({
    meta: [
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1",
      },
      {
        name: "color-scheme",
        content: "light",
      },
      {
        name: "theme-color",
        content: "#5347CE",
      },
      {
        title: documentTitle(matches.at(-1)?.pathname ?? "/"),
      },
      {
        name: "description",
        content:
          "HadirinAja membantu organisasi mengelola kehadiran dan operasional karyawan.",
      },
    ],
    links: [
      {
        rel: "icon",
        type: "image/svg+xml",
        href: "/favicon.svg",
      },
      {
        rel: "icon",
        href: "/favicon.ico",
        sizes: "16x16 32x32 48x48",
      },
      {
        rel: "manifest",
        href: "/manifest.json",
      },
      {
        rel: "apple-touch-icon",
        sizes: "180x180",
        href: "/icons/apple-touch-icon.png",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
      {
        // The latin subset carries the app text; warming it avoids a
        // font-swap round trip after the stylesheet lands.
        rel: "preload",
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
        href: interLatinWoff2,
      },
    ],
  }),
  notFoundComponent: () => (
    <main className="container mx-auto p-4 pt-16">
      <h1>404</h1>
      <p>Halaman yang diminta tidak ditemukan.</p>
    </main>
  ),
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  // Theme lives on <html> so portalled dialogs, popovers and toasts inherit it.
  const employeeShellMounted = useDefaultThemeClaimed()
  const pathTheme = useRouterState({
    select: (state) =>
      themeForLocation(
        state.location.pathname,
        (state.location.search as { theme?: unknown }).theme
      ),
  })
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const theme = employeeShellMounted ? undefined : pathTheme
  useEffect(() => {
    registerServiceWorker()
  }, [])
  return (
    <html
      className="light"
      data-theme={theme}
      lang="id"
      style={{ colorScheme: "light" }}
    >
      <head>
        <HeadContent />
      </head>
      <body>
        <ClientOnly fallback={null}>{children}</ClientOnly>
        <Suspense fallback={null}>
          <Toaster />
        </Suspense>
        {import.meta.env.DEV && (
          <Agentation
            className={`employee-review-feedback ${pathname.startsWith("/dev-backoffice-") ? "dev-backoffice-review-feedback" : ""}`}
          />
        )}
        <TanStackDevtools
          config={{
            position: "bottom-left",
            triggerHidden: true,
          }}
          plugins={[
            {
              name: "Tanstack Router",
              render: <TanStackRouterDevtoolsPanel />,
            },
          ]}
        />
        <Scripts />
      </body>
    </html>
  )
}
