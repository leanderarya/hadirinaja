import { ChevronLeft, ChevronRight } from "lucide-react"
import type * as React from "react"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"

export type DataTableColumn<Row> = {
  id: string
  header: React.ReactNode
  cell: (row: Row) => React.ReactNode
  align?: "start" | "end"
  /** Width or visibility classes, e.g. "w-40" or "hidden md:table-cell". */
  className?: string
}

/**
 * Nexus data table (pen "Recent Transactions"): canvas header band with 10px
 * uppercase labels, 48px rows, primary-soft selection. Loading renders
 * skeleton rows in the same grid so the layout does not shift.
 */
export function DataTable<Row>({
  columns,
  rows,
  getRowId,
  caption,
  loading = false,
  loadingRows = 5,
  empty,
  selectedRowId,
  onRowSelect,
  rowLabel,
  className,
}: {
  columns: DataTableColumn<Row>[]
  rows: Row[]
  getRowId: (row: Row) => string
  /** Visually hidden table caption for assistive technology. */
  caption: string
  loading?: boolean
  loadingRows?: number
  /** Rendered across all columns when there are no rows and not loading. */
  empty?: React.ReactNode
  selectedRowId?: string | null
  /** Makes rows selectable; detail opens in a drawer, not a new page. */
  onRowSelect?: (row: Row) => void
  /** Accessible name for a selectable row, e.g. "Buka detail Rani". */
  rowLabel?: (row: Row) => string
  className?: string
}) {
  const alignClass = (align?: "start" | "end") =>
    align === "end" ? "text-end" : "text-start"

  return (
    <Table className={className} containerProps={{ "aria-busy": loading }}>
      <TableCaption className="sr-only">{caption}</TableCaption>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {columns.map((column) => (
            <TableHead
              className={cn(alignClass(column.align), column.className)}
              key={column.id}
            >
              {column.header}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {loading
          ? Array.from({ length: loadingRows }, (_, index) => (
              <TableRow
                className="hover:bg-transparent"
                key={`loading-${index}`}
              >
                {columns.map((column) => (
                  <TableCell className={column.className} key={column.id}>
                    <Skeleton className="h-3.5 w-3/4 rounded-sm" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          : null}
        {!loading && rows.length === 0 && empty ? (
          <TableRow className="hover:bg-transparent">
            <TableCell
              className="h-auto whitespace-normal"
              colSpan={columns.length}
            >
              {empty}
            </TableCell>
          </TableRow>
        ) : null}
        {!loading
          ? rows.map((row) => {
              const id = getRowId(row)
              const selected = selectedRowId === id
              const selectable = Boolean(onRowSelect)
              return (
                <TableRow
                  aria-label={selectable ? rowLabel?.(row) : undefined}
                  aria-selected={selectable ? selected : undefined}
                  className={cn(
                    selectable &&
                      "cursor-pointer focus-visible:bg-surface-wash focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
                    selected && "bg-secondary hover:bg-secondary"
                  )}
                  data-state={selected ? "selected" : undefined}
                  key={id}
                  onClick={selectable ? () => onRowSelect?.(row) : undefined}
                  onKeyDown={
                    selectable
                      ? (event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault()
                            onRowSelect?.(row)
                          }
                        }
                      : undefined
                  }
                  tabIndex={selectable ? 0 : undefined}
                >
                  {columns.map((column) => (
                    <TableCell
                      className={cn(alignClass(column.align), column.className)}
                      key={column.id}
                    >
                      {column.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              )
            })
          : null}
      </TableBody>
    </Table>
  )
}

/** Pen pagination: range label on the left, 28px page buttons on the right. */
export function DataTablePagination({
  page,
  pageCount,
  rangeLabel,
  onPageChange,
  disabled = false,
  className,
}: {
  /** 1-based current page. */
  page: number
  pageCount: number
  /** e.g. "1–8 dari 1.284 karyawan". */
  rangeLabel: string
  onPageChange: (page: number) => void
  disabled?: boolean
  className?: string
}) {
  const pages = visiblePages(page, pageCount)
  return (
    <nav
      aria-label="Halaman tabel"
      className={cn(
        "flex min-w-0 flex-wrap items-center justify-between gap-3",
        className
      )}
    >
      <p className="text-label text-muted-foreground tabular-nums">
        {rangeLabel}
      </p>
      {pageCount > 1 ? (
        <div className="flex items-center gap-1">
          <Button
            aria-label="Halaman sebelumnya"
            disabled={disabled || page <= 1}
            onClick={() => onPageChange(page - 1)}
            size="icon-sm"
            variant="outline"
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          {pages.map((entry, index) =>
            entry === "gap" ? (
              <span
                aria-hidden="true"
                className="flex size-7 items-center justify-center text-label text-muted-foreground"
                key={`gap-${index}`}
              >
                …
              </span>
            ) : (
              <Button
                aria-current={entry === page ? "page" : undefined}
                aria-label={`Halaman ${entry}`}
                className={cn(
                  "tabular-nums",
                  entry !== page && "text-muted-foreground"
                )}
                disabled={disabled}
                key={entry}
                onClick={() => onPageChange(entry)}
                size="icon-sm"
                variant={entry === page ? "default" : "ghost"}
              >
                {entry}
              </Button>
            )
          )}
          <Button
            aria-label="Halaman berikutnya"
            disabled={disabled || page >= pageCount}
            onClick={() => onPageChange(page + 1)}
            size="icon-sm"
            variant="outline"
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    </nav>
  )
}

/** Pages to show: first, last, current ±1, with gaps; at most 7 entries. */
export function visiblePages(
  page: number,
  pageCount: number
): Array<number | "gap"> {
  if (pageCount <= 7) {
    return Array.from({ length: pageCount }, (_, index) => index + 1)
  }
  const around = [page - 1, page, page + 1].filter(
    (entry) => entry > 1 && entry < pageCount
  )
  const result: Array<number | "gap"> = [1]
  if (around[0] !== undefined && around[0] > 2) result.push("gap")
  result.push(...around)
  const last = around.at(-1)
  if (last !== undefined && last < pageCount - 1) result.push("gap")
  result.push(pageCount)
  return result
}
