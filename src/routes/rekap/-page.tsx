import {
  BackofficePage,
  BackofficePageBody,
} from "@/components/backoffice/backoffice-page"

/**
 * Rekap. T3 replaces `RekapPageBody` with the report toolbar and table.
 */
export function RekapPage() {
  return (
    <BackofficePage activeRoute="rekap" title="Rekap">
      <RekapPageBody />
    </BackofficePage>
  )
}

export function RekapPageBody() {
  return <BackofficePageBody label="Rekap kehadiran" />
}
