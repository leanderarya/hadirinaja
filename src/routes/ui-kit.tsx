import { createFileRoute, notFound } from "@tanstack/react-router"
import { UiKitPage } from "@/components/ui-kit/ui-kit-page"
import { UI_KIT_DEFAULT_THEME } from "@/lib/backoffice-theme"

type UiKitSearch = { theme?: typeof UI_KIT_DEFAULT_THEME }

export const Route = createFileRoute("/ui-kit")({
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  component: UiKitPage,
  validateSearch: (search: Record<string, unknown>): UiKitSearch =>
    search.theme === UI_KIT_DEFAULT_THEME
      ? { theme: UI_KIT_DEFAULT_THEME }
      : {},
})
