import { createFileRoute } from "@tanstack/react-router"
import { UiKitPage } from "@/components/ui-kit/ui-kit-page"
import { UI_KIT_DEFAULT_THEME } from "@/lib/backoffice-theme"

type UiKitSearch = { theme?: typeof UI_KIT_DEFAULT_THEME }

export const Route = createFileRoute("/ui-kit")({
  component: UiKitPage,
  validateSearch: (search: Record<string, unknown>): UiKitSearch =>
    search.theme === UI_KIT_DEFAULT_THEME
      ? { theme: UI_KIT_DEFAULT_THEME }
      : {},
})
