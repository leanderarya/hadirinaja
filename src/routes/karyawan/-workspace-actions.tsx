import { Archive, RefreshCw, UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"

export function WorkspaceActions({
  archivedMode,
  disabled,
  onAdd,
  onReload,
  onToggleArchived,
}: {
  archivedMode: boolean
  disabled: boolean
  onAdd: (event: { currentTarget: EventTarget | null }) => void
  onReload: () => void
  onToggleArchived: () => void
}) {
  return (
    <>
      <Button onClick={onToggleArchived} type="button" variant="outline">
        <Archive aria-hidden="true" data-icon="inline-start" />
        {archivedMode ? "Kembali ke aktif" : "Arsip"}
      </Button>
      <Button
        disabled={disabled}
        onClick={onReload}
        type="button"
        variant="outline"
      >
        <RefreshCw aria-hidden="true" data-icon="inline-start" />
        Muat ulang
      </Button>
      <Button disabled={disabled} onClick={onAdd} type="button">
        <UserPlus aria-hidden="true" data-icon="inline-start" />
        Tambah karyawan
      </Button>
    </>
  )
}
