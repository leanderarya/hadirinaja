import { type RefObject, useState } from "react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Switch } from "@/components/ui/switch"
import { DIALOG_MOTION } from "./-access-dialogs"
import { EMAIL_PATTERN } from "./-fixture"
import type { KaryawanOutlet } from "./-types"

export type NewEmployeeInput = {
  name: string
  phone: string
  email: string
  outletId: string
  effectiveFrom: string
  role: "employee" | "supervisor"
  scopeOutletIds: string[]
  sendInvite: boolean
}

type Errors = Partial<
  Record<
    "name" | "contact" | "email" | "outletId" | "effectiveFrom" | "scope",
    string
  >
>

export function validateProfile(
  input: NewEmployeeInput,
  options: { phone: boolean }
): Errors {
  const errors: Errors = {}
  if (!input.name.trim()) errors.name = "Isi nama karyawan."
  const hasContact = options.phone
    ? input.phone.trim() || input.email.trim()
    : input.email.trim()
  if (!hasContact)
    errors.contact = options.phone
      ? "Isi telepon atau email."
      : "Isi alamat email untuk tautan undangan."
  if (input.email.trim() && !EMAIL_PATTERN.test(input.email.trim()))
    errors.email = "Format email belum benar."
  if (!input.outletId) errors.outletId = "Pilih Outlet utama."
  if (!input.effectiveFrom) errors.effectiveFrom = "Isi tanggal berlaku mulai."
  return errors
}

export function AddEmployeeDialog({
  open,
  onOpenChange,
  onSubmit,
  outlets,
  showPhone,
  today,
  returnFocus,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (input: NewEmployeeInput) => void
  outlets: readonly KaryawanOutlet[]
  showPhone: boolean
  today: string
  /** The button that opened the dialog; focus returns there on close. */
  returnFocus?: RefObject<HTMLElement | null>
}) {
  const empty: NewEmployeeInput = {
    name: "",
    phone: "",
    email: "",
    outletId: "",
    effectiveFrom: today,
    role: "employee",
    scopeOutletIds: [],
    sendInvite: true,
  }
  const [step, setStep] = useState<1 | 2>(1)
  const [input, setInput] = useState<NewEmployeeInput>(empty)
  const [errors, setErrors] = useState<Errors>({})
  // After the first failed "Lanjut", errors re-validate on every change.
  const [attempted, setAttempted] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const dirty = JSON.stringify(input) !== JSON.stringify(empty)
  const hasEmail = input.email.trim().length > 0

  function update(next: Partial<NewEmployeeInput>) {
    const merged = { ...input, ...next }
    setInput(merged)
    if (step === 1 && attempted)
      setErrors(validateProfile(merged, { phone: showPhone }))
    if (step === 2 && errors.scope && merged.scopeOutletIds.length > 0)
      setErrors({})
  }

  function reset() {
    setStep(1)
    setInput(empty)
    setErrors({})
    setAttempted(false)
  }

  function requestClose() {
    if (dirty) setConfirmDiscard(true)
    else {
      reset()
      onOpenChange(false)
    }
  }

  function next() {
    const found = validateProfile(input, { phone: showPhone })
    setErrors(found)
    setAttempted(true)
    if (Object.keys(found).length) {
      const first = Object.keys(found)[0]
      document
        .getElementById(
          first === "contact"
            ? showPhone
              ? "new-phone"
              : "new-email"
            : `new-${first}`
        )
        ?.focus()
      return
    }
    setStep(2)
  }

  function submit() {
    if (input.role === "supervisor" && input.scopeOutletIds.length === 0) {
      setErrors({ scope: "Pilih setidaknya satu Outlet untuk Supervisor." })
      return
    }
    onSubmit({ ...input, sendInvite: hasEmail && input.sendInvite })
    reset()
  }

  return (
    <>
      <Dialog
        onOpenChange={(nextOpen) => {
          if (nextOpen) onOpenChange(true)
          else requestClose()
        }}
        open={open}
      >
        <DialogContent
          className={`flex max-h-[min(760px,calc(100dvh-40px))] max-w-[560px] flex-col gap-0 overflow-hidden p-0 sm:max-w-[560px] nexus:gap-0 nexus:p-0 ${DIALOG_MOTION}`}
          data-backoffice-motion=""
          finalFocus={returnFocus}
        >
          <DialogHeader className="shrink-0 border-b border-border p-5">
            <DialogTitle className="text-subtitle">Tambah karyawan</DialogTitle>
            <DialogDescription className="text-caption">
              Profil kerja dulu, lalu akses aplikasi.
            </DialogDescription>
            <ol aria-label="Langkah" className="mt-3 flex items-center gap-2">
              {[
                { id: 1, label: "Profil" },
                { id: 2, label: "Akses" },
              ].map(({ id, label }) => (
                <li
                  aria-current={step === id ? "step" : undefined}
                  className="flex items-center gap-2"
                  key={id}
                >
                  {id === 2 && (
                    <span aria-hidden="true" className="h-px w-6 bg-border" />
                  )}
                  <span
                    className={`grid size-5 place-items-center rounded-full text-[11px] font-semibold tabular-nums ${step >= id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
                  >
                    {id}
                  </span>
                  <span
                    className={`text-[12px] font-medium ${step === id ? "text-foreground" : "text-muted-foreground"}`}
                  >
                    {label}
                  </span>
                </li>
              ))}
            </ol>
          </DialogHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 overscroll-contain">
            {step === 1 ? (
              <>
                <Field error={errors.name} id="new-name" label="Nama">
                  <Input
                    aria-invalid={Boolean(errors.name)}
                    id="new-name"
                    onChange={(event) => update({ name: event.target.value })}
                    value={input.name}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  {showPhone && (
                    <Field
                      error={errors.contact}
                      id="new-phone"
                      label="Telepon"
                    >
                      <Input
                        aria-invalid={Boolean(errors.contact)}
                        id="new-phone"
                        inputMode="tel"
                        onChange={(event) =>
                          update({ phone: event.target.value })
                        }
                        value={input.phone}
                      />
                    </Field>
                  )}
                  <Field error={errors.email} id="new-email" label="Email">
                    <Input
                      aria-invalid={Boolean(errors.email || errors.contact)}
                      id="new-email"
                      onChange={(event) =>
                        update({ email: event.target.value })
                      }
                      type="email"
                      value={input.email}
                    />
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field
                    error={errors.outletId}
                    id="new-outletId"
                    label="Outlet utama"
                  >
                    <NativeSelect
                      aria-invalid={Boolean(errors.outletId)}
                      className="w-full"
                      id="new-outletId"
                      onChange={(event) =>
                        update({ outletId: event.target.value })
                      }
                      value={input.outletId}
                    >
                      <NativeSelectOption value="">
                        Pilih Outlet
                      </NativeSelectOption>
                      {outlets.map((outlet) => (
                        <NativeSelectOption key={outlet.id} value={outlet.id}>
                          {outlet.name}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </Field>
                  <Field
                    error={errors.effectiveFrom}
                    id="new-effectiveFrom"
                    label="Berlaku mulai"
                  >
                    <Input
                      aria-invalid={Boolean(errors.effectiveFrom)}
                      id="new-effectiveFrom"
                      onChange={(event) =>
                        update({ effectiveFrom: event.target.value })
                      }
                      type="date"
                      value={input.effectiveFrom}
                    />
                  </Field>
                </div>
              </>
            ) : (
              <>
                <Field id="new-role" label="Peran">
                  <NativeSelect
                    className="w-full"
                    id="new-role"
                    onChange={(event) =>
                      update({
                        role: event.target.value as NewEmployeeInput["role"],
                      })
                    }
                    value={input.role}
                  >
                    <NativeSelectOption value="employee">
                      Karyawan
                    </NativeSelectOption>
                    <NativeSelectOption value="supervisor">
                      Supervisor
                    </NativeSelectOption>
                  </NativeSelect>
                </Field>
                {input.role === "supervisor" && (
                  <fieldset className="flex flex-col gap-1.5">
                    <legend className="mb-1.5 text-label">
                      Outlet yang dapat diakses Supervisor
                    </legend>
                    {outlets.map((outlet) => (
                      <label
                        className="inline-flex min-h-7 items-center gap-2 text-[13px]"
                        key={outlet.id}
                      >
                        <Checkbox
                          checked={input.scopeOutletIds.includes(outlet.id)}
                          onCheckedChange={(checked) =>
                            update({
                              scopeOutletIds: checked
                                ? [...input.scopeOutletIds, outlet.id]
                                : input.scopeOutletIds.filter(
                                    (id) => id !== outlet.id
                                  ),
                            })
                          }
                        />
                        {outlet.name}
                      </label>
                    ))}
                    {errors.scope && (
                      <p
                        className="text-caption text-danger-strong"
                        role="alert"
                      >
                        {errors.scope}
                      </p>
                    )}
                  </fieldset>
                )}
                <div className="flex items-start justify-between gap-4 rounded-[8px] border border-border p-3">
                  <label
                    className="flex flex-col gap-0.5"
                    htmlFor="new-send-invite"
                  >
                    <span className="text-label">Buat tautan undangan</span>
                    <span className="text-caption">
                      {hasEmail
                        ? `Tautan undangan dibuat untuk ${input.email.trim()} agar bisa disalin dan dibagikan.`
                        : "Tambahkan email di langkah Profil untuk membuat tautan undangan."}
                    </span>
                  </label>
                  <Switch
                    checked={hasEmail && input.sendInvite}
                    disabled={!hasEmail}
                    id="new-send-invite"
                    onCheckedChange={(checked) =>
                      update({ sendInvite: checked })
                    }
                  />
                </div>
              </>
            )}
          </div>

          <DialogFooter className="shrink-0 flex-row justify-end gap-2 border-t border-border p-5 nexus:m-0 nexus:p-5">
            {step === 1 ? (
              <>
                <Button onClick={requestClose} type="button" variant="outline">
                  Batal
                </Button>
                <Button onClick={next} type="button">
                  Lanjut
                </Button>
              </>
            ) : (
              <>
                <Button
                  onClick={() => setStep(1)}
                  type="button"
                  variant="outline"
                >
                  Kembali
                </Button>
                <Button onClick={submit} type="button">
                  Tambah karyawan
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog onOpenChange={setConfirmDiscard} open={confirmDiscard}>
        <AlertDialogContent data-backoffice-motion="">
          <AlertDialogHeader>
            <AlertDialogTitle>Buang data karyawan baru?</AlertDialogTitle>
            <AlertDialogDescription>
              Data yang sudah diisi belum disimpan dan akan hilang.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Lanjut mengisi</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmDiscard(false)
                reset()
                onOpenChange(false)
              }}
              variant="destructive"
            >
              Buang data
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function Field({
  children,
  error,
  id,
  label,
}: {
  children: React.ReactNode
  error?: string
  id: string
  label: string
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label className="text-label" htmlFor={id}>
        {label}
      </label>
      {children}
      {error && (
        <p className="text-caption text-danger-strong" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  )
}
