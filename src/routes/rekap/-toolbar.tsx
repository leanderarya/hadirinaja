import { CalendarRange, Download, Search } from "lucide-react"
import { useState } from "react"
import { PageHeader } from "@/components/backoffice/page-header"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { toggleVariants } from "@/components/ui/toggle"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  formatRange,
  MAX_RANGE_DAYS,
  type Period,
  PRESET_PERIODS,
  type PresetPeriod,
  TODAY,
} from "./-data"

export type OutletOption = { id: string; name: string }

export function RekapHeader({
  canDownload,
  downloadBusy = false,
  onDownload,
  showDownload = true,
  showTitle = true,
  downloadLabel = "Unduh CSV",
}: {
  canDownload: boolean
  downloadBusy?: boolean
  onDownload: () => void
  showDownload?: boolean
  /** The production page frame already renders the "Rekap" title. */
  showTitle?: boolean
  downloadLabel?: string
}) {
  const action = showDownload ? (
    <Button
      disabled={!canDownload || downloadBusy}
      onClick={onDownload}
      type="button"
      variant="outline"
    >
      <Download aria-hidden="true" data-icon="inline-start" />
      {downloadBusy ? "Menyiapkan…" : downloadLabel}
    </Button>
  ) : null
  if (!showTitle)
    return <div className="flex shrink-0 justify-end">{action}</div>
  return (
    <PageHeader
      actions={action ?? undefined}
      className="shrink-0 md:min-h-8 md:items-center"
      title="Rekap"
    />
  )
}

const PRESETS = Object.keys(PRESET_PERIODS) as PresetPeriod[]
const PRESET_LABEL_BY_PERIOD: Record<PresetPeriod, string> = {
  week: PRESET_PERIODS.week.label,
  month: PRESET_PERIODS.month.label,
  "last-month": PRESET_PERIODS["last-month"].label,
}

function CustomRange({
  active,
  from,
  to,
  min,
  max,
  onApply,
}: {
  active: boolean
  from: string
  to: string
  min?: string
  max: string
  onApply: (from: string, to: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [draftFrom, setDraftFrom] = useState(from)
  const [draftTo, setDraftTo] = useState(to)
  const days =
    draftFrom && draftTo && draftFrom <= draftTo
      ? Math.round(
          (Date.parse(`${draftTo}T00:00:00Z`) -
            Date.parse(`${draftFrom}T00:00:00Z`)) /
            86_400_000
        ) + 1
      : 0
  const error =
    !draftFrom || !draftTo
      ? "Isi kedua tanggal."
      : draftFrom > draftTo
        ? "Tanggal akhir harus sama atau setelah tanggal awal."
        : days > MAX_RANGE_DAYS
          ? `Rentang maksimal ${MAX_RANGE_DAYS} hari. Persempit tanggal.`
          : ""
  return (
    <Popover
      onOpenChange={(next) => {
        if (next) {
          setDraftFrom(from)
          setDraftTo(to)
        }
        setOpen(next)
      }}
      open={open}
    >
      <PopoverTrigger
        render={
          <button
            aria-pressed={active}
            className={toggleVariants({ variant: "outline", size: "sm" })}
            type="button"
          />
        }
      >
        <CalendarRange aria-hidden="true" data-icon="inline-start" />
        {active ? formatRange(from, to) : "Pilih tanggal"}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-3">
        <PopoverHeader>
          <PopoverTitle className="text-label">Pilih tanggal</PopoverTitle>
          <PopoverDescription className="text-caption">
            Maksimal {MAX_RANGE_DAYS} hari, memakai kalender WIB.
          </PopoverDescription>
        </PopoverHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (error) return
            onApply(draftFrom, draftTo)
            setOpen(false)
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1" htmlFor="rekap-range-from">
              <span className="text-caption">Dari</span>
              <input
                aria-describedby={error ? "rekap-range-error" : undefined}
                aria-invalid={Boolean(error) || undefined}
                className="h-8 rounded-[8px] border border-border bg-card px-2 text-[12px] tabular-nums focus-visible:border-primary focus-visible:outline-none"
                id="rekap-range-from"
                max={draftTo || max}
                min={min || undefined}
                onChange={(event) => setDraftFrom(event.target.value)}
                type="date"
                value={draftFrom}
              />
            </label>
            <label className="flex flex-col gap-1" htmlFor="rekap-range-to">
              <span className="text-caption">Sampai</span>
              <input
                aria-describedby={error ? "rekap-range-error" : undefined}
                aria-invalid={Boolean(error) || undefined}
                className="h-8 rounded-[8px] border border-border bg-card px-2 text-[12px] tabular-nums focus-visible:border-primary focus-visible:outline-none"
                id="rekap-range-to"
                max={max}
                min={draftFrom || min || undefined}
                onChange={(event) => setDraftTo(event.target.value)}
                type="date"
                value={draftTo}
              />
            </label>
          </div>
          {error && (
            <p
              className="text-caption text-danger-strong"
              id="rekap-range-error"
            >
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              onClick={() => setOpen(false)}
              size="sm"
              type="button"
              variant="ghost"
            >
              Batal
            </Button>
            <Button disabled={Boolean(error)} size="sm" type="submit">
              Terapkan
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  )
}

export function RekapFilters({
  period,
  range,
  outlet,
  query,
  disabled,
  outlets = [],
  labels = PRESET_LABEL_BY_PERIOD,
  minDate,
  maxDate = TODAY,
  onPeriodChange,
  onCustomRange,
  onOutletChange,
  onQueryChange,
}: {
  period: Period
  range: { from: string; to: string }
  outlet: string
  query: string
  disabled: boolean
  /**
   * The outlet filter options. Defaults to none: production must never show a
   * preview fixture, so it passes the loaded dataset (undefined while loading)
   * and the DEV preview passes its fixture list explicitly.
   */
  outlets?: OutletOption[]
  labels?: Record<PresetPeriod, string>
  /** Lower bound for the custom range; omitted means no floor. */
  minDate?: string
  maxDate?: string
  onPeriodChange: (period: PresetPeriod) => void
  onCustomRange: (from: string, to: string) => void
  onOutletChange: (outlet: string) => void
  onQueryChange: (query: string) => void
}) {
  return (
    <section
      aria-label="Filter rekap"
      className="flex shrink-0 flex-wrap items-center gap-2 md:flex-nowrap"
    >
      <div
        aria-label="Periode"
        className="flex flex-wrap items-center gap-2"
        role="group"
      >
        <ToggleGroup
          aria-label="Periode cepat"
          onValueChange={(values) => {
            const next = values[0] as PresetPeriod | undefined
            if (next) onPeriodChange(next)
          }}
          size="sm"
          spacing={0}
          value={period === "custom" ? [] : [period]}
          variant="outline"
        >
          {PRESETS.map((id) => (
            <ToggleGroupItem key={id} value={id}>
              {labels[id]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <CustomRange
          active={period === "custom"}
          from={range.from}
          max={maxDate}
          min={minDate}
          onApply={onCustomRange}
          to={range.to}
        />
      </div>
      <span className="hidden flex-1 md:block" />
      <NativeSelect
        aria-label="Filter outlet"
        className="w-40 max-w-full"
        disabled={disabled}
        onChange={(event) => onOutletChange(event.target.value)}
        size="sm"
        value={outlet}
      >
        <NativeSelectOption value="all">Semua outlet</NativeSelectOption>
        {outlets.map(({ id, name }) => (
          <NativeSelectOption key={id} value={id}>
            {name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <label className="relative block w-full md:w-56">
        <span className="sr-only">Cari karyawan</span>
        <Search
          aria-hidden="true"
          className="absolute top-2 left-2.5 size-4 text-muted-foreground"
        />
        <input
          className="h-8 w-full rounded-[8px] border border-border bg-card pr-2 pl-8 text-[12px] focus-visible:border-primary focus-visible:outline-none disabled:opacity-50"
          disabled={disabled}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Cari karyawan"
          type="search"
          value={query}
        />
      </label>
    </section>
  )
}
