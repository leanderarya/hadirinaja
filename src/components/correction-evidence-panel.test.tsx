// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { CorrectionEvidencePanel } from "@/components/correction-evidence-panel"
import { ApiError, apiRequest, downloadApiFile } from "@/lib/api"

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiRequest: vi.fn(),
  downloadApiFile: vi.fn(),
}))

const request = vi.mocked(apiRequest)
const download = vi.mocked(downloadApiFile)
const empty = { files: [], supplement: null }

beforeEach(() => {
  request.mockReset()
  download.mockReset()
})

describe("correction evidence", () => {
  it("responds to a supplementary requirement and retries the same optional upload", async () => {
    const required = { reason: "Lampirkan catatan jadwal.", satisfied: false }
    request
      .mockResolvedValueOnce({ files: [], supplement: required })
      .mockRejectedValueOnce(
        new ApiError("Penyimpanan sementara tidak tersedia.", 503)
      )
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        files: [],
        supplement: { ...required, satisfied: true },
      })
    const onSupplementChange = vi.fn()
    render(
      <CorrectionEvidencePanel
        requestId={12}
        onSupplementChange={onSupplementChange}
      />
    )

    const input = await screen.findByLabelText("Lampiran tambahan")
    expect(screen.getByText("Lampirkan catatan jadwal.")).toBeTruthy()
    expect(onSupplementChange).toHaveBeenCalledWith(true)
    expect(screen.queryByText("Minta bukti tambahan")).toBeNull()
    const file = new File(["evidence"], "catatan.png", { type: "image/png" })
    fireEvent.change(input, { target: { files: [file] } })
    fireEvent.click(screen.getByRole("button", { name: "Unggah lampiran" }))
    await screen.findByText("Penyimpanan sementara tidak tersedia.")
    fireEvent.click(screen.getByRole("button", { name: "Unggah lampiran" }))
    await screen.findByText("Bukti tambahan tersedia.")

    const writes = request.mock.calls.filter(
      ([, options]) => options?.method === "POST"
    )
    expect(writes).toHaveLength(2)
    expect(writes[0][0]).toBe("/correction-evidence/12")
    const first = writes[0][1]?.body as FormData
    const second = writes[1][1]?.body as FormData
    expect(first.get("file")).toBe(file)
    expect(first.get("key")).toBe(second.get("key"))
    expect(onSupplementChange).toHaveBeenLastCalledWith(false)
  })

  it("submits an authorized proof request and shows hold and expiry without exposing file paths", async () => {
    request
      .mockResolvedValueOnce(empty)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({
        supplement: { reason: "Periksa bukti tambahan.", satisfied: false },
        files: [
          {
            id: 3,
            mime_type: "application/pdf",
            size_bytes: 1000,
            available: true,
            hold_state: "held",
            expires_at: "2027-01-01",
            decision_id: null,
          },
          {
            id: 4,
            mime_type: "image/png",
            size_bytes: 1000,
            available: false,
            hold_state: null,
            expires_at: "2026-01-01",
            decision_id: null,
          },
        ],
      })
    download.mockResolvedValue(undefined)
    render(<CorrectionEvidencePanel requestId={17} canRequireSupplement />)
    fireEvent.click(await screen.findByText("Minta bukti tambahan"))
    fireEvent.change(
      screen.getByLabelText("Alasan dan bukti yang diperlukan"),
      { target: { value: "Periksa bukti tambahan." } }
    )
    fireEvent.click(
      screen.getByRole("button", { name: "Kirim permintaan bukti" })
    )
    expect(await screen.findByText("Ditahan (Legal Hold)")).toBeTruthy()
    expect(screen.getByText("Berkas tidak tersedia")).toBeTruthy()
    expect(
      screen.queryByRole("button", { name: "Unduh lampiran #4" })
    ).toBeNull()
    expect(request).toHaveBeenCalledWith(
      "/management/approvals/17/evidence/requirement",
      {
        method: "POST",
        body: { reason: "Periksa bukti tambahan." },
      }
    )
    fireEvent.click(screen.getByRole("button", { name: "Unduh lampiran #3" }))
    expect(download).toHaveBeenCalledWith(
      "/correction-evidence/17/3",
      "bukti-koreksi-3.pdf",
      "application/octet-stream"
    )
  })
})
