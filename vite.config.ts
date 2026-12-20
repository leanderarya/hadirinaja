import tailwindcss from "@tailwindcss/vite"
import { devtools } from "@tanstack/devtools-vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { nitro } from "nitro/vite"
import { defineConfig } from "vite"
import { pwaBuildPlugin } from "./build/pwa-build-plugin.ts"

const apiProxyTarget =
  process.env.VITE_DEV_API_PROXY_TARGET ?? "http://127.0.0.1:8001"

const config = defineConfig({
  resolve: { tsconfigPaths: true },
  server: {
    host: "127.0.0.1",
    port: 3001,
    strictPort: true,
  },
  plugins: [
    devtools(),
    tailwindcss(),
    tanstackStart({ spa: { enabled: true } }),
    nitro({
      devProxy: {
        "/api/**": {
          target: apiProxyTarget,
          changeOrigin: true,
        },
        "/sanctum/**": {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    }),
    viteReact(),
    pwaBuildPlugin(),
  ],
  build: {
    rolldownOptions: {
      onwarn(warning, warn) {
        if (
          warning.code === "INVALID_ANNOTATION" &&
          warning.id?.includes("node_modules")
        ) {
          return
        }
        warn(warning)
      },
    },
  },
})

export default config
