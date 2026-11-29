import { Plus } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { DetailDrawer } from "@/components/backoffice/detail-drawer"
import { PageHeader } from "@/components/backoffice/page-header"
import {
  BackofficeToast,
  useBackofficeToast,
} from "@/components/backoffice/toast"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useIsMobile } from "@/hooks/use-mobile"
import { ApiError } from "@/lib/api"
import {
  getCachedSnapshot,
  invalidate,
  isError,
  isForbidden as isForbiddenError,
  revalidate,
} from "@/lib/backoffice/swr-cache"
import { swrKeys } from "@/lib/backoffice/swr-keys"
import {
  type PolicyResponse,
  policyToday,
  policyTomorrow,
} from "@/lib/policy-editor"
import {
  memberDirectory,
  organizationSubmission,
  outletSubmissionOverrides,
  scopeChanges,
  toOutletViews,
  versionExistsOn,
} from "./-adapters"
import {
  AddOutletSheet,
  type NewOutletInput,
  parseCoordinates,
} from "./-add-sheet"
import type { OutletSource } from "./-api"
import { baseValues, coordinatesOf, OutletDetail } from "./-detail"
import { OutletList } from "./-list"
import { samePoint } from "./-point-editor"
import {
  clampRadius,
  effectiveRules,
  ORGANIZATION_DEFAULTS,
  whenLabel,
} from "./-rules"
import type { Outlet, Overrides, PolicyChange, Scope } from "./-types"

const FORBIDDEN = "Anda tidak punya akses ke bagian ini."

type Loaded = {
  outlets: Outlet[]
  /** actor_user_id → name, from the member directory when available. */
  directory: Map<number, string>
  /** Per scope ("org" or an outlet id): the policy read for that scope. */
  policies: Record<string, PolicyResponse | null>
  /**
   * Organization policy when the role may read it; otherwise the tenant default
   * carried by an outlet read.
   */
  organizationFallback: PolicyResponse | null
}

/**
 * The one read the Outlet page needs: organization, members and every scope's
 * policy. Shared by the page (through the SWR cache) and the route prefetch so a
 * hover warms exactly the key the page later reads.
 */
export async function loadOutletData(
  source: OutletSource,
  readOnly: boolean
): Promise<Loaded> {
  const organization = await source.readOrganization()
  // The organization policy read and its history are Owner-only; a Supervisor
  // reads the outlet policy, whose `tenant_default` already carries the
  // organization values.
  const [orgPolicy, members, outletPolicies] = await Promise.all([
    readOnly ? Promise.resolve(null) : source.readPolicy(null),
    source.readMembers().catch(() => null),
    Promise.all(
      organization.outlets.map((outlet) => source.readPolicy(outlet.id))
    ),
  ])
  const policies: Loaded["policies"] = { org: orgPolicy }
  organization.outlets.forEach((outlet, index) => {
    policies[String(outlet.id)] = outletPolicies[index]
  })
  return {
    outlets: toOutletViews(organization).outlets,
    directory: memberDirectory(members?.members ?? []),
    policies,
    /** First outlet read supplies the organization rules to a Supervisor. */
    organizationFallback:
      orgPolicy ?? outletPolicies.find((policy) => policy !== null) ?? null,
  }
}

/** The SWR key for the Outlet page; role-scoped because the reads differ. */
export function outletCacheKey(readOnly: boolean) {
  return `${swrKeys.outlet()}:${readOnly ? "ro" : "rw"}`
}

type State =
  | { status: "loading" }
  | { status: "forbidden"; message: string }
  | { status: "error"; message: string }
  | { status: "ready"; data: Loaded }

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

/** Inline message for a rejected request, preferring the API's 422 text. */
function messageFor(caught: unknown, fallback: string) {
  if (caught instanceof ApiError) {
    const fields = Object.values(caught.errors ?? {}).flat()
    const extra = fields.filter((message) => message !== caught.message)
    return (
      [caught.message, ...extra].filter(Boolean).join(" ").trim() || fallback
    )
  }
  return caught instanceof Error && caught.message ? caught.message : fallback
}

export function OutletWorkspace({
  readOnly,
  source,
  title,
}: {
  readOnly: boolean
  source: OutletSource
  /**
   * The heading row. The production page omits it: `BackofficePage` already
   * renders the "Outlet" title, and two `h1`s would be ambiguous.
   */
  title?: boolean
}) {
  const [state, setState] = useState<State>(() => {
    const cached = getCachedSnapshot<Loaded>(outletCacheKey(readOnly))
    return cached.data
      ? { status: "ready", data: cached.data }
      : { status: "loading" }
  })
  const [requested, setRequested] = useState(readSelected)
  const [drafts, setDrafts] = useState<Record<Scope, Overrides>>({})
  const [addressDrafts, setAddressDrafts] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)
  const [scheduleError, setScheduleError] = useState("")
  const [addressError, setAddressError] = useState("")
  const [addressPending, setAddressPending] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [addPending, setAddPending] = useState(false)
  const [addError, setAddError] = useState("")
  /** Below `md` the detail opens as a full-height sheet instead of a column. */
  const isMobile = useIsMobile()
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false)
  const { toast, show, dismiss, hold } = useBackofficeToast()
  const ticket = useRef(0)

  const today = useMemo(() => policyToday(), [])
  const tomorrow = useMemo(() => policyTomorrow(), [])

  const outletKey = outletCacheKey(readOnly)

  const load = useCallback(
    async (options: { force?: boolean } = {}) => {
      const current = ++ticket.current
      try {
        const data = await revalidate<Loaded>(
          outletKey,
          () => loadOutletData(source, readOnly),
          { force: options.force }
        )
        if (ticket.current !== current) return
        setState({ status: "ready", data })
      } catch (caught) {
        if (ticket.current !== current || !isError(caught)) return
        if (isForbiddenError(caught)) {
          setState({ status: "forbidden", message: FORBIDDEN })
          return
        }
        setState({
          status: "error",
          message: messageFor(caught, "Data outlet belum dapat dimuat."),
        })
      }
    },
    [outletKey, readOnly, source]
  )

  useEffect(() => {
    void load()
    return () => {
      ticket.current += 1
    }
  }, [load])

  /** Force a fresh read after a write or a manual retry, bypassing the cache. */
  const refresh = useCallback(() => {
    invalidate(outletKey)
    return load({ force: true })
  }, [load, outletKey])

  const data = state.status === "ready" ? state.data : null
  const outlets = data?.outlets ?? []
  const directory = data?.directory ?? new Map<number, string>()
  /** Absent for a Supervisor; the outlet read's tenant default stands in. */
  const organizationPolicy = data?.policies.org ?? null

  const selectedId: Scope =
    requested === "org" || outlets.some((outlet) => outlet.id === requested)
      ? requested
      : "org"
  const selectedOutlet =
    selectedId === "org"
      ? null
      : (outlets.find((outlet) => outlet.id === selectedId) ?? null)

  /** Change rows for both scopes: organization versions and each outlet's. */
  const changes = useMemo(() => {
    if (!data) return [] as PolicyChange[]
    const rows: PolicyChange[] = scopeChanges(
      // A Supervisor cannot read the organization history; an outlet read's
      // tenant default still gives the rules in force today.
      organizationPolicy ?? data.organizationFallback,
      "org",
      directory,
      today
    )
    for (const outlet of data.outlets)
      rows.push(
        ...scopeChanges(data.policies[outlet.id], outlet.id, directory, today)
      )
    return rows
  }, [data, directory, today, organizationPolicy])

  const draft =
    drafts[selectedId] ??
    (data
      ? baseValues(changes, selectedId, today)
      : ({ ...ORGANIZATION_DEFAULTS } as Overrides))
  const addressDraft = selectedOutlet
    ? (addressDrafts[selectedOutlet.id] ?? selectedOutlet.address)
    : ""

  const select = useCallback(
    (id: Scope) => {
      setRequested(id)
      setScheduleError("")
      setAddressError("")
      writeSelected(id)
      if (isMobile) setMobileDetailOpen(true)
    },
    [isMobile]
  )

  function changeDraft(next: Overrides) {
    setScheduleError("")
    setDrafts((current) => ({ ...current, [selectedId]: next }))
  }

  function discard() {
    setScheduleError("")
    setDrafts((current) => {
      const { [selectedId]: _removed, ...rest } = current
      return rest
    })
  }

  function changeAddress(value: string) {
    if (!selectedOutlet) return
    setAddressError("")
    setAddressDrafts((current) => ({
      ...current,
      [selectedOutlet.id]: value,
    }))
  }

  function discardAddress() {
    if (!selectedOutlet) return
    setAddressError("")
    setAddressDrafts((current) => {
      const { [selectedOutlet.id]: _removed, ...rest } = current
      return rest
    })
  }

  async function saveAddress() {
    if (!selectedOutlet) return
    const outlet = selectedOutlet
    const address = addressDraft.trim()
    setAddressPending(true)
    setAddressError("")
    try {
      await source.saveOutletAddress(Number(outlet.id), {
        name: outlet.name,
        address,
      })
      await refresh()
      setAddressDrafts((current) => {
        const { [outlet.id]: _removed, ...rest } = current
        return rest
      })
      show(`Alamat ${outlet.name} diperbarui`)
    } catch (caught) {
      setAddressError(messageFor(caught, "Alamat belum dapat disimpan."))
    } finally {
      setAddressPending(false)
    }
  }

  async function schedule({
    effectiveFrom,
    reason,
  }: {
    effectiveFrom: string
    reason: string
  }) {
    if (!data) return
    const scope = selectedId
    const before = effectiveRules(changes, scope, today)
    const values = { ...draft }
    setPending(true)
    setScheduleError("")
    try {
      if (scope === "org") {
        await source.saveOrganizationPolicy({
          effectiveFrom,
          reason,
          reviseExisting: versionExistsOn(
            data.policies.org,
            "org",
            effectiveFrom
          ),
          configuration: organizationSubmission(
            data.policies.org,
            values.radiusMeters ?? before.radiusMeters
          ),
        })
      } else {
        const removing =
          !("radiusMeters" in values) || values.radiusMeters === undefined
        /** A point in the draft override map means the Owner moved the outlet. */
        const point =
          typeof values.latitude === "number" &&
          typeof values.longitude === "number"
            ? { latitude: values.latitude, longitude: values.longitude }
            : undefined
        await source.saveOutletPolicy(Number(scope), {
          effectiveFrom,
          reason,
          reviseExisting: versionExistsOn(
            data.policies[scope],
            scope,
            effectiveFrom
          ),
          overrides: outletSubmissionOverrides(
            data.policies[scope],
            removing ? null : (values.radiusMeters ?? null),
            point
          ),
        })
      }
      await refresh()
      setDrafts((current) => {
        const { [scope]: _removed, ...rest } = current
        return rest
      })
      const name = scope === "org" ? "organisasi" : (selectedOutlet?.name ?? "")
      const after = values.radiusMeters ?? before.radiusMeters
      const beforePoint =
        scope !== "org" && selectedOutlet
          ? coordinatesOf(selectedOutlet)
          : coordinatesOf(before)
      const nextPoint =
        typeof values.latitude === "number" &&
        typeof values.longitude === "number"
          ? { latitude: values.latitude, longitude: values.longitude }
          : null
      const pointMoved =
        nextPoint !== null && !samePoint(beforePoint, nextPoint)
      const radiusChanged = after !== before.radiusMeters
      show(
        radiusChanged
          ? `Radius ${name} jadi ${after} m mulai ${whenLabel(effectiveFrom, tomorrow)}`
          : pointMoved
            ? `Titik ${name} dipindah mulai ${whenLabel(effectiveFrom, tomorrow)}`
            : `Perubahan ${name} dijadwalkan mulai ${whenLabel(effectiveFrom, tomorrow)}`
      )
    } catch (caught) {
      setScheduleError(messageFor(caught, "Perubahan belum dapat dijadwalkan."))
    } finally {
      setPending(false)
    }
  }

  async function addOutlet(input: NewOutletInput) {
    const point = parseCoordinates(input.coordinates)
    if (!point) return
    setAddPending(true)
    setAddError("")
    try {
      await source.createOutlet({
        name: input.name.trim(),
        ...(input.address.trim() ? { address: input.address.trim() } : {}),
        latitude: point.latitude,
        longitude: point.longitude,
        radiusMeters: clampRadius(Number(input.radiusMeters)),
      })
      await refresh()
      setAddOpen(false)
      show(`${input.name.trim()} ditambahkan`)
    } catch (caught) {
      setAddError(messageFor(caught, "Outlet belum dapat ditambahkan."))
    } finally {
      setAddPending(false)
    }
  }

  const defaultRadius =
    draft.radiusMeters ??
    effectiveRules(changes, "org", today).radiusMeters ??
    ORGANIZATION_DEFAULTS.radiusMeters

  const loading = state.status === "loading"
  const failed = state.status === "error"
  const forbidden = state.status === "forbidden"
  const canAdd = !readOnly && !loading && !failed && !forbidden
  const supervisorNote = readOnly
    ? `Tampilan Supervisor, hanya baca${
        outlets.length
          ? ` · Outlet yang dapat Anda akses: ${outlets.map((outlet) => outlet.name).join(", ")}`
          : ""
      }`
    : undefined
  const addButton = canAdd ? (
    <Button
      disabled={addPending}
      onClick={() => {
        setAddError("")
        setAddOpen(true)
      }}
      type="button"
    >
      <Plus aria-hidden="true" data-icon="inline-start" />
      Tambah outlet
    </Button>
  ) : undefined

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
    <Card className="grid h-full place-items-center p-5 text-center">
      <div className="flex flex-col items-center gap-3">
        <p className="text-caption" role="alert">
          {state.status === "error"
            ? state.message
            : "Rincian tersedia setelah data dimuat."}
        </p>
        <Button onClick={() => void refresh()} type="button">
          Coba lagi
        </Button>
      </div>
    </Card>
  ) : (
    <OutletDetail
      actions={{
        onAddressChange: changeAddress,
        onDiscard: discard,
        onDiscardAddress: discardAddress,
        onDraftChange: changeDraft,
        onSaveAddress: () => void saveAddress(),
        onSchedule: (input) => void schedule(input),
      }}
      addressDraft={addressDraft}
      addressError={addressError || undefined}
      addressPending={addressPending}
      changes={changes}
      draft={draft}
      outlet={selectedOutlet}
      outlets={outlets}
      pending={pending}
      readOnly={readOnly}
      scheduleError={scheduleError || undefined}
      scope={selectedId}
      today={today}
      tomorrow={tomorrow}
    />
  )

  const content = forbidden ? (
    <Card className="grid flex-1 place-items-center p-6 text-center">
      <p className="text-body text-muted-foreground" role="alert">
        {FORBIDDEN}
      </p>
    </Card>
  ) : (
    <div className="grid min-h-0 flex-1 grid-cols-12 gap-5">
      <OutletList
        canAdd={!readOnly}
        changes={changes}
        onAdd={() => {
          setAddError("")
          setAddOpen(true)
        }}
        onRetry={() => void refresh()}
        onSelect={select}
        outlets={outlets}
        selectedId={selectedId}
        simulation={loading ? "memuat" : failed ? "gagal" : "berisi"}
        today={today}
        tomorrow={tomorrow}
      />
      <section
        aria-label="Rincian outlet"
        className="col-span-8 hidden min-h-0 min-w-0 md:block"
      >
        {detailSection}
      </section>
    </div>
  )

  return (
    <main className="flex min-h-0 w-full max-w-[1440px] flex-1 flex-col gap-5 overflow-hidden">
      {title ? (
        <PageHeader
          actions={addButton}
          className="shrink-0 md:min-h-8 md:items-center"
          description={supervisorNote}
          title="Outlet"
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {supervisorNote ? (
            <p className="text-body text-muted-foreground">{supervisorNote}</p>
          ) : (
            <span />
          )}
          {addButton}
        </div>
      )}
      {content}

      <DetailDrawer
        description={
          selectedId === "org"
            ? "Aturan organisasi"
            : (selectedOutlet?.name ?? "Rincian outlet")
        }
        onClose={() => setMobileDetailOpen(false)}
        open={isMobile && mobileDetailOpen && !forbidden}
        title={
          selectedId === "org"
            ? "Aturan organisasi"
            : (selectedOutlet?.name ?? "Rincian outlet")
        }
      >
        {detailSection}
      </DetailDrawer>

      {!readOnly && (
        <AddOutletSheet
          defaultRadius={defaultRadius}
          error={addError || undefined}
          onOpenChange={(open) => {
            setAddOpen(open)
            if (!open) setAddError("")
          }}
          onSubmit={(input) => void addOutlet(input)}
          open={addOpen}
          pending={addPending}
        />
      )}

      <BackofficeToast onDismiss={dismiss} onHold={hold} toast={toast} />
    </main>
  )
}
