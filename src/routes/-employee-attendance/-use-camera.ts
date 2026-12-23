import { useCallback, useEffect, useRef, useState } from "react"
import type { AttendanceVerificationStage } from "./-types"

export function useCamera({
  verificationStage,
}: {
  verificationStage: AttendanceVerificationStage
}) {
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraMode, setCameraMode] = useState<"capture" | "preview">("capture")
  const [cameraAttempt, setCameraAttempt] = useState(0)
  const [cameraError, setCameraError] = useState("")
  const [cameraReady, setCameraReady] = useState(false)
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null)
  const [photoUrl, setPhotoUrl] = useState("")
  const videoRef = useRef<HTMLVideoElement>(null)
  const cameraRef = useRef<MediaStream | null>(null)

  const stopCamera = useCallback(() => {
    cameraRef.current?.getTracks().forEach((track) => {
      track.stop()
    })
    cameraRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])

  const updateCameraReadiness = useCallback(() => {
    const video = videoRef.current
    setCameraReady(
      Boolean(
        video &&
          video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
          video.videoWidth >= 320 &&
          video.videoHeight >= 240
      )
    )
  }, [])

  useEffect(() => {
    if (
      !cameraOpen ||
      verificationStage !== "photo" ||
      cameraMode !== "capture"
    )
      return
    let cancelled = false

    async function startCamera() {
      setCameraError("")
      setCameraReady(false)
      if (!window.isSecureContext) {
        setCameraError(
          "Kamera memerlukan koneksi aman. Buka HadirinAja melalui HTTPS atau localhost."
        )
        return
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "Browser ini tidak mendukung kamera langsung. Gunakan browser modern pada perangkat berkamera."
        )
        return
      }

      try {
        if (cameraAttempt > 0) {
          await new Promise((resolve) =>
            window.setTimeout(resolve, Math.min(cameraAttempt * 150, 600))
          )
          if (cancelled) return
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: "user",
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => {
            track.stop()
          })
          return
        }
        cameraRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
          updateCameraReadiness()
        }
      } catch (caught) {
        const failure = caught as DOMException
        stopCamera()
        setCameraReady(false)
        setCameraError(
          failure.name === "NotAllowedError" || failure.name === "SecurityError"
            ? "Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser, lalu coba lagi."
            : failure.name === "NotFoundError"
              ? "Kamera tidak ditemukan pada perangkat ini. Gunakan perangkat berkamera atau minta penyelesaian administratif."
              : "Kamera tidak dapat dibuka. Periksa izin dan perangkat, lalu coba lagi."
        )
      }
    }

    void startCamera()
    return () => {
      cancelled = true
      stopCamera()
    }
  }, [
    cameraAttempt,
    cameraMode,
    cameraOpen,
    stopCamera,
    updateCameraReadiness,
    verificationStage,
  ])

  useEffect(() => {
    if (!photoBlob) {
      setPhotoUrl("")
      return
    }
    const url = URL.createObjectURL(photoBlob)
    setPhotoUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [photoBlob])

  function retakePhoto() {
    setPhotoBlob(null)
    setCameraError("")
    setCameraReady(false)
    setCameraMode("capture")
    setCameraAttempt((attempt) => attempt + 1)
  }

  async function capturePhoto() {
    const video = videoRef.current
    if (
      !cameraReady ||
      !video ||
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      video.videoWidth < 320 ||
      video.videoHeight < 240
    ) {
      setCameraError(
        "Kamera belum siap. Tunggu pratinjau tampil, lalu coba lagi."
      )
      return
    }

    const scale = Math.min(1, 1920 / video.videoWidth, 1920 / video.videoHeight)
    const width = Math.round(video.videoWidth * scale)
    const height = Math.round(video.videoHeight * scale)
    if (width < 320 || height < 240) {
      setCameraError("Resolusi kamera terlalu kecil untuk bukti absen.")
      return
    }

    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext("2d")
    if (!context) {
      setCameraError("Foto belum dapat diproses oleh browser.")
      return
    }
    context.drawImage(video, 0, 0, width, height)

    let captured: Blob | null = null
    for (const quality of [0.88, 0.78, 0.68, 0.58]) {
      captured = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality)
      )
      if (captured && captured.size <= 5 * 1024 * 1024) break
    }
    if (!captured || captured.size > 5 * 1024 * 1024) {
      setCameraError("Foto tidak dapat diproses atau melebihi batas 5 MB.")
      return
    }

    stopCamera()
    setPhotoBlob(captured)
    setCameraError("")
    setCameraMode("preview")
  }

  return {
    cameraOpen,
    setCameraOpen,
    cameraMode,
    setCameraMode,
    cameraAttempt,
    setCameraAttempt,
    cameraError,
    setCameraError,
    cameraReady,
    setCameraReady,
    photoBlob,
    setPhotoBlob,
    photoUrl,
    videoRef,
    stopCamera,
    updateCameraReadiness,
    retakePhoto,
    capturePhoto,
  }
}
