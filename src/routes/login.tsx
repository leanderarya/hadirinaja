import { createFileRoute } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"

import { BrandLockup } from "@/components/logo"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { type AuthSession, apiRequest } from "@/lib/api"
import { getAuthenticatedEntryPath } from "@/lib/auth-navigation"

export const Route = createFileRoute("/login")({ component: LoginPage })

type FieldErrors = { identifier?: string; password?: string }

function LoginPage() {
  const [identifier, setIdentifier] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [checkingSession, setCheckingSession] = useState(true)
  const [error, setError] = useState("")
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [expired, setExpired] = useState(false)
  const identifierRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    setExpired(new URLSearchParams(window.location.search).has("expired"))

    apiRequest<AuthSession>("/auth/me")
      .then((session) => {
        if (active) {
          window.location.assign(
            getAuthenticatedEntryPath(session.active_membership)
          )
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setCheckingSession(false)
      })

    return () => {
      active = false
    }
  }, [])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError("")

    const missing: FieldErrors = {}
    if (!identifier.trim()) missing.identifier = "Email atau nomor wajib diisi."
    if (!password) missing.password = "Kata sandi wajib diisi."
    if (missing.identifier || missing.password) {
      setFieldErrors(missing)
      ;(missing.identifier ? identifierRef : passwordRef).current?.focus()
      return
    }

    setFieldErrors({})
    setLoading(true)

    try {
      const session = await apiRequest<AuthSession>("/auth/login", {
        method: "POST",
        body: { identifier, password },
      })
      window.location.assign(
        getAuthenticatedEntryPath(session.active_membership)
      )
    } catch {
      setError("Email/nomor telepon atau kata sandi tidak valid. Coba lagi.")
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/20 px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <BrandLockup />
          <CardTitle className="text-title">Masuk ke akun</CardTitle>
          <CardDescription>
            Gunakan email atau nomor telepon yang terdaftar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {expired && (
            <p
              className="mb-5 rounded-2xl border border-border bg-muted/40 px-4 py-3 text-body"
              role="status"
            >
              Sesi Anda berakhir. Silakan masuk kembali.
            </p>
          )}
          <form className="space-y-6" noValidate onSubmit={submit}>
            <FieldGroup className="gap-4">
              <Field data-invalid={Boolean(fieldErrors.identifier)}>
                <FieldLabel htmlFor="identifier">
                  Email atau nomor telepon
                </FieldLabel>
                <Input
                  aria-describedby={
                    fieldErrors.identifier ? "identifier-error" : undefined
                  }
                  aria-invalid={Boolean(fieldErrors.identifier)}
                  autoComplete="username"
                  autoFocus
                  id="identifier"
                  name="identifier"
                  onChange={(event) => {
                    setIdentifier(event.target.value)
                    if (fieldErrors.identifier)
                      setFieldErrors((current) => ({
                        ...current,
                        identifier: undefined,
                      }))
                  }}
                  ref={identifierRef}
                  value={identifier}
                />
                {fieldErrors.identifier ? (
                  <FieldError id="identifier-error">
                    {fieldErrors.identifier}
                  </FieldError>
                ) : null}
              </Field>
              <Field data-invalid={Boolean(fieldErrors.password)}>
                <FieldLabel htmlFor="password">Kata sandi</FieldLabel>
                <Input
                  aria-describedby={
                    fieldErrors.password ? "password-error" : undefined
                  }
                  aria-invalid={Boolean(fieldErrors.password)}
                  autoComplete="current-password"
                  id="password"
                  name="password"
                  onChange={(event) => {
                    setPassword(event.target.value)
                    if (fieldErrors.password)
                      setFieldErrors((current) => ({
                        ...current,
                        password: undefined,
                      }))
                  }}
                  ref={passwordRef}
                  type="password"
                  value={password}
                />
                {fieldErrors.password ? (
                  <FieldError id="password-error">
                    {fieldErrors.password}
                  </FieldError>
                ) : null}
              </Field>
            </FieldGroup>
            {error && (
              <p className="text-body text-destructive" role="alert">
                {error}
              </p>
            )}
            <Button
              className="w-full"
              disabled={loading || checkingSession}
              isLoading={loading}
              type="submit"
            >
              {loading ? "Memeriksa akun…" : "Masuk"}
            </Button>
            <p
              aria-live="polite"
              className="text-caption text-muted-foreground"
            >
              {checkingSession
                ? "Memeriksa sesi…"
                : "Sesi dilindungi dan dikelola oleh server."}
            </p>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
