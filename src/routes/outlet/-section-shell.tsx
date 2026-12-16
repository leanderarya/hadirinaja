import { Pencil } from "lucide-react"
import type { ReactNode } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import type { SectionId } from "./-types"

export type SectionSaveError = {
  message: string
  isConflict?: boolean
} | null

export function SectionErrorAlert({
  error,
  onReload,
}: {
  error: SectionSaveError
  onReload?: () => void
}) {
  if (!error) return null
  return (
    <Alert variant="destructive">
      <AlertDescription className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span>{error.message}</span>
        {error.isConflict && onReload && (
          <Button
            className="min-h-11 w-full shrink-0 sm:min-h-8 sm:w-auto"
            onClick={onReload}
            size="sm"
            type="button"
            variant="outline"
          >
            Muat ulang
          </Button>
        )}
      </AlertDescription>
    </Alert>
  )
}

export function SectionFormFooter({
  onCancel,
  pending,
}: {
  onCancel: () => void
  pending: boolean
}) {
  return (
    <CardFooter className="grid grid-cols-1 gap-2 border-t border-border bg-surface-wash py-3 min-[360px]:grid-cols-2 sm:flex sm:flex-row sm:justify-end">
      <Button
        className="order-2 min-h-11 w-full min-[360px]:order-1 sm:min-h-9 sm:w-auto"
        disabled={pending}
        onClick={onCancel}
        type="button"
        variant="outline"
      >
        Batal
      </Button>
      <Button
        className="order-1 min-h-11 w-full min-[360px]:order-2 sm:min-h-9 sm:w-auto"
        disabled={pending}
        type="submit"
      >
        {pending && <Spinner data-icon="inline-start" />}
        {pending ? "Menyimpan…" : "Simpan"}
      </Button>
    </CardFooter>
  )
}

export function SettingsSectionCard({
  actionLabel = "Ubah",
  children,
  description,
  editing,
  error,
  hasOverride = false,
  id,
  onCancel,
  onEdit,
  onReload,
  onSave,
  pending,
  readOnly,
  summary,
  title,
}: {
  actionLabel?: string
  children?: ReactNode
  description?: ReactNode
  editing: boolean
  error?: SectionSaveError
  hasOverride?: boolean
  id: SectionId
  onCancel: () => void
  onEdit: () => void
  onReload?: () => void
  onSave: () => void
  pending: boolean
  readOnly: boolean
  summary?: ReactNode
  title: string
}) {
  const headingId = `section-heading-${id}`

  return (
    <Card
      aria-labelledby={headingId}
      className={cn(
        "shrink-0 gap-0 py-0 nexus:gap-0",
        editing && "border-primary/50"
      )}
      data-settings-section={id}
      role="region"
    >
      <CardHeader className="py-4">
        <CardTitle className="flex flex-wrap items-center gap-2">
          <h3 className="text-lead text-foreground" id={headingId}>
            {title}
          </h3>
          {!editing && hasOverride && (
            <Badge data-testid={`section-override-${id}`} variant="info">
              Khusus
            </Badge>
          )}
        </CardTitle>
        {(description || (!editing && summary)) && (
          <CardDescription className="text-body text-muted-foreground">
            {!editing && summary ? summary : description}
          </CardDescription>
        )}
        {!editing && !readOnly && (
          <CardAction>
            <Button
              aria-label={`${actionLabel} ${title}`}
              className="min-h-11 sm:min-h-8"
              disabled={pending}
              onClick={onEdit}
              size="sm"
              type="button"
              variant="outline"
            >
              <Pencil aria-hidden="true" data-icon="inline-start" />
              {actionLabel}
            </Button>
          </CardAction>
        )}
      </CardHeader>

      {editing ? (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            onSave()
          }}
        >
          <CardContent className="flex flex-col gap-4 border-t border-border py-4">
            {children}
            <SectionErrorAlert error={error ?? null} onReload={onReload} />
          </CardContent>
          <SectionFormFooter onCancel={onCancel} pending={pending} />
        </form>
      ) : (
        (children || error) && (
          <CardContent className="flex flex-col gap-3 border-t border-border py-4">
            {children}
            <SectionErrorAlert error={error ?? null} onReload={onReload} />
          </CardContent>
        )
      )}
    </Card>
  )
}

export function OutletFieldSource({
  fieldLabel,
  hasOverride,
  isOrg,
  onRevert,
  orgValueText,
  pending = false,
  readOnly,
}: {
  fieldLabel: string
  hasOverride: boolean
  isOrg: boolean
  onRevert: () => void
  orgValueText: string
  pending?: boolean
  readOnly: boolean
}) {
  if (isOrg) return null

  if (!hasOverride) {
    return (
      <p className="text-caption" data-testid="field-source-inherited">
        Ikut semua outlet ({orgValueText})
      </p>
    )
  }

  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-1"
      data-testid="field-source-override"
    >
      <Badge variant="info">Khusus outlet ini</Badge>
      {!readOnly && (
        <Button
          aria-label={`Kembalikan ${fieldLabel} ke semua outlet`}
          className="h-auto min-h-7 px-0 py-0.5 text-xs text-primary"
          disabled={pending}
          onClick={onRevert}
          size="xs"
          type="button"
          variant="link"
        >
          Kembalikan ke semua outlet
        </Button>
      )}
    </div>
  )
}
