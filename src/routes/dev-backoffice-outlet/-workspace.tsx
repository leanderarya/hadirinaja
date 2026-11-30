import { Plus } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { DetailDrawer } from "@/components/backoffice/detail-drawer"
import { PageHeader } from "@/components/backoffice/page-header"
import {
  BackofficeToast,
  useBackofficeToast,
} from "@/components/backoffice/toast"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useIsMobile } from "@/hooks/use-mobile"
import {
  AddOutletSheet,
  type NewOutletInput,
  parseCoordinates,
} from "./-add-sheet"
import { baseValues, OutletDetail } from "./-detail"
import {
  CHANGES,
  CURRENT_ACTOR,
  clampRadius,
  DEFAULT_RULES,
  effectiveRules,
  formatDate,
  OUTLETS,
  orgRules,
  outletName,
  SUPERVISOR_OUTLET_IDS,
  TODAY,
  TOMORROW,
  whenLabel,
} from "./-fixture"
import { OutletList } from "./-list"
import type {
  Outlet,
  Overrides,
  PolicyChange,
  Scope,
  Simulation,
} from "./-types"

export const SAVE_DELAY_MS = 400

function readSelected(): string {
  if (typeof window === "undefined") return ""
  return new URLSearchParams(window.location.search).get("id") ?? ""
}

function writeSelected(id: string) {
  const url = new URL(window.location.href)
  if (id) url.searchParams.set("id", id)
  else url.searchParams.delete("id")
  window.history.replaceState({}, "", url)
}

export function OutletWorkspace({
  simulation,
  onRetry,
}: {
  simulation: Simulation
  onRetry: () => void
}) {
  const readOnly = simulation === "tidak-berwenang"
  const [outlets, setOutlets] = useState<Outlet[]>(OUTLETS)
  const [changes, setChanges] = useState<PolicyChange[]>(CHANGES)
  const [drafts, setDrafts] = useState<Record<Scope, Overrides>>({})
  const [addressDrafts, setAddressDrafts] = useState<Record<string, string>>({})
  const [requested, setRequested] = useState(readSelected)
  const [pending, setPending] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [cancelling, setCancelling] = useState<PolicyChange | null>(null)
  /** Below `md` the detail opens as a full-height sheet instead of a column. */
  const isMobile = useIsMobile()
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false)
  const { toast, show, dismiss, hold } = useBackofficeToast()
  const sequence = useRef(0)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  useEffect(
    () => () => {
      for (const timer of timers.current) clearTimeout(timer)
    },
    []
  )

  const visible =
    simulation === "kosong"
      ? outlets.filter((outlet) => outlet.id.startsWith("new-"))
      : readOnly
        ? outlets.filter((outlet) => SUPERVISOR_OUTLET_IDS.includes(outlet.id))
        : outlets
  const selectedId: Scope =
    requested === "org" || visible.some((outlet) => outlet.id === requested)
      ? requested
      : (visible[0]?.id ?? "org")
  const selectedOutlet =
    selectedId === "org"
      ? null
      : (visible.find((outlet) => outlet.id === selectedId) ?? null)
  const draft = drafts[selectedId] ?? baseValues(changes, selectedId, TODAY)
  const addressDraft = selectedOutlet
    ? (addressDrafts[selectedOutlet.id] ?? selectedOutlet.address)
    : ""

  const select = useCallback(
    (id: Scope) => {
      setRequested(id)
      writeSelected(id)
      if (isMobile) setMobileDetailOpen(true)
    },
    [isMobile]
  )

  function changeDraft(next: Overrides) {
    setDrafts((current) => ({ ...current, [selectedId]: next }))
  }

  function discard() {
    setDrafts((current) => {
      const { [selectedId]: _removed, ...rest } = current
      return rest
    })
  }

  function changeAddress(value: string) {
    if (!selectedOutlet) return
    setAddressDrafts((current) => ({
      ...current,
      [selectedOutlet.id]: value,
    }))
  }

  function discardAddress() {
    if (!selectedOutlet) return
    setAddressDrafts((current) => {
      const { [selectedOutlet.id]: _removed, ...rest } = current
      return rest
    })
  }

  function saveAddress() {
    if (!selectedOutlet) return
    const id = selectedOutlet.id
    const address = addressDraft.trim()
    setOutlets((current) =>
      current.map((item) => (item.id === id ? { ...item, address } : item))
    )
    discardAddress()
    show(`Alamat ${selectedOutlet.name} diperbarui`)
  }

  function schedule({
    effectiveFrom,
    reason,
  }: {
    effectiveFrom: string
    reason: string
  }) {
    const scope = selectedId
    const values = { ...draft }
    const before = effectiveRules(changes, scope, TODAY)
    setPending(true)
    timers.current.push(
      setTimeout(() => {
        sequence.current += 1
        const change: PolicyChange = {
          id: `change-${sequence.current}`,
          scope,
          effectiveFrom,
          actor: CURRENT_ACTOR,
          reason,
          values,
        }
        setChanges((current) => [
          ...current.map((item) =>
            item.scope === scope &&
            !item.cancelled &&
            item.effectiveFrom === effectiveFrom &&
            item.effectiveFrom > TODAY
              ? { ...item, cancelled: true }
              : item
          ),
          change,
        ])
        setDrafts((current) => {
          const { [scope]: _removed, ...rest } = current
          return rest
        })
        setPending(false)
        const after =
          scope === "org"
            ? (values as typeof before)
            : { ...orgRules(changes, TODAY), ...values }
        const name = scope === "org" ? "organisasi" : outletName(scope, visible)
        show(
          after.radiusMeters !== before.radiusMeters
            ? `Radius ${name} jadi ${after.radiusMeters} m mulai ${whenLabel(effectiveFrom, TOMORROW)}`
            : `Perubahan ${name} dijadwalkan mulai ${whenLabel(effectiveFrom, TOMORROW)}`
        )
      }, SAVE_DELAY_MS)
    )
  }

  function cancelScheduled(change: PolicyChange) {
    setChanges((current) =>
      current.map((item) =>
        item.id === change.id ? { ...item, cancelled: true } : item
      )
    )
    setDrafts((current) => {
      const { [change.scope]: _removed, ...rest } = current
      return rest
    })
    setCancelling(null)
    show("Perubahan terjadwal dibatalkan · aturan saat ini tetap berlaku")
  }

  function addOutlet(input: NewOutletInput) {
    sequence.current += 1
    const id = `new-${sequence.current}`
    const point = parseCoordinates(input.coordinates)
    const outlet: Outlet = {
      id,
      name: input.name.trim(),
      address: input.address.trim(),
      latitude: point?.latitude ?? 0,
      longitude: point?.longitude ?? 0,
      employeeCount: 0,
      checkInDistances: [],
    }
    const radius = clampRadius(Number(input.radiusMeters))
    setOutlets((current) => [...current, outlet])
    if (radius !== orgRules(changes, TODAY).radiusMeters)
      setChanges((current) => [
        ...current,
        {
          id: `change-${id}`,
          scope: id,
          effectiveFrom: TODAY,
          actor: CURRENT_ACTOR,
          reason: "Outlet baru",
          values: { radiusMeters: radius },
        },
      ])
    setAddOpen(false)
    select(id)
    show(`${outlet.name} ditambahkan`)
  }

  const loading = simulation === "memuat"
  const failed = simulation === "gagal"

  /** Rendered inline on `md`+ and inside the full-height drawer below `md`. */
  const detailSection = loading ? (
    <Card
      aria-label="Memuat rincian…"
      className="h-full gap-5 p-5 nexus:gap-5 motion-reduce:transition-none nexus:motion-reduce:transition-none"
      role="status"
    >
      <Skeleton className="h-10 w-1/2 motion-reduce:animate-none" />
      <Skeleton className="h-56 motion-reduce:animate-none" />
      <Skeleton className="h-32 motion-reduce:animate-none" />
    </Card>
  ) : failed ? (
    <Card className="grid h-full place-items-center p-5 text-center motion-reduce:transition-none nexus:motion-reduce:transition-none">
      <p className="text-caption">Rincian tersedia setelah data dimuat.</p>
    </Card>
  ) : (
    <OutletDetail
      actions={{
        onDraftChange: changeDraft,
        onSchedule: schedule,
        onDiscard: discard,
        onCancelScheduled: setCancelling,
        onAddressChange: changeAddress,
        onSaveAddress: saveAddress,
        onDiscardAddress: discardAddress,
        onArchive: () => {},
        onRestore: () => {},
        archivePending: false,
        archived: false,
      }}
      addressDraft={addressDraft}
      changes={changes}
      draft={draft}
      outlet={selectedOutlet}
      outlets={visible}
      pending={pending}
      readOnly={readOnly}
      scope={selectedId}
      today={TODAY}
      tomorrow={TOMORROW}
    />
  )

  const detailTitle =
    selectedId === "org"
      ? "Aturan organisasi"
      : (selectedOutlet?.name ?? "Rincian outlet")

  return (
    <main className="flex min-h-0 w-full max-w-[1440px] flex-1 flex-col gap-5 overflow-hidden p-5">
      <PageHeader
        actions={
          readOnly ? undefined : (
            <Button
              disabled={loading || failed}
              onClick={() => setAddOpen(true)}
              type="button"
            >
              <Plus aria-hidden="true" data-icon="inline-start" />
              Tambah outlet
            </Button>
          )
        }
        className="shrink-0 md:min-h-8 md:items-center"
        description={
          readOnly
            ? `Tampilan Supervisor, hanya baca · Outlet yang dapat Anda akses: ${SUPERVISOR_OUTLET_IDS.map((id) => outletName(id, visible)).join(", ")}`
            : undefined
        }
        title="Outlet"
      />

      <div className="grid min-h-0 flex-1 grid-cols-12 gap-5">
        <OutletList
          canAdd={!readOnly}
          changes={changes}
          onAdd={() => setAddOpen(true)}
          onRetry={onRetry}
          onSelect={select}
          outlets={visible}
          selectedId={selectedId}
          simulation={simulation}
          today={TODAY}
          tomorrow={TOMORROW}
        />
        <section
          aria-label="Rincian outlet"
          className="col-span-8 hidden min-h-0 min-w-0 md:block"
        >
          {detailSection}
        </section>
      </div>

      <DetailDrawer
        description={detailTitle}
        onClose={() => setMobileDetailOpen(false)}
        open={isMobile && mobileDetailOpen}
        title={detailTitle}
      >
        {detailSection}
      </DetailDrawer>

      {!readOnly && (
        <AddOutletSheet
          defaultRadius={
            orgRules(changes, TODAY).radiusMeters ?? DEFAULT_RULES.radiusMeters
          }
          onOpenChange={setAddOpen}
          onSubmit={addOutlet}
          open={addOpen}
        />
      )}

      <AlertDialog
        onOpenChange={(open) => !open && setCancelling(null)}
        open={cancelling !== null}
      >
        <AlertDialogContent data-backoffice-motion="">
          <AlertDialogHeader>
            <AlertDialogTitle>Batalkan perubahan terjadwal?</AlertDialogTitle>
            <AlertDialogDescription>
              {cancelling
                ? `Perubahan ${cancelling.scope === "org" ? "organisasi" : outletName(cancelling.scope, visible)} mulai ${formatDate(cancelling.effectiveFrom)} tidak diterapkan. Aturan saat ini tetap berlaku dan tercatat di riwayat.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Biarkan terjadwal</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => cancelling && cancelScheduled(cancelling)}
            >
              Batalkan perubahan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <BackofficeToast onDismiss={dismiss} onHold={hold} toast={toast} />
    </main>
  )
}
