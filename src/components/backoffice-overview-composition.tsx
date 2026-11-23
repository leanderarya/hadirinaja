import { ArrowDown01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useMemo, useState } from "react"
import {
  type ColumnKey,
  columnOrder,
  getVisibleColumnOrder,
  toggleVisibleColumn,
} from "@/components/backoffice-overview-columns"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

const summaryItems = [
  {
    label: "Presensi masuk",
    helper: "Karyawan dengan sesi presensi masuk",
    value: "14 / 18",
    progress: 22,
  },
  {
    label: "Menunggu tinjauan",
    helper: "Permintaan tinjauan presensi",
    value: "02",
    progress: 66,
  },
]

const sampleRows = [
  {
    id: 1,
    status: "Sudah ditinjau",
    employee: "Karyawan contoh 01",
    value: "1 sesi",
  },
  {
    id: 2,
    status: "Menunggu tinjauan",
    employee: "Karyawan contoh 02",
    value: "1 sesi",
  },
  {
    id: 3,
    status: "Menunggu tinjauan",
    employee: "Karyawan contoh 03",
    value: "2 sesi",
  },
  {
    id: 4,
    status: "Sudah ditinjau",
    employee: "Karyawan contoh 04",
    value: "1 sesi",
  },
  {
    id: 5,
    status: "Belum ditinjau",
    employee: "Karyawan contoh 05",
    value: "1 sesi",
  },
]

const columnLabels: Record<ColumnKey, string> = {
  status: "Status",
  employee: "Karyawan",
  value: "Jumlah sesi",
}

export function BackofficeOverviewComposition() {
  const [filter, setFilter] = useState("")
  const [selectedRows, setSelectedRows] = useState<number[]>([])
  const [visibleColumns, setVisibleColumns] = useState<ColumnKey[]>(columnOrder)
  const visibleColumnOrder = getVisibleColumnOrder(visibleColumns)
  const filteredRows = useMemo(
    () =>
      sampleRows.filter((row) =>
        row.employee
          .toLocaleLowerCase("id")
          .includes(filter.toLocaleLowerCase("id"))
      ),
    [filter]
  )
  const allVisibleSelected =
    filteredRows.length > 0 &&
    filteredRows.every((row) => selectedRows.includes(row.id))
  const someVisibleSelected = filteredRows.some((row) =>
    selectedRows.includes(row.id)
  )

  function toggleRow(id: number, checked: boolean) {
    setSelectedRows((current) =>
      checked
        ? [...new Set([...current, id])]
        : current.filter((rowId) => rowId !== id)
    )
  }

  function toggleColumn(column: ColumnKey, checked: boolean) {
    setVisibleColumns((current) =>
      toggleVisibleColumn(current, column, checked)
    )
  }

  return (
    <div className="grid min-w-0 overflow-hidden rounded-[var(--radius-card-lg)] border bg-background md:grid-cols-[13rem_minmax(0,1fr)]">
      <aside className="border-b bg-muted/30 p-4 md:border-b-0 md:border-r">
        <div className="flex flex-col gap-6">
          <div>
            <p className="text-label">HadirinAja</p>
            <p className="text-caption text-muted-foreground">
              Backoffice · contoh
            </p>
          </div>
          <section aria-label="Bagian contoh">
            <p className="mb-2 text-caption text-muted-foreground">
              Operasional
            </p>
            <p className="flex min-h-11 items-center rounded-[var(--radius-nav)] bg-primary/10 px-3 text-label text-primary">
              Ringkasan
            </p>
          </section>
        </div>
      </aside>

      <section
        aria-label="Pratinjau ringkasan operasional"
        className="flex min-w-0 flex-col gap-6 p-4 md:p-6"
      >
        <header className="flex min-w-0 flex-col gap-1 border-b pb-4">
          <p className="text-caption text-muted-foreground">
            Organisasi contoh / Operasional
          </p>
          <h2 className="text-title">Ringkasan operasional</h2>
          <p className="text-body text-muted-foreground">
            Data contoh statis untuk pratinjau. Tidak terhubung ke data
            operasional.
          </p>
        </header>

        <section
          aria-label="Ringkasan kehadiran"
          className="grid min-w-0 gap-4 md:grid-cols-2"
        >
          {summaryItems.map((item) => (
            <Card className="shadow-sm" key={item.label}>
              <CardContent className="flex items-center gap-6 p-6">
                <div
                  aria-label={`Indikator visual contoh untuk ${item.label}`}
                  className="relative size-16 shrink-0"
                  role="img"
                >
                  <svg
                    aria-hidden="true"
                    className="size-full -rotate-90"
                    viewBox="0 0 36 36"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <circle
                      className="stroke-muted/30"
                      cx="18"
                      cy="18"
                      fill="none"
                      r="14"
                      strokeWidth="5"
                    />
                    <circle
                      className="stroke-blue-600"
                      cx="18"
                      cy="18"
                      fill="none"
                      r="14"
                      strokeDasharray="88"
                      strokeDashoffset={item.progress}
                      strokeLinecap="round"
                      strokeWidth="5"
                    />
                  </svg>
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-semibold">{item.label}</h3>
                  <p className="text-sm text-muted-foreground">{item.helper}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p className="whitespace-nowrap text-2xl font-bold tracking-tight">
                      {item.value}
                    </p>
                    <Badge
                      className="rounded-full border-transparent bg-green-50 px-2 py-0.5 text-[10px] font-bold text-green-600 hover:bg-green-50"
                      variant="secondary"
                    >
                      Contoh
                    </Badge>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </section>

        <Card className="min-w-0 shadow-sm">
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <CardTitle>Pemeriksaan presensi</CardTitle>
                <CardDescription>
                  Daftar contoh statis · semua perubahan tetap lokal di
                  pratinjau.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="secondary">Data contoh</Badge>
                <Button
                  onClick={() => {
                    setFilter("")
                    setSelectedRows([])
                    setVisibleColumns(columnOrder)
                  }}
                  size="sm"
                  variant="outline"
                >
                  Reset contoh
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap items-center justify-between gap-3 py-4">
              <label className="sr-only" htmlFor="backoffice-sample-filter">
                Filter karyawan contoh
              </label>
              <Input
                autoComplete="off"
                className="h-9 min-w-0 bg-transparent sm:max-w-sm"
                id="backoffice-sample-filter"
                name="sample-filter"
                onChange={(event) => setFilter(event.currentTarget.value)}
                placeholder="Filter karyawan contoh..."
                value={filter}
              />
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button className="h-9" variant="outline" />}
                >
                  Kolom
                  <HugeiconsIcon
                    className="ml-2 size-4"
                    icon={ArrowDown01Icon}
                  />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {(Object.keys(columnLabels) as ColumnKey[]).map((column) => (
                    <DropdownMenuCheckboxItem
                      checked={visibleColumns.includes(column)}
                      disabled={
                        visibleColumns.length === 1 &&
                        visibleColumns.includes(column)
                      }
                      key={column}
                      onCheckedChange={(checked) =>
                        toggleColumn(column, checked)
                      }
                    >
                      {columnLabels[column]}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div className="rounded-md border">
              <Table
                containerProps={{
                  "aria-label": "Tabel pemeriksaan presensi contoh",
                  className:
                    "rounded-md focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2",
                  role: "region",
                  tabIndex: 0,
                }}
              >
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12 text-center">
                      <Checkbox
                        aria-label="Pilih semua baris yang terlihat"
                        checked={allVisibleSelected}
                        indeterminate={
                          someVisibleSelected && !allVisibleSelected
                        }
                        onCheckedChange={(checked) => {
                          const selected = checked === true
                          setSelectedRows((current) =>
                            selected
                              ? [
                                  ...new Set([
                                    ...current,
                                    ...filteredRows.map((row) => row.id),
                                  ]),
                                ]
                              : current.filter(
                                  (id) =>
                                    !filteredRows.some((row) => row.id === id)
                                )
                          )
                        }}
                      />
                    </TableHead>
                    {visibleColumnOrder.map((column) => (
                      <TableHead
                        className={
                          column === "value" ? "text-right" : undefined
                        }
                        key={column}
                      >
                        {columnLabels[column]}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="text-center">
                        <Checkbox
                          aria-label={`Pilih ${row.employee}`}
                          checked={selectedRows.includes(row.id)}
                          onCheckedChange={(checked) =>
                            toggleRow(row.id, checked === true)
                          }
                        />
                      </TableCell>
                      {visibleColumnOrder.map((column) => (
                        <TableCell
                          className={
                            column === "value" ? "text-right" : undefined
                          }
                          key={column}
                        >
                          {column === "status" ? (
                            <div className="flex items-center gap-2">
                              <span
                                aria-hidden="true"
                                className={`size-1.5 rounded-full ${
                                  row.status === "Sudah ditinjau"
                                    ? "bg-green-500"
                                    : row.status === "Menunggu tinjauan"
                                      ? "bg-yellow-500"
                                      : "bg-red-500"
                                }`}
                              />
                              {row.status}
                            </div>
                          ) : (
                            row[column]
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                  {filteredRows.length === 0 && (
                    <TableRow>
                      <TableCell
                        className="text-center text-muted-foreground"
                        colSpan={visibleColumns.length + 1}
                      >
                        Tidak ada karyawan contoh yang cocok.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 py-4">
              <p
                aria-live="polite"
                className="mr-auto text-sm text-muted-foreground"
              >
                {selectedRows.length} dari {sampleRows.length} baris contoh
                dipilih.
              </p>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  )
}
