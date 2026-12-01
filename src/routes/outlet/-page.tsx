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

  return (
    <OutletWorkspace
      availableAttendanceModes={
        session.auth.available_attendance_modes ??
        (session.auth.features.kiosk_enabled
          ? ["personal", "kiosk", "hybrid"]
          : ["personal"])
      }
      readOnly={readOnly}
      source={source}
      systemPhotoRequired={
        session.auth.features.personal_photo_required ?? false
      }
    />
  )
}

export function OutletPage() {
  return (
    <BackofficePage activeRoute="outlet" title="Outlet">
      <OutletPageBody />
    </BackofficePage>
  )
}
