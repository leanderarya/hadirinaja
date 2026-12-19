import { useCallback, useEffect, useRef, useState } from "react"
import { ApiError, apiRequest } from "@/lib/api"
import { getAuthRecoveryPath } from "@/lib/auth-navigation"

export type SubmissionAttempt = {
  endpoint: string
  payload: string
  body: Record<string, unknown>
  key: string
}

export type SubmitCallbacks<T> = {
  onSuccess: (result: T, attempt: SubmissionAttempt) => Promise<void> | void
  onConflict?: (message: string) => Promise<void> | void
  onValidationError?: (
    errors: Record<string, string[]> | undefined,
    error: ApiError
  ) => void
  onError?: (error: unknown, attempt: SubmissionAttempt) => void
}

export function useIdempotentSubmit() {
  const attemptRef = useRef<SubmissionAttempt | null>(null)
  const callbacksRef = useRef<SubmitCallbacks<unknown> | null>(null)
  const inFlightRef = useRef(false)
  const mountedRef = useRef(true)
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const transmit = useCallback(
    async <T>(
      attempt: SubmissionAttempt,
      callbacks: SubmitCallbacks<T>
    ): Promise<boolean> => {
      if (inFlightRef.current) return false
      inFlightRef.current = true
      setBusy(true)
      try {
        const result = await apiRequest<T>(attempt.endpoint, {
          method: "POST",
          headers: { "Idempotency-Key": attempt.key },
          body: attempt.body,
        })
        attemptRef.current = null
        callbacksRef.current = null
        if (mountedRef.current) setUncertain(false)
        await callbacks.onSuccess(result, attempt)
        return true
      } catch (caught) {
        const recoveryPath = getAuthRecoveryPath(caught)
        if (recoveryPath) {
          window.location.assign(recoveryPath)
          return false
        }
        const outcomeUncertain =
          !(caught instanceof ApiError) || caught.status >= 500
        if (outcomeUncertain) {
          if (mountedRef.current) setUncertain(true)
          return false
        }
        attemptRef.current = null
        callbacksRef.current = null
        if (mountedRef.current) setUncertain(false)
        if (caught instanceof ApiError && caught.status === 409) {
          await callbacks.onConflict?.(caught.message)
        } else if (
          caught instanceof ApiError &&
          caught.status === 422 &&
          callbacks.onValidationError
        ) {
          callbacks.onValidationError(caught.errors, caught)
        } else {
          callbacks.onError?.(caught, attempt)
        }
        return false
      } finally {
        inFlightRef.current = false
        if (mountedRef.current) setBusy(false)
      }
    },
    []
  )

  const submit = useCallback(
    async <T>(
      endpoint: string,
      body: Record<string, unknown>,
      callbacks: SubmitCallbacks<T>
    ): Promise<boolean> => {
      if (inFlightRef.current || uncertain) return false
      const payload = JSON.stringify(body)
      if (
        attemptRef.current?.endpoint !== endpoint ||
        attemptRef.current?.payload !== payload
      ) {
        attemptRef.current = {
          endpoint,
          payload,
          body,
          key: crypto.randomUUID(),
        }
      }
      callbacksRef.current = callbacks as SubmitCallbacks<unknown>
      return transmit(attemptRef.current, callbacks)
    },
    [transmit, uncertain]
  )

  const retryUncertain = useCallback(async () => {
    if (
      inFlightRef.current ||
      !uncertain ||
      !attemptRef.current ||
      !callbacksRef.current
    ) {
      return false
    }
    return transmit(attemptRef.current, callbacksRef.current)
  }, [transmit, uncertain])

  const clearAttempt = useCallback(() => {
    attemptRef.current = null
    callbacksRef.current = null
    setUncertain(false)
  }, [])

  return {
    busy,
    uncertain,
    submit,
    retryUncertain,
    clearAttempt,
  }
}
