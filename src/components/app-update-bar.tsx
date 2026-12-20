import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import {
  applyAppUpdate,
  useAppUpdate,
  useAppUpdateChecks,
} from "@/lib/pwa/update-store"
import { cn } from "@/lib/utils"

export function AppUpdateBarView({
  applying = false,
  className,
  onApply,
}: {
  applying?: boolean
  className?: string
  onApply: () => void
}) {
  return (
    <div
      className={cn(
        "flex w-full min-w-0 shrink-0 flex-nowrap items-center gap-2 text-body text-foreground",
        className
      )}
      role="status"
    >
      <RefreshCw aria-hidden="true" className="size-4 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 truncate">Versi baru tersedia</span>
      <Button
        className="min-h-11 shrink-0 whitespace-nowrap px-3 nexus:min-h-11"
        disabled={applying}
        onClick={onApply}
        size="sm"
        type="button"
        variant="outline"
      >
        {applying ? <Spinner data-icon="inline-start" /> : null}
        {applying ? "Memperbarui…" : "Perbarui"}
      </Button>
    </div>
  )
}

export function AppUpdateBar({ className }: { className?: string }) {
  useAppUpdateChecks()
  const { available, applying, held } = useAppUpdate()

  if (!available || held) {
    return null
  }

  return (
    <AppUpdateBarView
      applying={applying}
      className={className}
      onApply={() => {
        void applyAppUpdate()
      }}
    />
  )
}
