import { defineConfig, type PreviewServer, type ViteDevServer } from "vite";
import { createRaonHandler } from "../server/raon.mjs";

function attachAi(server: ViteDevServer | PreviewServer) {
  server.middlewares.use("/api/ai", createRaonHandler());
}

export default defineConfig({
  base: "./",
  esbuild: { jsx: "automatic" },
  plugins: [
    {
      name: "nook-raon",
      configureServer: attachAi,
      configurePreviewServer: attachAi,
    },
  ],
});
