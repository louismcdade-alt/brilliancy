import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { renderSeo } from "./scripts/seo-html.mjs";

// Pure static SPA. We deliberately do NOT set COOP/COEP cross-origin-isolation
// headers: that would require single-threaded Stockfish anyway, and COEP would
// block cross-origin chess.com avatar images. Engine runs single-threaded.
export default defineConfig({
  plugins: [react(), {
    name: "brilliancy-seo",
    transformIndexHtml(html) {
      const faq = JSON.parse(readFileSync(new URL("./src/faq.json", import.meta.url), "utf8"));
      return renderSeo(html, faq);
    },
  }],
  worker: {
    format: "es",
  },
});
