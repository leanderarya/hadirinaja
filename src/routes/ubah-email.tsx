import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"
import {
  type EmailChangeMode,
  EmailChangePage,
} from "./dev-backoffice-ubah-email/-page"

function PublicEmailChangePage() {
  const [mode, setMode] = useState<EmailChangeMode>("form")
  return <EmailChangePage mode={mode} onModeChange={setMode} />
}

export const Route = createFileRoute("/ubah-email")({
  ssr: false,
  head: () => ({
    meta: [
      { name: "referrer", content: "no-referrer" },
      { title: "Ubah email | HadirinAja" },
    ],
  }),
  component: PublicEmailChangePage,
})
