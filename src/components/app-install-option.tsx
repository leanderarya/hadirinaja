import { Download, Smartphone } from "lucide-react"
import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  type InstallPromptState,
  promptAppInstall,
  useInstallPromptState,
} from "@/lib/pwa/install-prompt"

const LAINNYA_CARD =
  "h-full py-0 motion-reduce:transition-none nexus:motion-reduce:transition-none"

export type AppInstallOptionVariant = "profile" | "lainnya"

export function AppInstallOptionView({
  variant,
  installState,
  defaultIosHintOpen = false,
  onInstall,
}: {
  variant: AppInstallOptionVariant
  installState: InstallPromptState
  defaultIosHintOpen?: boolean
  onInstall: () => void
}) {
  const [iosHintOpen, setIosHintOpen] = useState(defaultIosHintOpen)
  const iosHintId = useId()

  if (installState === "installed" || installState === "unavailable") {
    return null
  }

  const isIos = installState === "ios"

  const handleInstallClick = () => {
    if (isIos) {
      setIosHintOpen((open) => !open)
      return
    }
    onInstall()
  }

  const iosHint =
    isIos && iosHintOpen ? (
      <div
        className="flex flex-col gap-1 text-caption text-muted-foreground"
        id={iosHintId}
      >
        <p>Buka menu Bagikan, lalu pilih Tambah ke Layar Utama.</p>
        <p>Setelah dipasang, Anda mungkin perlu masuk lagi.</p>
      </div>
    ) : null

  if (variant === "profile") {
    return (
      <div className="flex flex-col">
        <Button
          aria-controls={isIos ? iosHintId : undefined}
          aria-expanded={isIos ? iosHintOpen : undefined}
          className="min-h-12 w-full justify-start rounded-none px-4 nexus:min-h-12"
          onClick={handleInstallClick}
          type="button"
          variant="ghost"
        >
          <Download aria-hidden="true" data-icon="inline-start" />
          <span>Pasang aplikasi</span>
        </Button>
        {iosHint ? <div className="px-4 pb-3">{iosHint}</div> : null}
      </div>
    )
  }

  return (
    <li className="min-w-0">
      <Card className={LAINNYA_CARD}>
        <CardContent className="flex min-h-[92px] flex-col gap-2 px-5 py-4">
          <span className="flex items-center gap-2 text-label text-muted-foreground">
            <Smartphone aria-hidden="true" className="size-4" />
            <span>Aplikasi</span>
          </span>
          <Button
            aria-controls={isIos ? iosHintId : undefined}
            aria-expanded={isIos ? iosHintOpen : undefined}
            className="min-h-11 self-start nexus:min-h-11"
            onClick={handleInstallClick}
            size="sm"
            type="button"
            variant="outline"
          >
            <span>Pasang aplikasi</span>
          </Button>
          {iosHint}
        </CardContent>
      </Card>
    </li>
  )
}

export function AppInstallOption({
  variant,
}: {
  variant: AppInstallOptionVariant
}) {
  const installState = useInstallPromptState()

  return (
    <AppInstallOptionView
      installState={installState}
      onInstall={() => {
        void promptAppInstall()
      }}
      variant={variant}
    />
  )
}
