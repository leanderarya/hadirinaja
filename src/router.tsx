import { createRouter as createTanStackRouter } from "@tanstack/react-router"
import { RouteError } from "./components/route-error"
import { routeTree } from "./routeTree.gen"

export function getRouter() {
  const router = createTanStackRouter({
    routeTree,

    defaultErrorComponent: RouteError,
    scrollRestoration: true,
    // Hover/focus warms a route's chunk (and its loader) so a click is instant.
    // A 30 s stale window keeps a hovered link from re-preloading on re-entry.
    defaultPreload: "intent",
    defaultPreloadStaleTime: 30_000,
  })

  return router
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
