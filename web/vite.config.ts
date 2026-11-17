import path from "node:path"
import { defineConfig } from "vitest/config"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

// Built into the Ktor resources: index.html at /, everything else under /assets with stable names.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  build: {
    outDir: "../src/main/resources/web",
    emptyOutDir: true,
    assetsDir: "assets",
    cssCodeSplit: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        entryFileNames: "assets/app.js",
        // The QR encoder, loaded only while setting up an authenticator, would otherwise be named after its dist folder.
        chunkFileNames: (chunk) => (chunk.moduleIds.some((id) => id.includes("/node_modules/uqr/")) ? "assets/qr.js" : "assets/[name].js"),
        assetFileNames: (info) => (info.names?.[0]?.endsWith(".css") ? "assets/app.css" : "assets/[name][extname]"),
      },
    },
  },
  test: { environment: "jsdom", setupFiles: ["./src/test/setup.ts"], css: false },
})
