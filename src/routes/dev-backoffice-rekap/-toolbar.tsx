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
  DATA_START,
  formatRange,
  OUTLETS,
  type Period,
  PRESET_PERIODS,
  type PresetPeriod,
  TODAY,
} from "./-data"

export function RekapHeader({
  canDownload,
  onDownload,
  showDownload = true,
}: {
  canDownload: boolean
  onDownload: () => void
  showDownload?: boolean
}) {
  return (
    <PageHeader
      actions={
        showDownload ? (
          <Button
            disabled={!canDownload}
            onClick={onDownload}
            type="button"
            variant="outline"
          >
            <Download aria-hidden="true" data-icon="inline-start" />
            Unduh CSV
          </Button>
        ) : undefined
      }
      className="shrink-0 md:min-h-8 md:items-center"
      title="Rekap"
    />
  )
}

const PRESETS = Object.keys(PRESET_PERIODS) as PresetPeriod[]

function CustomRange({
  active,
  from,
  to,
  onApply,
}: {
  active: boolean
  from: string
  to: string
  onApply: (from: string, to: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [draftFrom, setDraftFrom] = useState(from)
  const [draftTo, setDraftTo] = useState(to)
  const error =
    !draftFrom || !draftTo
      ? "Isi kedua tanggal."
      : draftFrom > draftTo
        ? "Tanggal akhir harus sama atau setelah tanggal awal."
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
            Data contoh tersedia sejak 1 Okt 2026.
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
                max={TODAY}
                min={DATA_START}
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
                max={TODAY}
                min={DATA_START}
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
  onPeriodChange: (period: PresetPeriod) => void
  onCustomRange: (from: string, to: string) => void
  onOutletChange: (outlet: string) => void
  onQueryChange: (query: string) => void
}) {
  return (
    <section
      aria-label="Filter rekap"
      className="flex shrink-0 items-center gap-2"
    >
      <div
        aria-label="Periode"
        className="flex items-center gap-2"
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
              {PRESET_PERIODS[id].label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <CustomRange
          active={period === "custom"}
          from={range.from}
          onApply={onCustomRange}
          to={range.to}
        />
      </div>
      <span className="flex-1" />
      <NativeSelect
        aria-label="Filter outlet"
        className="w-40"
        disabled={disabled}
        onChange={(event) => onOutletChange(event.target.value)}
        value={outlet}
      >
        <NativeSelectOption value="all">Semua outlet</NativeSelectOption>
        {OUTLETS.map(({ id, name }) => (
          <NativeSelectOption key={id} value={id}>
            {name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <label className="relative block w-56">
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
