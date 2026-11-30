import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { ApiError } from "@/lib/api"

export function RenameOrganizationDialog({
  open,
  name,
  onOpenChange,
  onSave,
}: {
  open: boolean
  name: string
  onOpenChange: (open: boolean) => void
  onSave: (name: string) => Promise<void>
}) {
  const [value, setValue] = useState(name)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (open) {
      setValue(name)
      setError("")
    }
  }, [name, open])

  const normalized = value.trim()
  const unchanged = normalized === name.trim()

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !normalized || unchanged) return
    setPending(true)
    setError("")
    try {
      await onSave(normalized)
      onOpenChange(false)
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 422) {
        setError(caught.errors?.name?.[0] ?? "Nama organisasi tidak valid.")
      } else if (caught instanceof ApiError && caught.status === 403) {
        setError("Hanya Owner yang dapat mengubah nama organisasi.")
      } else if (
        caught instanceof ApiError &&
        [401, 419].includes(caught.status)
      ) {
        window.location.assign("/login?expired=1")
      } else {
        setError(
          caught instanceof Error
            ? caught.message
            : "Nama organisasi belum dapat diperbarui."
        )
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      onOpenChange={(nextOpen) => {
        if (!pending) onOpenChange(nextOpen)
      }}
      open={open}
    >
      <DialogContent
        className="w-[calc(100%-2rem)] sm:max-w-md"
        showCloseButton={!pending}
      >
        <DialogHeader>
          <DialogTitle>Ubah nama organisasi</DialogTitle>
          <DialogDescription>
            Nama ini tampil di seluruh aplikasi.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-5"
          onSubmit={(event) => void submit(event)}
        >
          <FieldGroup className="gap-2">
            <Field data-invalid={Boolean(error)}>
              <FieldLabel htmlFor="organization-name">
                Nama organisasi
              </FieldLabel>
              <Input
                aria-invalid={Boolean(error)}
                autoFocus
                disabled={pending}
                id="organization-name"
                maxLength={255}
                onChange={(event) => {
                  setValue(event.target.value)
                  setError("")
                }}
                value={value}
              />
              {error ? <FieldError>{error}</FieldError> : null}
            </Field>
          </FieldGroup>
          <DialogFooter className="flex-col-reverse *:min-h-11 *:w-full sm:flex-row sm:*:min-h-0 sm:*:w-auto">
            <Button
              disabled={pending}
              onClick={() => onOpenChange(false)}
              type="button"
              variant="outline"
            >
              Batal
            </Button>
            <Button
              disabled={pending || !normalized || unchanged}
              type="submit"
            >
              {pending ? "Menyimpan…" : "Simpan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
