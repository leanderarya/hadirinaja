import { ArrowLeft } from "lucide-react"
import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"

/**
 * Full-height reading detail below `md`, per DESIGN.md §11: a list selects a
 * record and the detail slides in from the right with a clear way back.
 * Desktop keeps the inline split panel; this only renders under `md`.
 */
export function DetailDrawer({
  children,
  description,
  onClose,
  open,
  title,
}: {
  children: ReactNode
  /** Spoken, not drawn: the trigger row already names the record. */
  description: string
  onClose: () => void
  open: boolean
  title: string
}) {
  return (
    <Sheet
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      open={open}
    >
      <SheetContent
        className="gap-0 overflow-hidden data-[side=right]:w-full data-[side=right]:sm:w-[440px] data-[side=right]:sm:max-w-[440px]"
        data-backoffice-motion=""
        showCloseButton={false}
        side="right"
      >
        <SheetHeader className="flex-row items-center gap-2 border-b border-border p-2">
          <Button onClick={onClose} size="sm" type="button" variant="ghost">
            <ArrowLeft aria-hidden="true" data-icon="inline-start" />
            Kembali
          </Button>
          <SheetTitle className="sr-only">{title}</SheetTitle>
          <SheetDescription className="sr-only">{description}</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-2">
          {children}
        </div>
      </SheetContent>
    </Sheet>
  )
}
