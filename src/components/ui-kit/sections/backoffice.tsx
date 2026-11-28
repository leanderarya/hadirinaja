"use client"

import { CircleAlert, Download, Inbox, Plus, SearchX } from "lucide-react"
import { useMemo, useState } from "react"
import { BackofficePreviewShell } from "@/components/backoffice/backoffice-preview-shell"
import {
  DataTable,
  type DataTableColumn,
  DataTablePagination,
} from "@/components/backoffice/data-table"
import { DetailSection } from "@/components/backoffice/detail-section"
import {
  DEV_STATES,
  type DevState,
  DevStatePopover,
  devStateOptions,
} from "@/components/backoffice/dev-state-popover"
import { DirtySaveBar } from "@/components/backoffice/dirty-save-bar"
import { EmptyState } from "@/components/backoffice/empty-state"
import {
  FilterBar,
  FilterChip,
  FilterSearch,
} from "@/components/backoffice/filter-bar"
import { HariIniPanel } from "@/components/backoffice/hari-ini/panel"
import { KpiTabs } from "@/components/backoffice/kpi-tabs"
import { PageHeader } from "@/components/backoffice/page-header"
import { BACKOFFICE_REDUCED_MOTION_CSS } from "@/components/backoffice/reduced-motion"
import { SelectableRow } from "@/components/backoffice/selectable-row"
import { StatusBadge } from "@/components/backoffice/status-badge"
import {
  BackofficeToast,
  useBackofficeToast,
} from "@/components/backoffice/toast"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { UiKitSection } from "@/components/ui-kit/ui-kit-section"
import type {
  BoardFilter,
  BoardRow,
  HariIniOutlet,
} from "@/lib/backoffice/hari-ini"

/* Sample data for the catalog only; never rendered by product routes. */
type SampleRow = {
  id: string
  name: string
  outlet: string
  status: "pending" | "approved" | "rejected"
}

const sampleRows: SampleRow[] = [
  {
    id: "s1",
    name: "Karyawan Contoh A",
    outlet: "Outlet Contoh",
    status: "pending",
  },
  {
    id: "s2",
    name: "Karyawan Contoh B",
    outlet: "Outlet Contoh",
    status: "approved",
  },
  {
    id: "s3",
    name: "Karyawan Contoh C",
    outlet: "Outlet Contoh 2",
    status: "rejected",
  },
]

const statusBadge = {
  pending: <Badge variant="warning">Menunggu</Badge>,
  approved: <Badge variant="success">Disetujui</Badge>,
  rejected: <Badge variant="destructive">Ditolak</Badge>,
}

const sampleColumns: DataTableColumn<SampleRow>[] = [
  {
    id: "name",
    header: "Karyawan",
    cell: (row) => row.name,
    className: "font-medium",
  },
  {
    id: "outlet",
    header: "Outlet",
    cell: (row) => row.outlet,
    className: "text-muted-foreground",
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => statusBadge[row.status],
    align: "end",
  },
]

export function BackofficeSection() {
  const [query, setQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<string | null>("Menunggu")
  const [selected, setSelected] = useState<string | null>("s1")
  const [page, setPage] = useState(1)
  const [state, setState] = useState<"filled" | "loading" | "empty">("filled")
  const [devState, setDevState] = useState<DevState>("berisi")
  const toast = useBackofficeToast()
  const [row, setRow] = useState("Outlet Contoh Jakarta")
  const [kpi, setKpi] = useState("aktif")

  const rows = useMemo(
    () =>
      state === "filled"
        ? sampleRows.filter((row) =>
            row.name.toLowerCase().includes(query.trim().toLowerCase())
          )
        : [],
    [query, state]
  )

  return (
    <div className="flex flex-col gap-6">
      <UiKitSection
        description="Shared navigation and DEV-state popover used by Backoffice previews."
        id="backoffice-preview-shell"
        importPath="@/components/backoffice/backoffice-preview-shell"
        title="DEV preview shell"
      >
        <BackofficePreviewShell
          activeRoute="hari-ini"
          counts={{ "perlu-ditindak": 4 }}
          devControls={
            <DevStatePopover
              id="ui-kit-shell-state"
              onChange={setDevState}
              options={devStateOptions(DEV_STATES)}
              value={devState}
            />
          }
        >
          <div className="p-6 text-[13px]">Area konten pratinjau</div>
        </BackofficePreviewShell>
      </UiKitSection>
      <UiKitSection
        description="Reduced-motion guard rendered once by the shell. Mark animated elements (incl. Sheet/Dialog/Popover content) with data-backoffice-motion; their portaled overlay is covered too."
        id="backoffice-reduced-motion"
        importPath="@/components/backoffice/reduced-motion"
        title="Reduced motion"
      >
        <pre className="max-w-full overflow-x-auto rounded-[8px] bg-muted p-3 text-caption whitespace-pre-wrap">
          {BACKOFFICE_REDUCED_MOTION_CSS}
        </pre>
      </UiKitSection>
      <UiKitSection
        description="Status as text + colour. Modules keep a Record<Status, StatusTone>; muted = outline + muted text."
        id="backoffice-status-badge"
        importPath="@/components/backoffice/status-badge"
        title="Status badge"
      >
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone="success">Aktif</StatusBadge>
          <StatusBadge tone="info">Permintaan karyawan</StatusBadge>
          <StatusBadge tone="warning">Perlu diperbarui</StatusBadge>
          <StatusBadge tone="neutral">Sudah pulang</StatusBadge>
          <StatusBadge tone="muted">Nonaktif</StatusBadge>
        </div>
      </UiKitSection>
      <UiKitSection
        description="Bottom bar of a detail pane with unsaved edits: Buang + primary (Spinner while pending); an error replaces the message as role=alert. Extra fields go above the row."
        id="backoffice-dirty-save-bar"
        importPath="@/components/backoffice/dirty-save-bar"
        title="Dirty save bar"
      >
        <div className="max-w-md overflow-hidden rounded-[8px] border border-border">
          <DirtySaveBar
            onDiscard={() => toast.show("Perubahan dibuang")}
            onPrimary={() => toast.show("Perubahan disimpan")}
            primaryLabel="Simpan perubahan"
          />
        </div>
      </UiKitSection>
      <UiKitSection
        description="KPI cards that filter the list: one tablist, roving tabindex, Arrow/Home/End, ring-2 selected, 92 px. Static KPIs use StatCard."
        id="backoffice-kpi-tabs"
        importPath="@/components/backoffice/kpi-tabs"
        title="KPI tabs"
      >
        <KpiTabs
          className="max-w-3xl grid-cols-3"
          controls="backoffice-kpi-tabs"
          idPrefix="kit-kpi"
          items={[
            { id: "aktif", label: "Aktif", value: 9, hint: "tertua 3 hari" },
            { id: "menunggu", label: "Menunggu aktivasi", value: 3 },
            { id: "nonaktif", label: "Nonaktif", value: 2, muted: true },
          ]}
          label="Contoh KPI"
          onSelect={setKpi}
          selected={kpi}
        />
      </UiKitSection>
      <UiKitSection
        description="List row that selects on click/Enter: 3 px accent always reserved (no shift), hover /40, selected /60, inset focus ring, aria-current."
        id="backoffice-selectable-row"
        importPath="@/components/backoffice/selectable-row"
        title="Selectable row"
      >
        <ul className="max-w-sm overflow-hidden rounded-[8px] border border-border bg-card">
          {["Outlet Contoh Jakarta", "Outlet Contoh Makassar"].map((name) => (
            <li key={name}>
              <SelectableRow
                className="flex flex-col gap-1 border-b border-b-border py-3 pr-4 pl-[13px]"
                onSelect={() => setRow(name)}
                selected={row === name}
              >
                <span className="text-label">{name}</span>
                <span className="text-caption">Radius 100 m</span>
              </SelectableRow>
            </li>
          ))}
        </ul>
      </UiKitSection>
      <UiKitSection
        description="Titled block in a detail pane: overline heading, 8 px to content, 20 px between sections. Optional heading action or collapsible disclosure."
        id="backoffice-detail-section"
        importPath="@/components/backoffice/detail-section"
        title="Detail section"
      >
        <div className="flex max-w-md flex-col gap-5 rounded-[8px] border border-border bg-card p-5">
          <DetailSection id="kit-profil" title="Profil kerja">
            <p className="text-caption">Outlet Contoh Jakarta · Staf</p>
          </DetailSection>
          <DetailSection
            collapsible
            id="kit-riwayat"
            title="Riwayat perubahan · 2"
          >
            <p className="text-caption">Fixture riwayat untuk pratinjau.</p>
          </DetailSection>
        </div>
      </UiKitSection>
      <UiKitSection
        description="Single toast slot: bottom-center, polite live region, 4 s (6 s with Batalkan), pauses on hover/focus."
        id="backoffice-toast"
        importPath="@/components/backoffice/toast"
        title="Toast"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => toast.show("Perubahan disimpan")}
            size="sm"
            type="button"
            variant="outline"
          >
            Tampilkan toast
          </Button>
          <Button
            onClick={() =>
              toast.show("Disetujui · menunggu penetapan", {
                onClick: () => toast.show("Keputusan dibatalkan"),
              })
            }
            size="sm"
            type="button"
            variant="outline"
          >
            Toast dengan Batalkan
          </Button>
        </div>
        <BackofficeToast
          onDismiss={toast.dismiss}
          onHold={toast.hold}
          toast={toast.toast}
        />
      </UiKitSection>
      <UiKitSection
        description="Header DEV control: outline badge trigger, fixture-state select synced to ?state= by useDevState, optional extra toggles."
        id="backoffice-dev-state-popover"
        importPath="@/components/backoffice/dev-state-popover"
        title="DEV state popover"
      >
        <div className="flex items-center gap-3">
          <DevStatePopover
            id="ui-kit-dev-state"
            onChange={setDevState}
            options={devStateOptions(DEV_STATES)}
            value={devState}
          />
          <span className="text-caption">Keadaan: {devState}</span>
        </div>
      </UiKitSection>
      <UiKitSection
        description="Title, count chip, description and the page toolbar. Sample data."
        id="backoffice-page-header"
        importPath="@/components/backoffice/page-header"
        title="Page header"
      >
        <PageHeader
          actions={
            <>
              <Button variant="outline">
                <Download data-icon="inline-start" />
                Ekspor
              </Button>
              <Button>
                <Plus data-icon="inline-start" />
                Tambah karyawan
              </Button>
            </>
          }
          count={128}
          description="Profil, penempatan, dan akses karyawan."
          title="Tim"
        />
      </UiKitSection>

      <UiKitSection
        description="Search, filter controls, removable chips and clear-all in one row."
        id="backoffice-filter-bar"
        importPath="@/components/backoffice/filter-bar"
        title="Filter bar"
      >
        <FilterBar
          onClearAll={statusFilter ? () => setStatusFilter(null) : undefined}
        >
          <FilterSearch
            label="Cari karyawan"
            onChange={setQuery}
            placeholder="Cari nama atau ID…"
            value={query}
          />
          {statusFilter ? (
            <FilterChip
              label="Status"
              onRemove={() => setStatusFilter(null)}
              value={statusFilter}
            />
          ) : null}
          <Button variant="outline">
            <Plus data-icon="inline-start" />
            Tambah filter
          </Button>
        </FilterBar>
      </UiKitSection>

      <UiKitSection
        description="Selectable rows open detail in a drawer. Switch the state to review loading and empty. Sample data."
        id="backoffice-data-table"
        importPath="@/components/backoffice/data-table"
        title="Data table"
      >
        <div className="flex flex-wrap gap-2">
          {(["filled", "loading", "empty"] as const).map((value) => (
            <Button
              aria-pressed={state === value}
              key={value}
              onClick={() => setState(value)}
              size="sm"
              variant={state === value ? "secondary" : "outline"}
            >
              {{ filled: "Terisi", loading: "Memuat", empty: "Kosong" }[value]}
            </Button>
          ))}
        </div>
        <Card>
          <CardContent className="flex flex-col gap-4">
            <DataTable
              caption="Contoh daftar permintaan"
              columns={sampleColumns}
              empty={
                <EmptyState
                  description="Ubah atau hapus filter untuk melihat permintaan lain."
                  icon={SearchX}
                  title="Tidak ada permintaan pada filter ini"
                />
              }
              getRowId={(row) => row.id}
              loading={state === "loading"}
              onRowSelect={(row) => setSelected(row.id)}
              rowLabel={(row) => `Buka detail ${row.name}`}
              rows={rows}
              selectedRowId={selected}
            />
            <DataTablePagination
              onPageChange={setPage}
              page={page}
              pageCount={12}
              rangeLabel={`${(page - 1) * 3 + 1}–${page * 3} dari 36 permintaan (contoh)`}
            />
          </CardContent>
        </Card>
      </UiKitSection>

      <UiKitSection
        description="One surface for empty, error and no-access states."
        id="backoffice-empty-state"
        importPath="@/components/backoffice/empty-state"
        title="Empty state"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardContent>
              <EmptyState
                action={<Button variant="outline">Hapus filter</Button>}
                description="Belum ada permintaan yang menunggu persetujuan."
                icon={Inbox}
                title="Semua permintaan sudah ditinjau"
              />
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <EmptyState
                action={<Button variant="outline">Coba lagi</Button>}
                description="Periksa koneksi, lalu coba lagi."
                icon={CircleAlert}
                title="Data belum dapat dimuat"
                tone="error"
              />
            </CardContent>
          </Card>
        </div>
      </UiKitSection>

      <UiKitSection
        description="Hari ini board: KPI tabs that filter, per-outlet groups, evidence thumbnails and the side panels. Sample data; the production page and the DEV preview pass their own rows."
        id="backoffice-hari-ini-board"
        importPath="@/components/backoffice/hari-ini/panel"
        title="Hari ini board"
      >
        <HariIniBoardDemo />
      </UiKitSection>
    </div>
  )
}

const SAMPLE_HARI_INI_DATE = "2026-11-28"
const SAMPLE_HARI_INI_NOW = new Date("2026-11-28T09:41:00+07:00")
const SAMPLE_HARI_INI_OUTLET: HariIniOutlet = {
  id: "3",
  name: "Outlet Contoh",
  radius_meters: 100,
}

const SAMPLE_HARI_INI_ROWS: BoardRow[] = [
  {
    employee: {
      id: "11",
      name: "Karyawan Contoh A",
      outlet_id: SAMPLE_HARI_INI_OUTLET.id,
    },
    outlet: SAMPLE_HARI_INI_OUTLET,
    presence: "bekerja",
    indicators: ["missing_checkout"],
    session: {
      id: "250",
      status: "open",
      check_in_at: "2026-11-28T01:00:00+00:00",
      check_out_at: null,
      indicators: ["missing_checkout"],
      check_in: {
        at: "2026-11-28T01:00:00+00:00",
        distance_meters: 55.6,
        accuracy_meters: 10,
        photo_available: true,
      },
      check_out: null,
    },
  },
  {
    employee: {
      id: "12",
      name: "Karyawan Contoh B",
      outlet_id: SAMPLE_HARI_INI_OUTLET.id,
    },
    outlet: SAMPLE_HARI_INI_OUTLET,
    presence: "pulang",
    indicators: [],
    session: {
      id: "251",
      status: "closed",
      check_in_at: "2026-11-28T00:30:00+00:00",
      check_out_at: "2026-11-28T02:00:00+00:00",
      indicators: [],
      check_in: {
        at: "2026-11-28T00:30:00+00:00",
        distance_meters: 140,
        accuracy_meters: 12,
        photo_available: false,
      },
      check_out: null,
    },
  },
  {
    employee: {
      id: "13",
      name: "Karyawan Contoh C",
      outlet_id: SAMPLE_HARI_INI_OUTLET.id,
    },
    outlet: SAMPLE_HARI_INI_OUTLET,
    presence: "belum",
    indicators: [],
    session: null,
  },
]

function HariIniBoardDemo() {
  const [filter, setFilter] = useState<BoardFilter | null>(null)
  return (
    <div className="flex min-h-[420px] flex-col gap-5">
      <HariIniPanel
        canCorrect={false}
        date={SAMPLE_HARI_INI_DATE}
        emptyFor={{
          bekerja: "Tidak ada yang sedang bekerja.",
          pulang: "Belum ada yang pulang.",
          belum: "Semua sudah absen hari ini.",
          dicek: "Tidak ada yang perlu dicek.",
        }}
        filter={filter}
        links={{
          perluDitindak: "#backoffice-hari-ini-board",
          rekap: () => "#backoffice-hari-ini-board",
        }}
        now={SAMPLE_HARI_INI_NOW}
        onClearFilter={() => setFilter(null)}
        onRetry={() => undefined}
        onSelect={() => undefined}
        onSelectFilter={setFilter}
        outlets={[SAMPLE_HARI_INI_OUTLET]}
        photo={{
          artFor: (employee) => ({
            date: SAMPLE_HARI_INI_DATE,
            employeeId: employee.id,
            outletId: employee.outlet_id,
          }),
        }}
        rows={SAMPLE_HARI_INI_ROWS}
        selectedId={null}
        status="ready"
      />
    </div>
  )
}
