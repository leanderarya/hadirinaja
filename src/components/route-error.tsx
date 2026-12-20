import { useEffect } from "react"
import { cn } from "@/lib/utils"

const CHUNK_LOAD_PATTERNS = [
  "unable to preload css",
  "failed to fetch dynamically imported module",
  "error loading dynamically imported module",
  "importing a module script failed",
] as const

export type RouteErrorKind = "connection" | "generic"

type RouteErrorCopy = {
  heading: string
  description: string
}

const ROUTE_ERROR_COPY: Record<RouteErrorKind, RouteErrorCopy> = {
  connection: {
    heading: "Halaman belum bisa dibuka",
    description: "Periksa koneksi, lalu coba lagi.",
  },
  generic: {
    heading: "Terjadi kendala saat membuka halaman",
    description:
      "Coba lagi. Jika masih terjadi, hubungi admin organisasi Anda.",
  },
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  if (typeof error === "string") {
    return error
  }
  return ""
}

export function isConnectionError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true
  }
  const message = getErrorMessage(error).toLowerCase()
  return CHUNK_LOAD_PATTERNS.some((pattern) => message.includes(pattern))
}

export function getRouteErrorKind(error: unknown): RouteErrorKind {
  return isConnectionError(error) ? "connection" : "generic"
}

export function RouteErrorView({
  kind,
  onRetry,
  className,
}: {
  kind: RouteErrorKind
  onRetry: () => void
  className?: string
}) {
  const copy = ROUTE_ERROR_COPY[kind]

  return (
    <main
      className={cn(
        "mx-auto flex min-h-dvh w-full min-w-0 max-w-md flex-col items-center justify-center gap-4 px-6 py-10 text-center",
        className
      )}
      role="alert"
    >
      <h1 className="text-title text-foreground [overflow-wrap:anywhere]">
        {copy.heading}
      </h1>
      <p className="text-body text-muted-foreground [overflow-wrap:anywhere]">
        {copy.description}
      </p>
      <button
        className="mt-2 inline-flex min-h-11 min-w-32 shrink-0 cursor-pointer items-center justify-center rounded-[12px] border border-transparent bg-primary px-5 font-semibold text-primary-foreground text-sm outline-none transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background nexus:min-h-11 nexus:rounded-md nexus:font-semibold nexus:text-xs nexus:hover:bg-primary-hover"
        onClick={onRetry}
        type="button"
      >
        Coba lagi
      </button>
    </main>
  )
}

export function RouteError({ error }: { error: unknown }) {
  const kind = getRouteErrorKind(error)
  const title = `${ROUTE_ERROR_COPY[kind].heading} | HadirinAja`

  useEffect(() => {
    // Keep the underlying error visible to developers in production,
    // since TanStack Router's CatchBoundary only warns in dev.
    console.error(error)
  }, [error])

  useEffect(() => {
    // Mutate document.title directly to avoid rendering a duplicate <title>
    // alongside HeadContent.
    const previousTitle = document.title
    document.title = title
    return () => {
      document.title = previousTitle
    }
  }, [title])

  return (
    <RouteErrorView
      kind={kind}
      onRetry={() => {
        window.location.reload()
      }}
    />
  )
}
