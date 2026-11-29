import type { ComponentProps } from "react"

import { cn } from "@/lib/utils"

/** Hover `/40`, selected `/60` — hover never reads as selected. */
export function selectableRowTone(selected: boolean) {
  return selected ? "bg-muted/60 hover:bg-muted/60" : "hover:bg-muted/40"
}

/**
 * Frame of a selectable list row: the 3 px left accent is always there
 * (transparent until selected) so content never shifts. Pad the left side
 * with gutter − 3 px, e.g. `pl-[13px]` for a 16 px gutter.
 */
export function selectableRowFrame(selected: boolean) {
  return cn(
    "border-l-[3px] transition-[background-color,border-color] duration-150 ease-out motion-reduce:transition-none",
    selected ? "border-l-primary" : "border-l-transparent",
    selectableRowTone(selected)
  )
}

/**
 * A list row that selects on click/Enter/Space. `aria-current="true"` marks
 * the row shown in the detail pane; the focus ring is drawn inside the row.
 * Layout (grid template, padding) comes from `className`; give extra borders
 * a side-specific colour (`border-t-border`), since `border-border` would
 * override the accent.
 */
export function SelectableRow({
  children,
  className,
  onSelect,
  selected,
  ...props
}: Omit<ComponentProps<"button">, "onClick" | "type"> & {
  onSelect: () => void
  selected: boolean
}) {
  return (
    <button
      aria-current={selected ? "true" : undefined}
      className={cn(
        "w-full text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
        selectableRowFrame(selected),
        className
      )}
      data-selected={selected || undefined}
      onClick={onSelect}
      type="button"
      {...props}
    >
      {children}
    </button>
  )
}
