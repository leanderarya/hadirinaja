import { lazy, Suspense } from "react"
import { EmployeeChromePublisher } from "@/components/employee/employee-shell-bridge"
import { EmployeeAttendanceHistory } from "@/components/employee-attendance-history"
import { EmployeeAttendanceHomeCard } from "@/components/employee-attendance-home-card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { correctionHref } from "@/lib/attendance-correction-navigation"
import {
  attendanceGreeting,
  type EffectiveAttendanceDay,
  formatAttendanceHeaderTime,
  formatWorkDate,
  type weeklyAttendanceSummary,
} from "@/lib/attendance-presentation"
import type { attendanceEligibilityCopy } from "@/lib/personal-eligibility"
import { PENDING_NOT_FOUND_COPY, PENDING_RESEND_COPY } from "./-home-data"
import { personalLocationAssessment } from "./-location"
import type {
  AttendanceOperation,
  AttendanceOperationState,
  AttendanceReady,
  AttendanceReceipt,
  AttendanceRequestSummary,
  AttendanceState,
  CheckoutDestination,
  LocationEvidence,
  PendingOperation,
  PersonalLocationPolicy,
  ReviewableSession,
} from "./-types"

export const OutletGeofenceMap = lazy(() =>
  import("@/components/outlet-geofence-map").then((module) => ({
    default: module.OutletGeofenceMap,
  }))
)

/** Map placeholder with the same box as `.outlet-geofence-map`. */
export function OutletGeofenceMapFallback() {
  return <div aria-hidden="true" className="outlet-geofence-map" />
}

export type AttendanceHomeViewProps = {
  attendanceOutletContext: {
    outlets: Array<{ id: number; name: string }>
    selectedOutletId: number | null
    selectedOutletName: string
  }
  today: string | null
  presentationNow: Date
  clockTimeZone: string
  businessTimeZone: string
  readyAttendance: AttendanceReady | null
  pending: PendingOperation | null
  preparationFailure: string | null
  operationState: AttendanceOperationState
  crossOutletTargets: NonNullable<AttendanceReady["cross_outlet_targets"]>
  error: string
  busy: boolean
  onRetryPreparation: () => void
  onRetrySameOperation: () => void
  onCheckPendingAgain: () => void
  pendingDiscardableByAge: boolean
  onDiscardStuckAttendance: () => void
  openSession: ReviewableSession | null
  selectableOutlets: AttendanceReady["outlets"]
  selectedOutletId: string
  onChangeOutlet: (value: string) => void
  homeDisplayState: "unavailable" | "working" | "finished" | "not-checked-in"
  accountName: string
  homeDuration: string | null
  homeCheckInTime: string | null
  homeTimeRange: string | null
  canCheckIn: boolean
  canCheckOut: boolean
  onStartAttendance: (operation: AttendanceOperation) => void
  actionsUnavailable: boolean
  onStartCrossOutletCheckIn: () => void
  identityCopy: ReturnType<typeof attendanceEligibilityCopy> | null
  isOwner: boolean
  cameraOpen: boolean
  notice: string
  attendanceReceipt: AttendanceReceipt | null
  stateFresh: boolean
  loading: boolean
  attendance: AttendanceState | null
  onReloadHome: () => void
  unresolvedSession: ReviewableSession | null
  pendingCorrection: AttendanceRequestSummary | null | undefined
  unresolvedCorrection:
    | NonNullable<AttendanceReady["correction_options"]>["sessions"][number]
    | undefined
  historyWeek: EffectiveAttendanceDay[] | undefined
  historyWorkDate: string | null
  outletNames: Map<number, string | null>
  activeSessionThisWeek: ReviewableSession | null
  weekSummary: ReturnType<typeof weeklyAttendanceSummary>
  locationPolicy: PersonalLocationPolicy | null | undefined
  locating: boolean
  currentLocation: LocationEvidence | null
  verificationAccuracyMeters: number | null
  checkoutDestination: CheckoutDestination | null
  selectedOutlet: string | null
  onCaptureLocation: () => void
}

export function AttendanceHomeView({
  attendanceOutletContext,
  today,
  presentationNow,
  clockTimeZone,
  businessTimeZone,
  readyAttendance,
  pending,
  preparationFailure,
  operationState,
  crossOutletTargets,
  error,
  busy,
  onRetryPreparation,
  onRetrySameOperation,
  onCheckPendingAgain,
  pendingDiscardableByAge,
  onDiscardStuckAttendance,
  openSession,
  selectableOutlets,
  selectedOutletId,
  onChangeOutlet,
  homeDisplayState,
  accountName,
  homeDuration,
  homeCheckInTime,
  homeTimeRange,
  canCheckIn,
  canCheckOut,
  onStartAttendance,
  actionsUnavailable,
  onStartCrossOutletCheckIn,
  identityCopy,
  isOwner,
  cameraOpen,
  notice,
  attendanceReceipt,
  stateFresh,
  loading,
  attendance,
  onReloadHome,
  unresolvedSession,
  pendingCorrection,
  unresolvedCorrection,
  historyWeek,
  historyWorkDate,
  outletNames,
  activeSessionThisWeek,
  weekSummary,
  locationPolicy,
  locating,
  currentLocation,
  verificationAccuracyMeters,
  checkoutDestination,
  selectedOutlet,
  onCaptureLocation,
}: AttendanceHomeViewProps) {
  return (
    <>
      <EmployeeChromePublisher outletContext={attendanceOutletContext} />
      <div className="employee-attendance-home flex min-w-0 flex-col gap-5 [&_[data-slot=alert-title]]:text-body [&_[data-slot=alert-title]]:font-semibold [&_[data-slot=alert-description]]:text-body [&_button]:font-semibold">
        <header className="flex min-w-0 justify-end">
          {today && (
            <p className="text-caption text-muted-foreground tabular-nums">
              <time dateTime={presentationNow.toISOString()}>
                {formatAttendanceHeaderTime(
                  presentationNow,
                  clockTimeZone ?? businessTimeZone
                )}
              </time>
            </p>
          )}
        </header>

        {readyAttendance && pending ? (
          <Alert
            className="employee-operation-pending"
            data-failure-class={preparationFailure ?? undefined}
            role="status"
          >
            <AlertTitle>
              {operationState === "preparation_failed"
                ? "Absen belum terkirim"
                : "Hasil absen belum pasti"}
            </AlertTitle>
            <AlertDescription>
              {pending.checkoutSessionId !== undefined ||
              pending.crossOutletReason !== undefined ? (
                <>
                  Outlet tujuan:{" "}
                  {readyAttendance.outlets.find(
                    (outlet) => outlet.id === pending.outletId
                  )?.name ??
                    crossOutletTargets.find(
                      (target) => target.id === pending.outletId
                    )?.name ??
                    `#${pending.outletId}`}
                  .{" "}
                </>
              ) : null}
              {/* The specific error wins so this panel is the only place
                  a pending operation is explained. */}
              {error
                ? error
                : operationState === "cleanup_failed"
                  ? "Status absen sudah diketahui, tetapi foto sementara gagal dibersihkan. Absen baru ditunda."
                  : operationState === "checking"
                    ? "Memeriksa status absen…"
                    : operationState === "pending"
                      ? "Sistem belum mengonfirmasi hasil. Jangan absen lagi dulu."
                      : operationState === "not_found"
                        ? pending.photo || pending.photoSkipped
                          ? PENDING_RESEND_COPY
                          : PENDING_NOT_FOUND_COPY
                        : "Memeriksa status absen…"}
            </AlertDescription>
            <div className="employee-pending-actions flex w-full flex-col gap-2">
              {operationState === "preparation_failed" ? (
                <Button
                  className="w-full"
                  disabled={busy}
                  onClick={onRetryPreparation}
                >
                  Coba lagi
                </Button>
              ) : null}
              {operationState === "not_found" &&
              pending.location &&
              (pending.photo || pending.photoSkipped) ? (
                <Button
                  className="w-full"
                  disabled={busy}
                  onClick={onRetrySameOperation}
                >
                  Periksa lalu kirim ulang
                </Button>
              ) : null}
              {operationState !== "preparation_failed" ? (
                <Button
                  className="w-full"
                  disabled={busy}
                  onClick={onCheckPendingAgain}
                  variant="outline"
                >
                  Periksa status lagi
                </Button>
              ) : null}
              {operationState === "not_found" &&
              pending.location &&
              (pending.photo || pending.photoSkipped) &&
              pendingDiscardableByAge ? (
                <Button
                  className="w-full"
                  disabled={busy}
                  onClick={onDiscardStuckAttendance}
                  variant="outline"
                >
                  Batalkan absen ini
                </Button>
              ) : null}
            </div>
          </Alert>
        ) : null}

        {readyAttendance && !openSession && !pending && (
          <div className="w-full">
            {(selectableOutlets.length > 1 || !selectedOutletId) &&
              selectableOutlets.length > 0 && (
                <FieldGroup className="w-full">
                  <Field data-disabled={busy ? true : undefined}>
                    <FieldLabel htmlFor="attendance-outlet">
                      Outlet absen
                    </FieldLabel>
                    <NativeSelect
                      disabled={busy}
                      id="attendance-outlet"
                      onChange={(event) => onChangeOutlet(event.target.value)}
                      value={selectedOutletId}
                    >
                      <NativeSelectOption value="" disabled>
                        Pilih Outlet
                      </NativeSelectOption>
                      {selectableOutlets.map((outlet) => (
                        <NativeSelectOption
                          key={outlet.id}
                          value={String(outlet.id)}
                        >
                          {outlet.name}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </Field>
                </FieldGroup>
              )}
          </div>
        )}
        <EmployeeAttendanceHomeCard
          state={homeDisplayState}
          greeting={attendanceGreeting(
            accountName,
            presentationNow,
            clockTimeZone ?? businessTimeZone
          )}
          duration={homeDuration}
          checkInTime={homeCheckInTime}
          timeRange={homeTimeRange}
          canCheckIn={canCheckIn}
          canCheckOut={canCheckOut}
          onCheckIn={() => onStartAttendance("check_in")}
          onCheckOut={() => onStartAttendance("check_out")}
        />
        {readyAttendance && !openSession && crossOutletTargets.length > 0 && (
          <Button
            className="min-h-11 self-center text-primary"
            disabled={actionsUnavailable}
            onClick={onStartCrossOutletCheckIn}
            variant="ghost"
          >
            Masuk di outlet lain
          </Button>
        )}

        {identityCopy && (
          <Alert variant="destructive">
            <AlertTitle>{identityCopy.title}</AlertTitle>
            <AlertDescription>{identityCopy.description}</AlertDescription>
            {isOwner && (
              <Button
                className="mt-2 min-h-11 self-start"
                nativeButton={false}
                render={<a href="/access" />}
                variant="outline"
              >
                Atur akses karyawan
              </Button>
            )}
          </Alert>
        )}

        {/* The pending panel below already explains a pending operation;
            showing this alert too repeated the same title twice. */}
        {error &&
          !cameraOpen &&
          operationState !== "preparation_failed" &&
          !(pending && readyAttendance) && (
            <Alert variant={pending ? "default" : "destructive"}>
              <AlertTitle>
                {pending ? "Hasil absen belum pasti" : "Status absen"}
              </AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        {notice && !attendanceReceipt && (
          <Alert role="status" variant="neutral">
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        )}
        {(!stateFresh ||
          (!loading && !attendance) ||
          (readyAttendance && !readyAttendance.effective_attendance)) && (
          <Button
            className="min-h-11 self-start"
            disabled={busy || Boolean(pending)}
            onClick={onReloadHome}
            variant="outline"
          >
            Muat ulang status
          </Button>
        )}

        {unresolvedSession && (
          <Alert
            className="rounded-none border-0 border-l-2 border-border bg-transparent p-0 pl-3"
            variant="neutral"
          >
            <AlertTitle className="text-label">
              Sesi sebelumnya masih terbuka
            </AlertTitle>
            <AlertDescription className="text-caption">
              <div className="flex flex-col gap-1">
                <span>
                  {formatWorkDate(unresolvedSession.work_date)} ·{" "}
                  {unresolvedSession.outlet.name ??
                    "Outlet asal belum tersedia"}
                </span>
                <span>
                  {pendingCorrection
                    ? "Koreksi menunggu keputusan. Sesi tetap terbuka."
                    : "Jika masih bekerja, tekan Absen keluar. Jika sudah selesai, ajukan koreksi. Sesi tidak ditutup otomatis."}
                </span>
              </div>
            </AlertDescription>
            <Button
              className="min-h-11 justify-self-start px-0"
              nativeButton={false}
              render={
                <a
                  href={
                    pendingCorrection
                      ? `/requests#request-${pendingCorrection.id}`
                      : unresolvedCorrection &&
                          readyAttendance?.correction_options
                        ? correctionHref(
                            readyAttendance.correction_options,
                            unresolvedCorrection
                          )
                        : "/requests"
                  }
                />
              }
              variant="link"
            >
              {pendingCorrection
                ? "Lihat koreksi yang menunggu"
                : unresolvedCorrection
                  ? "Ajukan koreksi sesi sebelumnya"
                  : "Buka permintaan"}
            </Button>
          </Alert>
        )}

        {readyAttendance && (
          <>
            <EmployeeAttendanceHistory
              days={historyWeek}
              currentWorkDate={historyWorkDate}
              outletNames={outletNames}
              correctionOptions={readyAttendance.correction_options}
              activeSession={activeSessionThisWeek}
              now={presentationNow}
              summary={weekSummary}
            />

            {stateFresh &&
              locationPolicy?.required &&
              selectedOutletId &&
              (locating || currentLocation) && (
                <p className="text-caption" role="status">
                  {locating
                    ? verificationAccuracyMeters !== null
                      ? `Mencari lokasi terbaik… ±${verificationAccuracyMeters} m`
                      : "Mencari lokasi terbaik…"
                    : currentLocation?.status === "provided"
                      ? personalLocationAssessment(
                          locationPolicy,
                          currentLocation
                        ).eligible
                        ? "Lokasi terverifikasi di perangkat."
                        : "Lokasi perlu diperiksa kembali."
                      : currentLocation?.status === "permission_denied"
                        ? "Izin lokasi ditolak."
                        : null}
                </p>
              )}
            {stateFresh && locationPolicy?.required && selectedOutletId && (
              <Collapsible>
                <CollapsibleTrigger
                  render={<Button className="min-h-11" variant="outline" />}
                >
                  Detail lokasi absen
                </CollapsibleTrigger>
                <CollapsibleContent className="flex flex-col gap-3 pt-3">
                  <p className="text-label">
                    {checkoutDestination?.name ?? selectedOutlet}
                  </p>
                  <p className="text-caption text-muted-foreground">
                    Radius yang diizinkan ·{" "}
                    {locationPolicy.radius_meters ?? "Belum tersedia"} m
                  </p>
                  <Suspense fallback={<OutletGeofenceMapFallback />}>
                    <OutletGeofenceMap
                      outletName={
                        checkoutDestination?.name ?? selectedOutlet ?? "Outlet"
                      }
                      latitude={locationPolicy.latitude ?? null}
                      longitude={locationPolicy.longitude ?? null}
                      radiusMeters={locationPolicy.radius_meters}
                      position={
                        currentLocation?.status === "provided" &&
                        currentLocation.latitude != null &&
                        currentLocation.longitude != null &&
                        currentLocation.accuracy_meters != null
                          ? {
                              latitude: currentLocation.latitude,
                              longitude: currentLocation.longitude,
                              accuracy_meters: currentLocation.accuracy_meters,
                            }
                          : null
                      }
                      onLocate={onCaptureLocation}
                      locating={locating || busy || Boolean(pending)}
                    />
                  </Suspense>
                  <p className="text-caption" role="status">
                    {
                      personalLocationAssessment(
                        locationPolicy,
                        currentLocation
                      ).message
                    }
                  </p>
                </CollapsibleContent>
              </Collapsible>
            )}
          </>
        )}
      </div>
    </>
  )
}
