import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import type { Plugin } from "vite"

const swSourcePath = fileURLToPath(new URL("../src/pwa/sw.js", import.meta.url))

// Emit the service worker unhashed at /sw.js so its scope stays at the root.
export function pwaBuildPlugin(): Plugin {
  return {
    name: "hadirinaja-pwa-build",
    apply: "build",
    generateBundle() {
      if (this.environment.name !== "client") {
        return
      }
      const source = readFileSync(swSourcePath, "utf8")
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source,
      })
    },
  }
}
