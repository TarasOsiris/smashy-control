import path from "node:path"
import { readFileSync } from "node:fs"
import { defineConfig } from "vitest/config"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

// Built into the Ktor resources: index.html at /, everything else under /assets with stable names.
export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: "stylesheet-licenses",
    apply: "build",
    generateBundle() {
      // Vite's bundle report covers JavaScript. Include the CSS and font packages separately.
      const files = ["tailwindcss/LICENSE", "tw-animate-css/LICENSE", "shadcn/LICENSE.md", "@fontsource-variable/geist/LICENSE"]
      const notices = files.map((file) => `## ${path.dirname(file)}\n\n${readFileSync(path.resolve(import.meta.dirname, "node_modules", file), "utf8").trim()}`)
      this.emitFile({ type: "asset", fileName: "assets/stylesheet-licenses.txt", source: notices.join("\n\n") + "\n" })
    },
  }],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  build: {
    outDir: "../src/main/resources/web",
    emptyOutDir: true,
    assetsDir: "assets",
    cssCodeSplit: false,
    chunkSizeWarningLimit: 900,
    license: { fileName: "assets/third-party-licenses.txt" },
    rollupOptions: {
      output: {
        postBanner: "/* Bundled dependency licenses: /assets/third-party-licenses.txt */",
        entryFileNames: "assets/app.js",
        // The QR encoder, loaded only while setting up an authenticator, would otherwise be named after its dist folder.
        chunkFileNames: (chunk) => (chunk.moduleIds.some((id) => id.includes("/node_modules/uqr/")) ? "assets/qr.js" : "assets/[name].js"),
        assetFileNames: (info) => (info.names?.[0]?.endsWith(".css") ? "assets/app.css" : "assets/[name][extname]"),
      },
    },
  },
  test: { environment: "jsdom", setupFiles: ["./src/test/setup.ts"], css: false },
})
