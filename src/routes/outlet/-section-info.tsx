import { useEffect, useState } from "react"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { type SectionSaveError, SettingsSectionCard } from "./-section-shell"
import type { Outlet } from "./-types"

const NAME_MAX = 120
const ADDRESS_MAX = 500

export function SectionInfo({
  businessUnitName,
  editing,
  error,
  onCancel,
  onDirtyChange,
  onEdit,
  onReload,
  onSave,
  outlet,
  pending,
  readOnly,
}: {
  businessUnitName?: string
  editing: boolean
  error: SectionSaveError
  onCancel: () => void
  onDirtyChange: (dirty: boolean) => void
  onEdit: () => void
  onReload: () => void
  onSave: (input: { name: string; address: string }) => void
  outlet: Outlet
  pending: boolean
  readOnly: boolean
}) {
  const [name, setName] = useState(outlet.name)
  const [address, setAddress] = useState(outlet.address)
  const [nameError, setNameError] = useState("")
  const [addressError, setAddressError] = useState("")

  useEffect(() => {
    if (!editing) {
      setName(outlet.name)
      setAddress(outlet.address)
      setNameError("")
      setAddressError("")
    }
  }, [editing, outlet.name, outlet.address])

  const dirty =
    editing &&
    (name.trim() !== outlet.name.trim() ||
      address.trim() !== outlet.address.trim())

  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  function submit() {
    const trimmedName = name.trim()
    const trimmedAddress = address.trim()
    let valid = true

    if (!trimmedName) {
      setNameError("Isi nama outlet.")
      valid = false
    } else if (trimmedName.length > NAME_MAX) {
      setNameError(`Nama outlet maksimal ${NAME_MAX} karakter.`)
      valid = false
    } else {
      setNameError("")
    }

    if (trimmedAddress.length > ADDRESS_MAX) {
      setAddressError(`Alamat maksimal ${ADDRESS_MAX} karakter.`)
      valid = false
    } else {
      setAddressError("")
    }

    if (!valid) return
    if (!dirty) {
      onCancel()
      return
    }
    onSave({ name: trimmedName, address: trimmedAddress })
  }

  const summaryParts = [
    outlet.name,
    outlet.address.trim() || "Alamat belum diisi",
    businessUnitName || null,
  ].filter(Boolean)

  return (
    <SettingsSectionCard
      editing={editing}
      error={error}
      id="info"
      onCancel={onCancel}
      onEdit={onEdit}
      onReload={onReload}
      onSave={submit}
      pending={pending}
      readOnly={readOnly}
      summary={summaryParts.join(" · ")}
      title="Info outlet"
    >
      {editing ? (
        <FieldGroup className="gap-4">
          <Field data-invalid={nameError ? true : undefined}>
            <FieldLabel htmlFor="info-outlet-name">Nama outlet</FieldLabel>
            <Input
              aria-describedby={nameError ? "info-outlet-name-error" : undefined}
              aria-invalid={nameError ? true : undefined}
              disabled={pending}
              id="info-outlet-name"
              maxLength={NAME_MAX}
              onChange={(event) => {
                setName(event.target.value)
                if (nameError) setNameError("")
              }}
              value={name}
            />
            {nameError && (
              <FieldError id="info-outlet-name-error">{nameError}</FieldError>
            )}
          </Field>

          <Field data-invalid={addressError ? true : undefined}>
            <FieldLabel htmlFor="info-outlet-address">
              Alamat (opsional)
            </FieldLabel>
            <Textarea
              aria-describedby={
                addressError
                  ? "info-outlet-address-error"
                  : "info-outlet-address-hint"
              }
              aria-invalid={addressError ? true : undefined}
              disabled={pending}
              id="info-outlet-address"
              maxLength={ADDRESS_MAX}
              onChange={(event) => {
                setAddress(event.target.value)
                if (addressError) setAddressError("")
              }}
              rows={3}
              value={address}
            />
            <FieldDescription id="info-outlet-address-hint">
              {address.length}/{ADDRESS_MAX} karakter
            </FieldDescription>
            {addressError && (
              <FieldError id="info-outlet-address-error">
                {addressError}
              </FieldError>
            )}
          </Field>

          {businessUnitName && (
            <div className="flex flex-col gap-1">
              <span className="text-label text-muted-foreground">
                Unit bisnis
              </span>
              <span className="text-body text-foreground">
                {businessUnitName}
              </span>
            </div>
          )}
        </FieldGroup>
      ) : null}
    </SettingsSectionCard>
  )
}
