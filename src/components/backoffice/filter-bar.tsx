import { Search, X } from "lucide-react"
import type * as React from "react"

import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { cn } from "@/lib/utils"

/**
 * Nexus filter bar (pen "Filter Bar"): search, then filter controls and active
 * filter chips in one 32px row, with "Hapus semua" on the trailing edge.
 */
export function FilterBar({
  children,
  label = "Filter",
  onClearAll,
  clearLabel = "Hapus semua filter",
  className,
}: {
  children: React.ReactNode
  /** Accessible name for the filter group. */
  label?: string
  /** Shown only when at least one filter is active. */
  onClearAll?: () => void
  clearLabel?: string
  className?: string
}) {
  return (
    <div
      aria-label={label}
      className={cn("flex min-w-0 flex-wrap items-center gap-2", className)}
      data-slot="filter-bar"
      role="group"
    >
      {children}
      {onClearAll ? (
        <Button
          className="ms-auto text-primary hover:text-primary-hover"
          onClick={onClearAll}
          size="sm"
          variant="link"
        >
          {clearLabel}
        </Button>
      ) : null}
    </div>
  )
}

export function FilterSearch({
  value,
  onChange,
  placeholder,
  label,
  className,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  /** Accessible name; the placeholder is not a label. */
  label: string
  className?: string
}) {
  return (
    <InputGroup className={cn("w-full sm:w-[260px]", className)}>
      <InputGroupAddon>
        <Search aria-hidden="true" />
      </InputGroupAddon>
      <InputGroupInput
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        type="search"
        value={value}
      />
    </InputGroup>
  )
}

/** An active filter shown as a removable chip, e.g. "Status: Menunggu". */
export function FilterChip({
  label,
  value,
  onRemove,
}: {
  label: string
  value: string
  onRemove: () => void
}) {
  return (
    <span
      className="inline-flex h-8 min-w-0 items-center gap-1.5 rounded-md border border-brand-200 bg-secondary ps-2.5 pe-1"
      data-slot="filter-chip"
    >
      <span className="text-label text-muted-foreground">{label}:</span>
      <span className="truncate text-label font-semibold text-primary">
        {value}
      </span>
      <Button
        aria-label={`Hapus filter ${label}`}
        className="size-6 text-primary hover:bg-brand-100"
        onClick={onRemove}
        size="icon-xs"
        variant="ghost"
      >
        <X aria-hidden="true" />
      </Button>
    </span>
  )
}
