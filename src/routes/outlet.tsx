import { createFileRoute } from "@tanstack/react-router"

import { OutletPage } from "./outlet/-page"

export const Route = createFileRoute("/outlet")({
  head: () => ({ meta: [{ title: "Outlet | HadirinAja" }] }),
  component: OutletPage,
})
