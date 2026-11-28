import {
  BackofficePage,
  BackofficePageBody,
} from "@/components/backoffice/backoffice-page"

/**
 * Perlu ditindak. T2 replaces `PerluDitindakPageBody` with the queue and detail.
 */
export function PerluDitindakPage() {
  return (
    <BackofficePage activeRoute="perlu-ditindak" title="Perlu ditindak">
      <PerluDitindakPageBody />
    </BackofficePage>
  )
}

export function PerluDitindakPageBody() {
  return <BackofficePageBody label="Antrean perlu ditindak" />
}
