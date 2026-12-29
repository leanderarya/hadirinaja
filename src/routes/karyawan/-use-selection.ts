import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import type { KaryawanDataSource, ProfileDeletionPreview } from "./-data"
import type { Employee, MonthSummary } from "./-types"
import type { UrlState } from "./-workspace-url"

export function useSelection({
  archivedMode,
  dataSource,
  isOwner,
  rows,
  setSaveError,
  setUrl,
  url,
}: {
  archivedMode: boolean
  dataSource: KaryawanDataSource
  isOwner: boolean
  rows: Employee[]
  setSaveError: Dispatch<SetStateAction<string>>
  setUrl: (next: Partial<UrlState>, replace?: boolean) => void
  url: UrlState
}) {
  const [profilePreviews, setProfilePreviews] = useState<
    Record<string, ProfileDeletionPreview>
  >({})
  /** Employee id whose deletion preview failed; loading is derived per id. */
  const [previewErrorId, setPreviewErrorId] = useState("")
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false)
  const [selection, setSelection] = useState<string[]>([])
  /** Month totals and the last check-in, from the summary endpoint. */
  const [summaries, setSummaries] = useState<Record<string, MonthSummary>>({})

  const selected = rows.find((employee) => employee.id === url.id) ?? rows[0]

  const selectedId = selected?.id ?? ""
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const selectedPreviewCached = Boolean(
    selectedId && profilePreviews[selectedId]
  )
  // Loading is derived for the employee on screen, so switching employees
  // while a request is in flight can never leave a stale "loading" behind.
  const previewLoading =
    isOwner &&
    !archivedMode &&
    Boolean(selectedId) &&
    !selectedPreviewCached &&
    previewErrorId !== selectedId
  const previewError = Boolean(selectedId) && previewErrorId === selectedId

  useEffect(() => {
    const employee = selectedRef.current
    const id = selectedId
    if (!isOwner || archivedMode || !employee || selectedPreviewCached) return
    if (employee.id !== id) return
    let current = true
    void Promise.resolve(dataSource.previewProfile(employee))
      .then((result) => {
        if (!current) return
        if (result?.ok) {
          setProfilePreviews((cache) => ({ ...cache, [id]: result.body }))
          setPreviewErrorId((failed) => (failed === id ? "" : failed))
        } else setPreviewErrorId(id)
      })
      .catch(() => {
        if (current) setPreviewErrorId(id)
      })
    return () => {
      current = false
    }
  }, [archivedMode, dataSource, isOwner, selectedId, selectedPreviewCached])

  // The detail header and "Presensi bulan ini" read from the summary endpoint.
  useEffect(() => {
    // The preview bootstrap already carries these totals.
    if (!selected || summaries[selected.id]) return
    const employee = selected
    void dataSource.monthSummary(employee).then((result) => {
      if (!result.ok) return
      setSummaries((current) =>
        current[employee.id]
          ? current
          : { ...current, [employee.id]: result.body }
      )
    })
  }, [dataSource, selected, summaries])

  /** The row the detail renders: the row itself plus any server summary. */
  const detailEmployee = useMemo(() => {
    if (!selected) return selected
    const summary = summaries[selected.id]
    if (!summary) return selected
    return {
      ...selected,
      lastAttendanceAt: summary.lastAttendanceAt,
      monthDays: summary.daysPresent,
      monthMinutes: summary.workedMinutes,
    }
  }, [selected, summaries])

  useEffect(() => {
    const id = selected?.id ?? ""
    if (id !== url.id) setUrl({ id }, true)
  }, [selected, setUrl, url.id])

  useEffect(() => {
    // Selection never survives rows leaving the visible list.
    setSelection((current) =>
      current.filter((id) => rows.some((row) => row.id === id))
    )
  }, [rows])

  const moveSelection = useCallback(
    (direction: 1 | -1) => {
      if (!rows.length) return
      const index = rows.findIndex((row) => row.id === selected?.id)
      const next = rows[(index + direction + rows.length) % rows.length]
      setSaveError("")
      setUrl({ id: next.id })
      document
        .getElementById(`karyawan-row-${next.id}`)
        ?.scrollIntoView?.({ block: "nearest" })
    },
    [rows, selected?.id, setSaveError, setUrl]
  )

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (
        target instanceof Element &&
        target.closest(
          "input, textarea, select, [role=dialog], [role=alertdialog], [role=tablist]"
        )
      )
        return
      const key = event.key.toLowerCase()
      if (key === "arrowdown" || key === "j") {
        event.preventDefault()
        moveSelection(1)
      } else if (key === "arrowup" || key === "k") {
        event.preventDefault()
        moveSelection(-1)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [moveSelection])

  return {
    detailEmployee,
    mobileDetailOpen,
    previewError,
    previewLoading,
    profilePreviews,
    selected,
    selection,
    setMobileDetailOpen,
    setPreviewErrorId,
    setProfilePreviews,
    setSelection,
  }
}
