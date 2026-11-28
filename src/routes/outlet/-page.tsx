import {
  BackofficePage,
  BackofficePageBody,
} from "@/components/backoffice/backoffice-page"

/**
 * Outlet. T5 replaces `OutletPageBody` with the outlet list, detail and rules.
 */
export function OutletPage() {
  return (
    <BackofficePage activeRoute="outlet" title="Outlet">
      <OutletPageBody />
    </BackofficePage>
  )
}

export function OutletPageBody() {
  return <BackofficePageBody label="Daftar outlet" />
}
