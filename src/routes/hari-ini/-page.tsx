import {
  BackofficePage,
  BackofficePageBody,
} from "@/components/backoffice/backoffice-page"

/**
 * Hari ini (landing). T1 replaces `HariIniPageBody` with the attendance board.
 */
export function HariIniPage() {
  return (
    <BackofficePage activeRoute="hari-ini" title="Hari ini">
      <HariIniPageBody />
    </BackofficePage>
  )
}

export function HariIniPageBody() {
  return <BackofficePageBody label="Papan kehadiran hari ini" />
}
