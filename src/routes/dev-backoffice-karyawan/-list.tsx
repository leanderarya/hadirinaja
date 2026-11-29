import { RefreshCw, Search, Send, UserPlus, X } from "lucide-react"
import { selectableRowFrame } from "@/components/backoffice/selectable-row"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { effectiveStatus, outletName, ROLE_LABELS } from "./-fixture"
import { StatusPill, statusAge } from "./-status"
import type {
  Employee,
  KaryawanOutlet,
  KpiTab,
  Role,
  Simulation,
} from "./-types"

export type ListFilters = { q: string; outlet: string; role: Role | "all" }

const COLUMNS =
  "grid-cols-[minmax(0,1fr)] items-center gap-3 md:grid-cols-[minmax(0,1fr)_128px_148px]"

/** Bulk actions only exist for rows that can still be invited or reminded. */
export function bulkCounts(selected: Employee[]) {
  return {
    invite: selected.filter(
      (employee) => effectiveStatus(employee) === "none" && employee.email
    ).length,
    inviteSkipped: selected.filter(
      (employee) => effectiveStatus(employee) === "none" && !employee.email
    ).length,
    resend: selected.filter((employee) => {
      const status = effectiveStatus(employee)
      return status === "invited" || status === "expired"
    }).length,
  }
}

export function EmployeeList({
  bulkPending,
  canAdd,
  canBulk,
  filters,
  outlets,
  rows,
  selectedId,
  selection,
  showPhone,
  simulation,
  tab,
  totalCount,
  onAdd,
  onBulkInvite,
  onBulkResend,
  onClearSelection,
  onFiltersChange,
  onResetFilters,
  onRetry,
  onSelect,
  onToggle,
  onToggleAll,
}: {
  bulkPending: "" | "invite" | "resend"
  canAdd: boolean
  canBulk: boolean
  filters: ListFilters
  outlets: readonly KaryawanOutlet[]
  rows: Employee[]
  selectedId: string
  selection: string[]
  showPhone: boolean
  simulation: Simulation
  tab: KpiTab
  totalCount: number
  onAdd: () => void
  onBulkInvite: () => void
  onBulkResend: () => void
  onClearSelection: () => void
  onFiltersChange: (next: Partial<ListFilters>) => void
  onResetFilters: () => void
  onRetry: () => void
  onSelect: (id: string) => void
  onToggle: (id: string) => void
  onToggleAll: (checked: boolean) => void
}) {
  const activeFilters =
    filters.q.length > 0 || filters.outlet !== "all" || filters.role !== "all"
  const bulkTab = canBulk && (tab === "pending" || tab === "none")
  const selectedRows = rows.filter((row) => selection.includes(row.id))
  const counts = bulkCounts(selectedRows)
  const allSelected = rows.length > 0 && selectedRows.length === rows.length

  return (
    <section
      aria-label="Daftar karyawan"
      className="col-span-12 min-h-0 min-w-0 md:col-span-7"
      id="karyawan-list"
    >
      <Card className="flex h-full min-h-0 flex-col gap-0 overflow-hidden py-0 nexus:gap-0 motion-reduce:transition-none nexus:motion-reduce:transition-none">
        <div
          className={`shrink-0 flex-col gap-2 border-b border-border px-4 py-3 ${totalCount === 0 ? "hidden" : "flex"}`}
        >
          <div className="grid grid-cols-1 gap-2 md:grid-cols-[minmax(0,1fr)_132px_120px]">
            <label className="relative block">
              <span className="sr-only">Cari karyawan</span>
              <Search
                aria-hidden="true"
                className="absolute top-2 left-2.5 size-4 text-muted-foreground"
              />
              <input
                autoComplete="off"
                className="h-8 w-full rounded-[8px] border border-border bg-card pr-2 pl-8 text-[12px] focus-visible:border-primary focus-visible:outline-none"
                data-1p-ignore=""
                data-bwignore=""
                data-lpignore="true"
                name="karyawan-search"
                type="search"
                disabled={
                  simulation !== "berisi" && simulation !== "tidak-berwenang"
                }
                onChange={(event) => onFiltersChange({ q: event.target.value })}
                placeholder={
                  showPhone
                    ? "Cari nama, email, atau telepon"
                    : "Cari nama atau email"
                }
                value={filters.q}
              />
            </label>
            <NativeSelect
              aria-label="Filter outlet"
              className="w-full"
              onChange={(event) =>
                onFiltersChange({ outlet: event.target.value })
              }
              size="sm"
              value={filters.outlet}
            >
              <NativeSelectOption value="all">Semua outlet</NativeSelectOption>
              {outlets.map((outlet) => (
                <NativeSelectOption key={outlet.id} value={outlet.id}>
                  {outlet.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label="Filter peran"
              className="w-full"
              onChange={(event) =>
                onFiltersChange({ role: event.target.value as Role | "all" })
              }
              size="sm"
              value={filters.role}
            >
              <NativeSelectOption value="all">Semua peran</NativeSelectOption>
              {(Object.keys(ROLE_LABELS) as Role[]).map((role) => (
                <NativeSelectOption key={role} value={role}>
                  {ROLE_LABELS[role]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          {activeFilters && (
            <div
              aria-label="Filter aktif"
              className="flex flex-wrap items-center gap-1.5"
              role="group"
            >
              {filters.q && (
                <FilterChip
                  label={`“${filters.q}”`}
                  onRemove={() => onFiltersChange({ q: "" })}
                />
              )}
              {filters.outlet !== "all" && (
                <FilterChip
                  label={outletName(outlets, filters.outlet)}
                  onRemove={() => onFiltersChange({ outlet: "all" })}
                />
              )}
              {filters.role !== "all" && (
                <FilterChip
                  label={ROLE_LABELS[filters.role]}
                  onRemove={() => onFiltersChange({ role: "all" })}
                />
              )}
              <button
                className="h-7 px-1.5 text-[12px] font-medium text-primary hover:underline"
                onClick={onResetFilters}
                type="button"
              >
                Reset
              </button>
            </div>
          )}
        </div>

        {simulation === "memuat" ? (
          <div
            aria-label="Memuat karyawan…"
            className="flex flex-col gap-3 p-4"
            role="status"
          >
            {[0, 1, 2, 3, 4].map((key) => (
              <Skeleton className="h-11 motion-reduce:animate-none" key={key} />
            ))}
          </div>
        ) : simulation === "gagal" ? (
          <div className="grid flex-1 place-items-center p-6 text-center">
            <div className="flex flex-col items-center gap-3">
              <p className="text-label">
                Data karyawan belum dapat dimuat. Coba lagi.
              </p>
              <Button onClick={onRetry} type="button" variant="outline">
                <RefreshCw aria-hidden="true" data-icon="inline-start" />
                Coba lagi
              </Button>
            </div>
          </div>
        ) : totalCount === 0 ? (
          <div className="grid flex-1 place-items-center p-6 text-center">
            <div className="flex flex-col items-center gap-2">
              <p className="text-subtitle">Belum ada karyawan</p>
              <p className="text-caption">
                Tambahkan profil karyawan, lalu bagikan tautan undangan agar
                mereka bisa presensi lewat aplikasi.
              </p>
              {canAdd && (
                <Button className="mt-1" onClick={onAdd} type="button">
                  <UserPlus aria-hidden="true" data-icon="inline-start" />
                  Tambah karyawan
                </Button>
              )}
            </div>
          </div>
        ) : rows.length === 0 ? (
          <div className="grid flex-1 place-items-center p-6 text-center">
            <div className="flex flex-col items-center gap-2">
              <p className="text-label">
                {activeFilters
                  ? "Tidak ada karyawan pada filter ini"
                  : "Belum ada karyawan pada status ini"}
              </p>
              {activeFilters && (
                <Button
                  onClick={onResetFilters}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Reset filter
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="sticky top-0 z-10 flex h-10 items-center border-b border-border bg-canvas pr-3 pl-4">
              {bulkTab && (
                <span className="flex w-7 shrink-0 items-center">
                  <Checkbox
                    aria-label="Pilih semua karyawan di daftar"
                    checked={allSelected}
                    indeterminate={selectedRows.length > 0 && !allSelected}
                    onCheckedChange={(checked) => onToggleAll(checked)}
                  />
                </span>
              )}
              {bulkTab && selectedRows.length > 0 ? (
                <div
                  aria-label="Tindakan untuk karyawan terpilih"
                  className="flex min-w-0 flex-1 items-center gap-2 transition-opacity duration-160 ease-out starting:opacity-0 motion-reduce:transition-none"
                  role="toolbar"
                >
                  <span className="text-label tabular-nums">
                    {selectedRows.length} dipilih
                  </span>
                  {counts.inviteSkipped > 0 && (
                    <>
                      <span aria-hidden="true" className="text-caption">
                        ·
                      </span>
                      <span className="truncate text-caption">
                        {counts.inviteSkipped} tanpa email dilewati
                      </span>
                    </>
                  )}
                  <span className="flex-1" />
                  {counts.invite > 0 && (
                    <Button
                      disabled={bulkPending !== ""}
                      onClick={onBulkInvite}
                      size="sm"
                      type="button"
                    >
                      {bulkPending === "invite" ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <UserPlus aria-hidden="true" data-icon="inline-start" />
                      )}
                      Undang ({counts.invite})
                    </Button>
                  )}
                  {counts.resend > 0 && (
                    <Button
                      disabled={bulkPending !== ""}
                      onClick={onBulkResend}
                      size="sm"
                      type="button"
                    >
                      {bulkPending === "resend" ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <Send aria-hidden="true" data-icon="inline-start" />
                      )}
                      Kirim ulang ({counts.resend})
                    </Button>
                  )}
                  <Button
                    onClick={onClearSelection}
                    size="sm"
                    type="button"
                    variant="ghost"
                  >
                    Batalkan pilihan
                  </Button>
                </div>
              ) : (
                <div
                  className={`grid min-w-0 flex-1 ${COLUMNS} text-[10px] font-semibold tracking-[0.06em] whitespace-nowrap text-muted-foreground uppercase`}
                >
                  <span>Nama</span>
                  <span className="hidden md:block">Outlet · peran</span>
                  <span className="hidden md:block">Status akun</span>
                </div>
              )}
            </div>
            <ul aria-label="Karyawan">
              {rows.map((employee) => {
                const selected = selectedId === employee.id
                const age = statusAge(employee)
                return (
                  <li
                    className={`flex items-center border-b border-b-border pr-3 pl-[13px] ${selectableRowFrame(selected)}`}
                    data-selected={selected || undefined}
                    key={employee.id}
                  >
                    {bulkTab && (
                      <span className="flex w-7 shrink-0 items-center">
                        <Checkbox
                          aria-label={`Pilih ${employee.name}`}
                          checked={selection.includes(employee.id)}
                          onCheckedChange={() => onToggle(employee.id)}
                        />
                      </span>
                    )}
                    <button
                      aria-current={selected ? "true" : undefined}
                      className={`grid min-h-[52px] min-w-0 flex-1 ${COLUMNS} py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary`}
                      id={`karyawan-row-${employee.id}`}
                      onClick={() => onSelect(employee.id)}
                      type="button"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-label">
                          {employee.name}
                        </span>
                        <span className="block truncate text-caption">
                          {employee.email ??
                            (showPhone ? employee.phone : null) ??
                            "Tanpa kontak"}
                        </span>
                      </span>
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 md:hidden">
                        <StatusPill employee={employee} />
                        <span className="truncate text-caption">
                          {outletName(outlets, employee.outletId)} ·{" "}
                          {ROLE_LABELS[employee.role]}
                          {age ? ` · ${age}` : ""}
                        </span>
                      </span>
                      <span className="min-w-0 hidden md:block">
                        <span className="block truncate text-[12px]">
                          {outletName(outlets, employee.outletId)}
                        </span>
                        <span className="block truncate text-caption">
                          {ROLE_LABELS[employee.role]}
                        </span>
                      </span>
                      <span className="hidden min-w-0 flex-col items-start gap-0.5 md:flex">
                        <StatusPill employee={employee} />
                        {age && <span className="text-caption">{age}</span>}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
        <p className="sr-only">
          Pindah karyawan dengan tombol panah atas/bawah atau J/K.
        </p>
      </Card>
    </section>
  )
}

function FilterChip({
  label,
  onRemove,
}: {
  label: string
  onRemove: () => void
}) {
  return (
    <button
      aria-label={`Hapus filter ${label}`}
      className="inline-flex h-7 items-center gap-1 rounded-[6px] bg-muted px-2 text-[12px] hover:bg-muted/70"
      onClick={onRemove}
      type="button"
    >
      {label}
      <X aria-hidden="true" className="size-3" />
    </button>
  )
}
