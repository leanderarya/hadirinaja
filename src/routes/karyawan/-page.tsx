import {
  BackofficePage,
  BackofficePageBody,
} from "@/components/backoffice/backoffice-page"

/**
 * Karyawan. T4 replaces `KaryawanPageBody` with the roster and access dialogs.
 */
export function KaryawanPage() {
  return (
    <BackofficePage activeRoute="karyawan" title="Karyawan">
      <KaryawanPageBody />
    </BackofficePage>
  )
}

export function KaryawanPageBody() {
  return <BackofficePageBody label="Daftar karyawan" />
}
