import { useMemo } from "react"
import {
  BackofficePage,
  useBackofficePageSession,
} from "@/components/backoffice/backoffice-page"
import { createApiOutletSource } from "./-api"
import { OutletWorkspace } from "./-workspace"

/** Owner edits; Supervisor gets the same page read-only. */
export function OutletPageBody() {
  const session = useBackofficePageSession()
  const readOnly = !session.roles.includes("owner")
  const source = useMemo(() => createApiOutletSource(), [])

  return <OutletWorkspace readOnly={readOnly} source={source} />
}

export function OutletPage() {
  return (
    <BackofficePage activeRoute="outlet" title="Outlet">
      <OutletPageBody />
    </BackofficePage>
  )
}
