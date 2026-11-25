import { type ComponentProps, type ReactNode, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"

import { backofficeMotion } from "./reduced-motion"

/** Fixture states every DEV backoffice preview can simulate. */
export type DevState =
  | "berisi"
  | "sebagian"
  | "memuat"
  | "kosong"
  | "gagal"
  | "tidak-berwenang"

export const DEV_STATE_LABELS: Record<DevState, string> = {
  berisi: "Berisi",
  sebagian: "Sebagian dimuat",
  memuat: "Memuat",
  kosong: "Kosong",
  gagal: "Gagal",
  "tidak-berwenang": "Tidak berwenang (Supervisor)",
}

/** The default set; Hari ini adds `sebagian`. */
export const DEV_STATES = [
  "berisi",
  "memuat",
  "kosong",
  "gagal",
  "tidak-berwenang",
] as const satisfies readonly DevState[]

export type DevStateOption<T extends string> = { id: T; label: string }

export function devStateOptions<T extends DevState>(
  ids: readonly T[]
): DevStateOption<T>[] {
  return ids.map((id) => ({ id, label: DEV_STATE_LABELS[id] }))
}

export function readDevState<T extends string>(
  ids: readonly T[],
  fallback: T,
  param = "state"
): T {
  if (typeof window === "undefined") return fallback
  const value = new URLSearchParams(window.location.search).get(param)
  return ids.some((id) => id === value) ? (value as T) : fallback
}

export function writeDevState<T extends string>(
  value: T,
  fallback: T,
  param = "state"
) {
  const url = new URL(window.location.href)
  if (value === fallback) url.searchParams.delete(param)
  else url.searchParams.set(param, value)
  window.history.replaceState(window.history.state, "", url)
}

/** Simulation state synced to `?state=` (the default state is omitted). */
export function useDevState<T extends string>(
  ids: readonly T[],
  fallback: T,
  param = "state"
): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() =>
    readDevState(ids, fallback, param)
  )
  function change(next: T) {
    setValue(next)
    writeDevState(next, fallback, param)
  }
  return [value, change]
}

/**
 * The header's "Pratinjau DEV" control: an outline badge that opens the
 * fixture-state picker. Extra DEV toggles go in `children`.
 */
export function DevStatePopover<T extends string>({
  children,
  contentProps,
  id = "dev-state",
  label = "Keadaan pratinjau",
  onChange,
  options,
  value,
}: {
  children?: ReactNode
  contentProps?: Omit<ComponentProps<typeof PopoverContent>, "children">
  id?: string
  label?: string
  onChange: (value: T) => void
  options: readonly DevStateOption<T>[]
  value: T
}) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            aria-label="Pratinjau DEV, atur keadaan"
            className="rounded-sm focus-visible:outline-2 focus-visible:outline-primary"
            type="button"
          />
        }
      >
        <Badge variant="outline">Pratinjau DEV</Badge>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-64 gap-3"
        {...backofficeMotion}
        {...contentProps}
      >
        <PopoverHeader>
          <PopoverTitle className="text-label">Pratinjau DEV</PopoverTitle>
          <PopoverDescription className="text-caption">
            Data contoh offline. Tidak ada data produksi.
          </PopoverDescription>
        </PopoverHeader>
        <label className="flex flex-col gap-1" htmlFor={id}>
          <span className="text-caption">{label}</span>
          <NativeSelect
            className="w-full"
            id={id}
            onChange={(event) => onChange(event.target.value as T)}
            value={value}
          >
            {options.map((option) => (
              <NativeSelectOption key={option.id} value={option.id}>
                {option.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
        {children}
      </PopoverContent>
    </Popover>
  )
}
