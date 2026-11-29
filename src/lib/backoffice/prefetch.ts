import type { AuthSession } from "@/lib/api"
import { todayInWib } from "@/lib/backoffice/hari-ini"
import { fetchAttendanceBoard } from "@/lib/backoffice/hari-ini-api"
import { createLainnyaApiSource } from "@/lib/backoffice/lainnya-api"
import { createRekapApiSource } from "@/lib/backoffice/rekap-api"
import { parseRekapSearch, rangeForDate } from "@/lib/backoffice/rekap-search"
import { hasCached, revalidate } from "@/lib/backoffice/swr-cache"
import { swrKeys } from "@/lib/backoffice/swr-keys"
import { createApiDataSource } from "@/routes/dev-backoffice-karyawan/-api-data"
import { presetRange, wibToday } from "@/routes/dev-backoffice-rekap/-data"
import { createApiOutletSource } from "@/routes/outlet/-api"
import { loadOutletData, outletCacheKey } from "@/routes/outlet/-workspace"
import { createApiQueueSource } from "@/routes/perlu-ditindak/-data"

export type PrefetchContext = {
  session: AuthSession
  /** The current search of the page being prefetched (Rekap needs it). */
  search?: Record<string, unknown>
}

/**
 * Warm the SWR cache for a backoffice route so a hover already has the data.
 * Fire-and-forget: navigation never waits on this, and a failure is ignored so
 * a prefetch can never surface an error. Callers must only prefetch once the
 * session is known (never for an unauthenticated user).
 */
export function prefetchRoute(route: string, context: PrefetchContext): void {
  const run = async () => {
    switch (route) {
      case "hari-ini": {
        const date = todayInWib()
        const key = swrKeys.hariIniBoard(date)
        if (hasCached(key)) return
        await revalidate(key, (signal) => fetchAttendanceBoard(date, signal))
        return
      }
      case "perlu-ditindak": {
        const key = swrKeys.queue()
        if (hasCached(key)) return
        await revalidate(key, () => createApiQueueSource().load())
        return
      }
      case "rekap": {
        const params = parseRekapSearch(context.search ?? {})
        const today = wibToday()
        const range =
          params.from && params.to
            ? { from: params.from, to: params.to }
            : params.date
              ? rangeForDate(params.date)
              : presetRange("month", today)
        const key = swrKeys.rekap(range.from, range.to, params.status)
        if (hasCached(key)) return
        const source = createRekapApiSource(context.session)
        await revalidate(key, () =>
          source.load({ from: range.from, to: range.to, status: params.status })
        )
        return
      }
      case "karyawan": {
        const roles = context.session.active_membership?.roles ?? []
        const viewerRole = roles.includes("owner") ? "owner" : "supervisor"
        const key = `${swrKeys.karyawan()}:${viewerRole}`
        if (hasCached(key)) return
        await revalidate(key, async () => {
          const result = await createApiDataSource().load()
          if (!result.ok) throw result
          return result.body
        })
        return
      }
      case "outlet": {
        const roles = context.session.active_membership?.roles ?? []
        const readOnly = !roles.includes("owner")
        const key = outletCacheKey(readOnly)
        if (hasCached(key)) return
        const source = createApiOutletSource()
        await revalidate(key, () => loadOutletData(source, readOnly))
        return
      }
      case "lainnya": {
        const key = swrKeys.lainnya()
        if (hasCached(key)) return
        await revalidate(key, () =>
          createLainnyaApiSource(context.session).load()
        )
        return
      }
      default:
        return
    }
  }
  void run().catch(() => undefined)
}
