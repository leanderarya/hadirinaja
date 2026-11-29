import { createFileRoute, notFound } from "@tanstack/react-router"
import { useDevState } from "@/components/backoffice/dev-state-popover"
import {
  EMAIL_CHANGE_MODE_OPTIONS,
  type EmailChangeMode,
  EmailChangePage,
} from "./dev-backoffice-ubah-email/-page"

const EMAIL_CHANGE_MODES = EMAIL_CHANGE_MODE_OPTIONS.map(({ id }) => id)

function DevEmailChangePreviewPage() {
  const [mode, changeMode] = useDevState<EmailChangeMode>(
    EMAIL_CHANGE_MODES,
    "form",
    "flow"
  )
  return <EmailChangePage devPreview mode={mode} onModeChange={changeMode} />
}

export const Route = createFileRoute("/dev-backoffice-ubah-email")({
  ssr: false,
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({ meta: [{ title: "Pratinjau ubah email | HadirinAja" }] }),
  component: DevEmailChangePreviewPage,
})
