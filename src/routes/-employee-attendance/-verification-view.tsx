import { Camera01Icon, Location01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { type RefObject, Suspense } from "react"
import { EmployeeAttendanceVerificationHeader } from "@/components/employee-attendance-verification-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  CROSS_OUTLET_REASON_OPTIONS,
  type CrossOutletReason,
  formatWorkDate,
} from "@/lib/attendance-presentation"
import { OutletGeofenceMap, OutletGeofenceMapFallback } from "./-home-view"
import type {
  AttendanceDraft,
  AttendanceOperationState,
  AttendanceReady,
  AttendanceVerificationStage,
  CheckoutDestination,
  LocationEvidence,
  PendingOperation,
  PersonalLocationPolicy,
  ReviewableSession,
} from "./-types"

export type AttendanceStatusBadge = {
  label: string
  variant: "destructive" | "success" | "neutral" | "warning"
}

export type AttendanceVerificationViewProps = {
  verificationActionLabel: string
  verificationHeadingRef: RefObject<HTMLHeadingElement | null>
  operationState: AttendanceOperationState
  onCloseCamera: () => void
  draft: AttendanceDraft | null
  today: string | null
  busy: boolean
  pending: PendingOperation | null
  openSession: ReviewableSession | null
  selectedOutletId: string
  checkoutDestinations: CheckoutDestination[]
  onChangeCheckoutDestination: (value: string) => void
  error: string
  verificationStage: AttendanceVerificationStage
  crossOutletOriginName: string | null
  selectedCrossOutletId: string
  crossOutletTargets: NonNullable<AttendanceReady["cross_outlet_targets"]>
  onChangeCrossOutletDestination: (value: string) => void
  crossOutletReason: CrossOutletReason | null
  onChangeCrossOutletReason: (reason: CrossOutletReason) => void
  crossOutletNoteMissing: boolean
  crossOutletNoteTooLong: boolean
  crossOutletNote: string
  trimmedCrossOutletNote: string
  onChangeCrossOutletNote: (note: string) => void
  photoStatusBadge: AttendanceStatusBadge
  cameraError: string
  cameraMode: "capture" | "preview"
  photoUrl: string
  cameraReady: boolean
  onUpdateCameraReadiness: () => void
  videoRef: RefObject<HTMLVideoElement | null>
  locationStatusBadge: AttendanceStatusBadge
  locating: boolean
  verificationAccuracyMeters: number | null
  locationState:
    | "denied"
    | "verified_low_accuracy"
    | "weak"
    | "outside"
    | "inside"
    | "unavailable"
  verificationDistanceMeters: number | null
  locationPolicy: PersonalLocationPolicy | null | undefined
  locationError: string
  verificationOutletName: string | null
  verificationLocation: LocationEvidence | null
  showRetakeAction: boolean
  onRetakePhoto: () => void
  verificationPrimaryActionDisabled: boolean
  onPrimaryAction: () => void
  verificationSubmitLabel: string
  canSkipOptionalPhoto: boolean
  onSubmitVerifiedAttendance: () => void
}

export function AttendanceVerificationView({
  verificationActionLabel,
  verificationHeadingRef,
  operationState,
  onCloseCamera,
  draft,
  today,
  busy,
  pending,
  openSession,
  selectedOutletId,
  checkoutDestinations,
  onChangeCheckoutDestination,
  error,
  verificationStage,
  crossOutletOriginName,
  selectedCrossOutletId,
  crossOutletTargets,
  onChangeCrossOutletDestination,
  crossOutletReason,
  onChangeCrossOutletReason,
  crossOutletNoteMissing,
  crossOutletNoteTooLong,
  crossOutletNote,
  trimmedCrossOutletNote,
  onChangeCrossOutletNote,
  photoStatusBadge,
  cameraError,
  cameraMode,
  photoUrl,
  cameraReady,
  onUpdateCameraReadiness,
  videoRef,
  locationStatusBadge,
  locating,
  verificationAccuracyMeters,
  locationState,
  verificationDistanceMeters,
  locationPolicy,
  locationError,
  verificationOutletName,
  verificationLocation,
  showRetakeAction,
  onRetakePhoto,
  verificationPrimaryActionDisabled,
  onPrimaryAction,
  verificationSubmitLabel,
  canSkipOptionalPhoto,
  onSubmitVerifiedAttendance,
}: AttendanceVerificationViewProps) {
  return (
    <div
      className="attendance-focus-view fixed inset-0 z-50 grid h-[100dvh] min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden bg-canvas text-foreground [&_[data-slot=alert-title]]:text-label [&_[data-slot=alert-title]]:font-semibold [&_[data-slot=alert-description]]:text-body [&_button]:font-semibold"
      data-verification-mode="focus"
    >
      <EmployeeAttendanceVerificationHeader
        title={verificationActionLabel}
        headingRef={verificationHeadingRef}
        disabled={operationState === "sending"}
        onBack={onCloseCamera}
      >
        {draft?.operation === "check_in" && today ? (
          <p className="pb-2 text-center text-caption text-muted-foreground">
            Tanggal kerja ·{" "}
            <time dateTime={today}>{formatWorkDate(today)}</time>
          </p>
        ) : null}
        <p className="sr-only">
          Periksa Outlet, lokasi, dan foto sebelum mengirim absen.
        </p>
      </EmployeeAttendanceVerificationHeader>

      <main className="min-h-0 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 px-4 pt-3 pb-5 sm:px-5">
          {draft?.operation === "check_out" ? (
            <section
              aria-labelledby="verification-outlet-title"
              className="flex flex-col gap-2 py-2"
            >
              <FieldGroup className="gap-2">
                <Field data-disabled={busy || pending ? true : undefined}>
                  <FieldLabel
                    className="text-label"
                    htmlFor="checkout-destination"
                    id="verification-outlet-title"
                  >
                    Outlet tujuan keluar
                  </FieldLabel>
                  {openSession ? (
                    <section
                      aria-label="Sesi asal keluar"
                      className="flex flex-wrap gap-x-1.5 text-caption text-muted-foreground"
                    >
                      <span>
                        Tanggal kerja asal{" "}
                        <time dateTime={openSession.work_date}>
                          {formatWorkDate(openSession.work_date)}
                        </time>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Outlet asal{" "}
                        <span>
                          {openSession.outlet.name ??
                            "Outlet asal belum tersedia"}
                        </span>
                      </span>
                    </section>
                  ) : null}
                  <NativeSelect
                    disabled={Boolean(pending) || busy}
                    id="checkout-destination"
                    onChange={(event) =>
                      onChangeCheckoutDestination(event.target.value)
                    }
                    value={selectedOutletId}
                  >
                    <NativeSelectOption value="" disabled>
                      Pilih Outlet tujuan keluar
                    </NativeSelectOption>
                    {checkoutDestinations.map((destination) => (
                      <NativeSelectOption
                        key={destination.id}
                        value={String(destination.id)}
                      >
                        {destination.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
                {error && verificationStage === "destination" && (
                  <p className="text-body text-destructive" role="alert">
                    {error}
                  </p>
                )}
              </FieldGroup>
            </section>
          ) : draft?.crossOutlet ? (
            <section
              aria-labelledby="verification-cross-outlet-title"
              className="flex flex-col gap-2 py-2"
            >
              <FieldGroup className="gap-4">
                <Field data-disabled={busy || pending ? true : undefined}>
                  <FieldLabel
                    className="text-label"
                    htmlFor="cross-outlet-destination"
                    id="verification-cross-outlet-title"
                  >
                    Outlet tujuan
                  </FieldLabel>
                  {crossOutletOriginName ? (
                    <section
                      aria-label="Outlet asal"
                      className="flex flex-wrap gap-x-1 text-caption text-muted-foreground"
                    >
                      <span>Outlet asal ·</span>
                      <span>{crossOutletOriginName}</span>
                    </section>
                  ) : null}
                  <NativeSelect
                    disabled={Boolean(pending) || busy}
                    id="cross-outlet-destination"
                    onChange={(event) =>
                      onChangeCrossOutletDestination(event.target.value)
                    }
                    value={selectedCrossOutletId}
                  >
                    <NativeSelectOption value="" disabled>
                      Pilih Outlet tujuan
                    </NativeSelectOption>
                    {crossOutletTargets.map((target) => (
                      <NativeSelectOption
                        key={target.id}
                        value={String(target.id)}
                      >
                        {target.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>

                <Field data-disabled={busy || pending ? true : undefined}>
                  <FieldLabel id="cross-outlet-reason-label">
                    Alasan masuk di outlet lain
                  </FieldLabel>
                  <ToggleGroup
                    aria-labelledby="cross-outlet-reason-label"
                    className="w-full flex-wrap"
                    disabled={Boolean(pending) || busy}
                    onValueChange={(values) => {
                      const next = values[0] as CrossOutletReason | undefined
                      if (next) onChangeCrossOutletReason(next)
                    }}
                    value={crossOutletReason ? [crossOutletReason] : []}
                  >
                    {CROSS_OUTLET_REASON_OPTIONS.map((option) => (
                      <ToggleGroupItem
                        className="min-h-11 rounded-md aria-pressed:border-primary aria-pressed:bg-secondary aria-pressed:text-secondary-foreground"
                        key={option.value}
                        value={option.value}
                        variant="outline"
                      >
                        {option.label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </Field>

                {crossOutletReason === "lainnya" && (
                  <Field
                    data-disabled={busy || pending ? true : undefined}
                    data-invalid={
                      crossOutletNoteMissing || crossOutletNoteTooLong
                        ? true
                        : undefined
                    }
                  >
                    <FieldLabel htmlFor="cross-outlet-note">
                      Catatan alasan
                    </FieldLabel>
                    <Textarea
                      aria-invalid={
                        crossOutletNoteMissing || crossOutletNoteTooLong
                          ? true
                          : undefined
                      }
                      disabled={Boolean(pending) || busy}
                      id="cross-outlet-note"
                      maxLength={200}
                      onChange={(event) =>
                        onChangeCrossOutletNote(event.target.value)
                      }
                      placeholder="Contoh: Menggantikan shift rekan yang sakit"
                      value={crossOutletNote}
                    />
                    <FieldDescription>
                      {crossOutletNoteMissing
                        ? "Wajib diisi jika memilih alasan Lainnya."
                        : crossOutletNoteTooLong
                          ? `Maksimal 200 karakter (${trimmedCrossOutletNote.length}/200).`
                          : `${trimmedCrossOutletNote.length}/200 karakter`}
                    </FieldDescription>
                  </Field>
                )}

                {error && verificationStage === "destination" && (
                  <p className="text-body text-destructive" role="alert">
                    {error}
                  </p>
                )}
              </FieldGroup>
            </section>
          ) : null}

          <Card
            aria-labelledby="verification-photo-title"
            className="border-border/70"
            role="region"
            size="sm"
          >
            <CardHeader>
              <CardTitle
                className="flex items-center gap-2"
                id="verification-photo-title"
              >
                <HugeiconsIcon aria-hidden="true" icon={Camera01Icon} />
                Foto
              </CardTitle>
              <CardAction>
                <Badge variant={photoStatusBadge.variant}>
                  {photoStatusBadge.label}
                </Badge>
              </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-3 text-center">
              {cameraError ? (
                <Alert
                  className="w-full rounded-none border-0 border-l-2 bg-transparent p-0 pl-3 text-left shadow-none"
                  variant="destructive"
                >
                  <AlertTitle>Kamera belum siap</AlertTitle>
                  <AlertDescription>{cameraError}</AlertDescription>
                </Alert>
              ) : null}

              {verificationStage === "destination" ? (
                <p className="text-body" role="status">
                  {draft?.crossOutlet
                    ? "Pilih Outlet tujuan untuk melanjutkan."
                    : "Pilih Outlet tujuan checkout untuk melanjutkan."}
                </p>
              ) : verificationStage === "location" ? (
                <p className="text-body" role="status">
                  Kamera dibuka setelah lokasi lolos pemeriksaan.
                </p>
              ) : cameraMode === "preview" && photoUrl ? (
                <img
                  alt="Pratinjau foto bukti absen"
                  className="mx-auto aspect-[3/4] max-h-[45dvh] w-full max-w-md rounded-md bg-black object-contain"
                  src={photoUrl}
                />
              ) : cameraMode === "capture" && !cameraError ? (
                <div className="relative w-full max-w-md">
                  <video
                    aria-label="Pratinjau kamera karyawan"
                    aria-busy={!cameraReady && !cameraError}
                    autoPlay
                    className="mx-auto aspect-[3/4] max-h-[45dvh] w-full rounded-md bg-black object-cover"
                    muted
                    onCanPlay={onUpdateCameraReadiness}
                    onLoadedData={onUpdateCameraReadiness}
                    onPlaying={onUpdateCameraReadiness}
                    playsInline
                    ref={videoRef}
                  />
                  {!cameraReady && !cameraError ? (
                    <div
                      className="absolute inset-0 grid place-items-center rounded-md bg-black/60 text-center text-white"
                      role="status"
                    >
                      Menyiapkan kamera…
                    </div>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card
            aria-labelledby="verification-location-title"
            className="border-border/70"
            role="region"
            size="sm"
          >
            <CardHeader>
              <CardTitle
                className="flex items-center gap-2"
                id="verification-location-title"
              >
                <HugeiconsIcon aria-hidden="true" icon={Location01Icon} />
                Lokasi
              </CardTitle>
              <CardAction>
                <Badge
                  className="max-w-full whitespace-normal text-center"
                  variant={locationStatusBadge.variant}
                >
                  {locationStatusBadge.label}
                </Badge>
              </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="text-body" role="status">
                {locating
                  ? verificationAccuracyMeters !== null
                    ? `Mencari lokasi terbaik… ±${verificationAccuracyMeters} m`
                    : "Mencari lokasi terbaik…"
                  : locationState === "inside"
                    ? `Lokasi berada di area absen (${verificationDistanceMeters} m; akurasi ±${verificationAccuracyMeters} m).`
                    : locationState === "verified_low_accuracy"
                      ? `Sinyal lokasi lemah (akurasi ±${verificationAccuracyMeters} m, jarak ${verificationDistanceMeters} m). Foto wajib diambil dan catatan akan ditinjau.`
                      : locationState === "outside"
                        ? draft?.crossOutlet
                          ? `Lokasi Anda belum berada di radius Outlet tujuan (${verificationDistanceMeters} m). Datang ke Outlet tujuan, lalu ulangi absen.`
                          : `Lokasi di luar area absen (${verificationDistanceMeters} m). Datang ke Outlet, lalu kembali dan ulangi absen.`
                        : locationState === "weak"
                          ? `Sinyal lokasi terlalu lemah (akurasi ±${verificationAccuracyMeters} m). Pindah dekat pintu atau jendela, lalu ulangi absen.`
                          : locationState === "denied"
                            ? "Izin lokasi ditolak. Izinkan di setelan perangkat, lalu kembali dan ulangi absen."
                            : verificationStage === "destination"
                              ? draft?.crossOutlet
                                ? "Pilih Outlet tujuan."
                                : "Pilih Outlet tujuan keluar."
                              : locationPolicy
                                ? locationError ||
                                  "Lokasi belum tersedia. Aktifkan izin lokasi, lalu kembali dan ulangi absen."
                                : "Outlet tujuan belum dapat diperiksa."}
              </p>
              <div className="grid grid-cols-2 gap-3 text-body">
                <p>
                  <span className="block text-caption">Jarak ke Outlet</span>
                  {verificationDistanceMeters == null
                    ? "Belum tersedia"
                    : `${verificationDistanceMeters} m`}
                </p>
                <p>
                  <span className="block text-caption">Akurasi</span>
                  {verificationAccuracyMeters == null
                    ? "Belum tersedia"
                    : `±${verificationAccuracyMeters} m`}
                </p>
              </div>
              <Suspense fallback={<OutletGeofenceMapFallback />}>
                <OutletGeofenceMap
                  outletName={verificationOutletName ?? "Outlet"}
                  latitude={locationPolicy?.latitude ?? null}
                  longitude={locationPolicy?.longitude ?? null}
                  radiusMeters={locationPolicy?.radius_meters ?? null}
                  description="Lingkaran ungu: area absen · titik biru: lokasi Anda."
                  compact
                  position={
                    verificationLocation?.status === "provided" &&
                    verificationLocation.latitude != null &&
                    verificationLocation.longitude != null &&
                    verificationLocation.accuracy_meters != null
                      ? {
                          latitude: verificationLocation.latitude,
                          longitude: verificationLocation.longitude,
                          accuracy_meters: verificationLocation.accuracy_meters,
                        }
                      : null
                  }
                  locating={locating || busy || Boolean(pending)}
                />
              </Suspense>
            </CardContent>
          </Card>
        </div>
      </main>

      <footer
        aria-busy={busy}
        className="shrink-0 border-t border-border bg-surface px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-5"
      >
        <div className="mx-auto w-full max-w-2xl">
          {showRetakeAction ? (
            <div className="flex w-full items-center gap-2">
              <Button
                className="min-h-12 shrink-0 px-5"
                disabled={busy}
                onClick={onRetakePhoto}
                variant="outline"
              >
                Ulangi
              </Button>
              <Button
                className="min-h-12 w-full flex-1 whitespace-normal"
                disabled={verificationPrimaryActionDisabled}
                onClick={onPrimaryAction}
              >
                {verificationSubmitLabel}
              </Button>
            </div>
          ) : (
            <Button
              className="min-h-12 w-full whitespace-normal"
              disabled={verificationPrimaryActionDisabled}
              onClick={onPrimaryAction}
            >
              {verificationSubmitLabel}
            </Button>
          )}
          {canSkipOptionalPhoto && !cameraError ? (
            <Button
              className="mt-1 w-full"
              onClick={onSubmitVerifiedAttendance}
              variant="link"
            >
              Lewati foto
            </Button>
          ) : null}
        </div>
      </footer>
    </div>
  )
}
