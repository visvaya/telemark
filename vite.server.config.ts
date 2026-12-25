import { defineConfig } from "vite";

/** The server of the daily challenge as one module, which the host runs as it is (deploy/wrangler.jsonc). */
export default defineConfig({
  publicDir: false,
  build: {
    outDir: "dist-server",
    target: "es2025",
    // Readable stack traces in the host's log matter more than a few kilobytes that no player downloads.
    minify: false,
    lib: { entry: "src/server/worker.ts", formats: ["es"], fileName: () => "worker.js" },
    rolldownOptions: {
      external: ["cloudflare:workers"],
      // A reworded comment does not make another server, and so no publication.
      output: { comments: false },
    },
  },
});
