import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { pwaBuildPlugin } from "../../build/pwa-build-plugin.ts"

interface EmittedAsset {
  type: "asset"
  fileName?: string
  source?: string | Uint8Array
}

type FakeBundleItem =
  | { type: "chunk"; isEntry: boolean; fileName: string }
  | { type: "asset"; fileName: string }

interface GenerateBundleHook {
  order?: string
  handler: (
    this: {
      environment: { name: string }
      emitFile: (file: EmittedAsset) => string
    },
    options: Record<string, unknown>,
    bundle: Record<string, FakeBundleItem>
  ) => void
}

const tempDirs: string[] = []

function makeTempSw(content: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "hadirinaja-pwa-plugin-"))
  tempDirs.push(dir)
  const filePath = path.join(dir, "sw.js")
  writeFileSync(filePath, content, "utf8")
  return filePath
}

function getGenerateBundleHook(
  plugin: ReturnType<typeof pwaBuildPlugin>
): GenerateBundleHook {
  const hook = plugin.generateBundle
  if (!hook || typeof hook === "function") {
    throw new Error("Expected generateBundle object hook with order: 'post'")
  }
  return hook as unknown as GenerateBundleHook
}

function runGenerateBundle(
  plugin: ReturnType<typeof pwaBuildPlugin>,
  environmentName: string,
  bundle: Record<string, FakeBundleItem>
) {
  const emitted: EmittedAsset[] = []
  const hook = getGenerateBundleHook(plugin)
  hook.handler.call(
    {
      environment: { name: environmentName },
      emitFile(file) {
        emitted.push(file)
        return file.fileName ?? ""
      },
    },
    {},
    bundle
  )
  return { order: hook.order, emitted }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

describe("build/pwa-build-plugin.ts", () => {
  it("runs generateBundle post and emits version.json and sw.js with sorted assets", () => {
    const plugin = pwaBuildPlugin()
    const { order, emitted } = runGenerateBundle(plugin, "client", {
      "assets/z-route-$id.js": {
        type: "chunk",
        isEntry: false,
        fileName: "assets/z-route-$id.js",
      },
      "assets/styles-Bgh9BQwS.css": {
        type: "asset",
        fileName: "assets/styles-Bgh9BQwS.css",
      },
      "assets/index-WV146gA-.js": {
        type: "chunk",
        isEntry: true,
        fileName: "assets/index-WV146gA-.js",
      },
      "assets/inter-latin.woff2": {
        type: "asset",
        fileName: "assets/inter-latin.woff2",
      },
      "robots.txt": {
        type: "asset",
        fileName: "robots.txt",
      },
    })

    expect(order).toBe("post")
    expect(emitted).toHaveLength(2)

    const versionFile = emitted.find((item) => item.fileName === "version.json")
    expect(versionFile?.source).toBe('{"build":"index-WV146gA-"}')

    const swFile = emitted.find((item) => item.fileName === "sw.js")
    expect(typeof swFile?.source).toBe("string")
    const swSource = swFile?.source as string
    expect(swSource).not.toContain("__HADIRINAJA_BUILD_ASSETS__")

    const match = swSource.match(/const BUILD_ASSETS = (\[[^\n]*\])/)
    expect(match).not.toBeNull()
    expect(JSON.parse(match?.[1] ?? "[]")).toEqual([
      "/assets/index-WV146gA-.js",
      "/assets/inter-latin.woff2",
      "/assets/styles-Bgh9BQwS.css",
      "/assets/z-route-$id.js",
    ])
  })

  it("emits nothing outside the client environment", () => {
    const plugin = pwaBuildPlugin()
    const { emitted } = runGenerateBundle(plugin, "ssr", {
      "assets/index-WV146gA-.js": {
        type: "chunk",
        isEntry: true,
        fileName: "assets/index-WV146gA-.js",
      },
    })
    expect(emitted).toEqual([])
  })

  it("fails when there are zero client entry chunks", () => {
    const plugin = pwaBuildPlugin()
    expect(() =>
      runGenerateBundle(plugin, "client", {
        "assets/styles-Bgh9BQwS.css": {
          type: "asset",
          fileName: "assets/styles-Bgh9BQwS.css",
        },
      })
    ).toThrow(/Expected exactly 1 client entry chunk.*found 0/)
  })

  it("fails when there are two client entry chunks", () => {
    const plugin = pwaBuildPlugin()
    expect(() =>
      runGenerateBundle(plugin, "client", {
        "assets/a-111.js": {
          type: "chunk",
          isEntry: true,
          fileName: "assets/a-111.js",
        },
        "assets/b-222.js": {
          type: "chunk",
          isEntry: true,
          fileName: "assets/b-222.js",
        },
      })
    ).toThrow(/Expected exactly 1 client entry chunk.*found 2/)
  })

  it("fails when the build assets placeholder is missing or duplicated", () => {
    const missingPlugin = pwaBuildPlugin({
      swSourcePath: makeTempSw("const BUILD_ASSETS = []\n"),
    })
    expect(() =>
      runGenerateBundle(missingPlugin, "client", {
        "assets/index-WV146gA-.js": {
          type: "chunk",
          isEntry: true,
          fileName: "assets/index-WV146gA-.js",
        },
      })
    ).toThrow(/Expected exactly 1 .*placeholder.*found 0/)

    const duplicatePlugin = pwaBuildPlugin({
      swSourcePath: makeTempSw(
        'const A = "__HADIRINAJA_BUILD_ASSETS__"\nconst B = "__HADIRINAJA_BUILD_ASSETS__"\n'
      ),
    })
    expect(() =>
      runGenerateBundle(duplicatePlugin, "client", {
        "assets/index-WV146gA-.js": {
          type: "chunk",
          isEntry: true,
          fileName: "assets/index-WV146gA-.js",
        },
      })
    ).toThrow(/Expected exactly 1 .*placeholder.*found 2/)
  })
})
