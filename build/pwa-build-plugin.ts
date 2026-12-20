import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import type { Plugin } from "vite"

const defaultSwSourcePath = fileURLToPath(
  new URL("../src/pwa/sw.js", import.meta.url)
)
const BUILD_ASSETS_PLACEHOLDER = '"__HADIRINAJA_BUILD_ASSETS__"'

export interface PwaBuildPluginOptions {
  swSourcePath?: string
}

// Emit version.json and /sw.js unhashed so update checks and SW scope stay stable.
export function pwaBuildPlugin(options: PwaBuildPluginOptions = {}): Plugin {
  const swSourcePath = options.swSourcePath ?? defaultSwSourcePath

  return {
    name: "hadirinaja-pwa-build",
    apply: "build",
    generateBundle: {
      // Run post so CSS and font assets emitted by later plugins are included.
      order: "post",
      handler(_outputOptions, bundle) {
        if (this.environment.name !== "client") {
          return
        }

        const entries = Object.values(bundle).filter(
          (item) => item.type === "chunk" && item.isEntry
        )
        if (entries.length !== 1) {
          throw new Error(
            `Expected exactly 1 client entry chunk for PWA build, found ${entries.length}.`
          )
        }

        const entry = entries[0]
        const build = path.posix.basename(
          entry.fileName,
          path.posix.extname(entry.fileName)
        )

        const assetSet = new Set<string>()
        for (const item of Object.values(bundle)) {
          const normalized = item.fileName.replace(/^\/+/, "")
          if (normalized.startsWith("assets/")) {
            assetSet.add(`/${normalized}`)
          }
        }
        const buildAssets = Array.from(assetSet).sort()

        const rawSwSource = readFileSync(swSourcePath, "utf8")
        const placeholderCount =
          rawSwSource.split(BUILD_ASSETS_PLACEHOLDER).length - 1
        if (placeholderCount !== 1) {
          throw new Error(
            `Expected exactly 1 ${BUILD_ASSETS_PLACEHOLDER} placeholder in sw.js, found ${placeholderCount}.`
          )
        }

        // Use a replacer function so "$" in hashed chunk names is kept literal.
        const swSource = rawSwSource.replace(BUILD_ASSETS_PLACEHOLDER, () =>
          JSON.stringify(buildAssets)
        )

        this.emitFile({
          type: "asset",
          fileName: "version.json",
          source: JSON.stringify({ build }),
        })
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: swSource,
        })
      },
    },
  }
}
