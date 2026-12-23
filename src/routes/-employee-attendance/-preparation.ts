import { ApiError, apiRequest } from "@/lib/api"

export const PREPARATION_NETWORK_COPY =
  "Koneksi terputus. Absen belum terkirim."
export const PREPARATION_STORAGE_COPY =
  "HP tidak dapat menyimpan foto absen sementara. Buka aplikasi di Safari/Chrome biasa (bukan mode Private atau dari WhatsApp) dan pastikan memori HP cukup."

export function isPreparationNetworkError(error: unknown): boolean {
  return (
    error instanceof TypeError ||
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof ApiError && error.status >= 500)
  )
}

export async function requestPreparation<T>(path: string): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await apiRequest<T>(path)
    } catch (error) {
      if (!isPreparationNetworkError(error) || attempt >= 2) throw error
      await new Promise((resolve) =>
        window.setTimeout(resolve, attempt === 0 ? 1000 : 3000)
      )
    }
  }
}

export function preparationFailureClass(
  error: unknown,
  storageFailed: boolean
) {
  if (storageFailed) return "storage"
  if (
    error instanceof ApiError &&
    (error.status === 401 || error.status === 419)
  )
    return "session"
  if (isPreparationNetworkError(error)) return "network"
  return "unknown"
}

export function preparationFailureCopy(failureClass: string) {
  if (failureClass === "network") return PREPARATION_NETWORK_COPY
  if (failureClass === "storage") return PREPARATION_STORAGE_COPY
  if (failureClass === "unknown")
    return "Absen belum terkirim karena terjadi kendala. Coba lagi; bila berulang, hubungi Owner."
  return "Sesi berakhir. Silakan masuk kembali untuk melanjutkan absen."
}
