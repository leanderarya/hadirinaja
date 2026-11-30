import { useState } from "react"
import { ActivityDetail, ActivityPanel, auditEntryKey } from "./-activity"
import { EntryCards, type KioskCardModel } from "./-entries"
import type {
  ActivityDetailEntry,
  AuditEntry,
  RoleSummary,
  Simulation,
} from "./-types"

/**
 * The shared Lainnya body: summary cards plus the read-only activity panel and
 * its side detail. Both the DEV preview and the production page render this
 * exact component; only the data source and layout wrapper differ.
 */
export function LainnyaWorkspace({
  simulation,
  entries,
  activityCount,
  readOnly,
  scopeCaption,
  roleSummary,
  organizationName,
  onRenameOrganization,
  kiosk,
  accessHref,
  scheduleMode,
  onRetry,
  onOpenDetail,
  onCloseDetail,
}: {
  simulation: Simulation
  entries: AuditEntry[]
  activityCount: number | null
  readOnly: boolean
  scopeCaption: string | null
  roleSummary: RoleSummary
  organizationName?: string
  onRenameOrganization?: () => void
  kiosk?: KioskCardModel | null
  accessHref?: string
  scheduleMode?: "explain" | "text"
  onRetry: () => void
  /** Resolves the row's detail response; the sheet opens immediately. */
  onOpenDetail: (entry: AuditEntry) => Promise<ActivityDetailEntry | null>
  onCloseDetail: () => void
}) {
  const [selected, setSelected] = useState<ActivityDetailEntry | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  async function openDetail(entry: AuditEntry) {
    setSelected({ ...entry, details: null })
    setDetailLoading(true)
    try {
      const detail = await onOpenDetail(entry)
      if (detail) setSelected(detail)
    } finally {
      setDetailLoading(false)
    }
  }

  function closeDetail() {
    setSelected(null)
    setDetailLoading(false)
    onCloseDetail()
  }

  return (
    <>
      <EntryCards
        accessHref={accessHref}
        activityCount={activityCount}
        kiosk={kiosk}
        loading={simulation === "memuat"}
        onRenameOrganization={onRenameOrganization}
        organizationName={organizationName}
        readOnly={readOnly}
        roleSummary={roleSummary}
        scheduleMode={scheduleMode}
      />

      <section
        aria-labelledby="lainnya-panel-title"
        className="min-h-0 flex-1"
        id="lainnya-panel"
      >
        <ActivityPanel
          entries={entries}
          onRetry={onRetry}
          onSelect={(entry) => void openDetail(entry)}
          scopeCaption={scopeCaption}
          selectedKey={selected ? auditEntryKey(selected) : null}
          simulation={simulation}
        />
      </section>

      <ActivityDetail
        entry={selected}
        loading={detailLoading}
        onClose={closeDetail}
      />
    </>
  )
}
