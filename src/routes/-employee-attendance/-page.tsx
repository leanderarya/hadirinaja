import { Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { EmployeeChromePublisher } from "@/components/employee/employee-shell-bridge"
import { Button } from "@/components/ui/button"
import { AttendanceHomeView } from "./-home-view"
import { useAttendance } from "./-use-attendance"
import { AttendanceVerificationView } from "./-verification-view"

export function AttendancePage() {
  const {
    attendance,
    accountName,
    isOwner,
    presentationNow,
    selectableOutlets,
    crossOutletTargets,
    checkoutDestinations,
    selectedOutletId,
    selectedCrossOutletId,
    crossOutletReason,
    setCrossOutletReason,
    crossOutletNote,
    setCrossOutletNote,
    currentLocation,
    locating,
    pending,
    setPending,
    preparationFailure,
    operationState,
    loading,
    busy,
    error,
    notice,
    setNotice,
    attendanceReceipt,
    setAttendanceReceipt,
    stateFresh,
    verificationStage,
    locationError,
    draft,
    setDraft,
    verificationHeadingRef,
    cameraOpen,
    cameraMode,
    cameraError,
    cameraReady,
    photoUrl,
    videoRef,
    updateCameraReadiness,
    retakePhoto,
    submitOperation,
    captureLocation,
    startAttendance,
    startCrossOutletCheckIn,
    changeCrossOutletDestination,
    submitVerifiedAttendance,
    handleVerificationPrimaryAction,
    retrySameOperation,
    checkPendingAgain,
    discardStuckAttendance,
    closeCamera,
    reloadHome,
    changeOutlet,
    changeCheckoutDestination,
    derived,
  } = useAttendance()

  const homePage = (
    <AttendanceHomeView
      attendanceOutletContext={derived.attendanceOutletContext}
      today={derived.today}
      presentationNow={presentationNow}
      clockTimeZone={derived.clockTimeZone}
      businessTimeZone={derived.businessTimeZone}
      readyAttendance={derived.readyAttendance}
      pending={pending}
      preparationFailure={preparationFailure}
      operationState={operationState}
      crossOutletTargets={crossOutletTargets}
      error={error}
      busy={busy}
      onRetryPreparation={() => {
        const operation = pending
        setPending(null)
        if (operation) void submitOperation(operation)
      }}
      onRetrySameOperation={() => void retrySameOperation()}
      onCheckPendingAgain={() => void checkPendingAgain()}
      pendingDiscardableByAge={derived.pendingDiscardableByAge}
      onDiscardStuckAttendance={() => void discardStuckAttendance()}
      openSession={derived.openSession}
      selectableOutlets={selectableOutlets}
      selectedOutletId={selectedOutletId}
      onChangeOutlet={(value) => void changeOutlet(value)}
      homeDisplayState={derived.homeDisplayState}
      accountName={accountName}
      homeDuration={derived.homeDuration}
      homeCheckInTime={derived.homeCheckInTime}
      homeTimeRange={derived.homeTimeRange}
      canCheckIn={derived.canCheckIn}
      canCheckOut={derived.canCheckOut}
      onStartAttendance={(operation) => void startAttendance(operation)}
      actionsUnavailable={derived.actionsUnavailable}
      onStartCrossOutletCheckIn={startCrossOutletCheckIn}
      identityCopy={derived.identityCopy}
      isOwner={isOwner}
      cameraOpen={cameraOpen}
      notice={notice}
      attendanceReceipt={attendanceReceipt}
      stateFresh={stateFresh}
      loading={loading}
      attendance={attendance}
      onReloadHome={() => void reloadHome()}
      unresolvedSession={derived.unresolvedSession}
      pendingCorrection={derived.pendingCorrection}
      unresolvedCorrection={derived.unresolvedCorrection}
      historyWeek={derived.historyWeek}
      historyWorkDate={derived.historyWorkDate}
      outletNames={derived.outletNames}
      activeSessionThisWeek={derived.activeSessionThisWeek}
      weekSummary={derived.weekSummary}
      locationPolicy={derived.locationPolicy}
      locating={locating}
      currentLocation={currentLocation}
      verificationAccuracyMeters={derived.verificationAccuracyMeters}
      checkoutDestination={derived.checkoutDestination}
      selectedOutlet={derived.selectedOutlet}
      onCaptureLocation={() => {
        void captureLocation()
      }}
    />
  )

  const verificationPage = (
    <AttendanceVerificationView
      verificationActionLabel={derived.verificationActionLabel}
      verificationHeadingRef={verificationHeadingRef}
      operationState={operationState}
      onCloseCamera={closeCamera}
      draft={draft}
      today={derived.today}
      busy={busy}
      pending={pending}
      openSession={derived.openSession}
      selectedOutletId={selectedOutletId}
      checkoutDestinations={checkoutDestinations}
      onChangeCheckoutDestination={(value) =>
        void changeCheckoutDestination(value)
      }
      error={error}
      verificationStage={verificationStage}
      crossOutletOriginName={derived.crossOutletOriginName}
      selectedCrossOutletId={selectedCrossOutletId}
      crossOutletTargets={crossOutletTargets}
      onChangeCrossOutletDestination={(value) =>
        void changeCrossOutletDestination(value)
      }
      crossOutletReason={crossOutletReason}
      onChangeCrossOutletReason={(next) => {
        setCrossOutletReason(next)
        setDraft((current) =>
          current ? { ...current, crossOutletReason: next } : current
        )
      }}
      crossOutletNoteMissing={derived.crossOutletNoteMissing}
      crossOutletNoteTooLong={derived.crossOutletNoteTooLong}
      crossOutletNote={crossOutletNote}
      trimmedCrossOutletNote={derived.trimmedCrossOutletNote}
      onChangeCrossOutletNote={(nextNote) => {
        setCrossOutletNote(nextNote)
        setDraft((current) =>
          current ? { ...current, crossOutletNote: nextNote } : current
        )
      }}
      photoStatusBadge={derived.photoStatusBadge}
      cameraError={cameraError}
      cameraMode={cameraMode}
      photoUrl={photoUrl}
      cameraReady={cameraReady}
      onUpdateCameraReadiness={updateCameraReadiness}
      videoRef={videoRef}
      locationStatusBadge={derived.locationStatusBadge}
      locating={locating}
      verificationAccuracyMeters={derived.verificationAccuracyMeters}
      locationState={derived.locationState}
      verificationDistanceMeters={derived.verificationDistanceMeters}
      locationPolicy={derived.locationPolicy}
      locationError={locationError}
      verificationOutletName={derived.verificationOutletName}
      verificationLocation={derived.verificationLocation}
      showRetakeAction={derived.showRetakeAction}
      onRetakePhoto={retakePhoto}
      verificationPrimaryActionDisabled={
        derived.verificationPrimaryActionDisabled
      }
      onPrimaryAction={handleVerificationPrimaryAction}
      verificationSubmitLabel={derived.verificationSubmitLabel}
      canSkipOptionalPhoto={derived.canSkipOptionalPhoto}
      onSubmitVerifiedAttendance={submitVerifiedAttendance}
    />
  )

  const successPage = attendanceReceipt ? (
    <>
      <EmployeeChromePublisher
        outletContext={derived.attendanceOutletContext}
      />
      <section
        aria-labelledby="attendance-receipt-title"
        className="flex min-h-[65svh] flex-col items-center justify-center gap-5 text-center"
        role="status"
      >
        <span
          aria-hidden="true"
          className="grid size-12 place-items-center rounded-full bg-success-soft text-success-strong"
        >
          <HugeiconsIcon icon={Tick02Icon} />
        </span>
        <h1
          className="text-display font-semibold"
          id="attendance-receipt-title"
        >
          Absen{" "}
          {attendanceReceipt.operation === "check_in" ? "masuk" : "keluar"}{" "}
          tercatat
        </h1>
        <time className="text-subtitle tabular-nums">
          {attendanceReceipt.time ?? "--.--"}
        </time>
        {attendanceReceipt.operation === "check_out" &&
        attendanceReceipt.totalDuration ? (
          <p className="text-body">
            Total hari ini {attendanceReceipt.totalDuration}
          </p>
        ) : null}
        <p className="sr-only">{notice}</p>
        <Button
          className="min-h-11"
          onClick={() => {
            setAttendanceReceipt(null)
            setNotice("")
          }}
        >
          Kembali ke beranda
        </Button>
      </section>
    </>
  ) : null

  return attendanceReceipt ? (
    successPage
  ) : (
    <>
      <div aria-hidden={cameraOpen} hidden={cameraOpen} inert={cameraOpen}>
        {homePage}
      </div>
      {cameraOpen ? verificationPage : null}
    </>
  )
}
