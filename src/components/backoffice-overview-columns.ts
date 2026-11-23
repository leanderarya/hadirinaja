export type ColumnKey = "status" | "employee" | "value"

export const columnOrder: ColumnKey[] = ["status", "employee", "value"]

export function getVisibleColumnOrder(
  visibleColumns: readonly ColumnKey[]
): ColumnKey[] {
  return columnOrder.filter((column) => visibleColumns.includes(column))
}

export function toggleVisibleColumn(
  current: readonly ColumnKey[],
  column: ColumnKey,
  checked: boolean
): ColumnKey[] {
  if (!checked && current.length === 1) return [...current]

  const selected = new Set(current)
  if (checked) selected.add(column)
  else selected.delete(column)
  return getVisibleColumnOrder([...selected])
}
