import {
  BackofficePage,
  BackofficePageBody,
} from "@/components/backoffice/backoffice-page"

/**
 * Lainnya. T6 replaces `LainnyaPageBody` with the activity and link entries.
 */
export function LainnyaPage() {
  return (
    <BackofficePage activeRoute="lainnya" title="Lainnya">
      <LainnyaPageBody />
    </BackofficePage>
  )
}

export function LainnyaPageBody() {
  return <BackofficePageBody label="Lainnya" />
}
