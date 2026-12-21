import { defineConfig, type PreviewServer, type ViteDevServer } from "vite";
import { createRaonHandler } from "../server/raon.mjs";
import { attachBoard } from "../server/meetingBoard.mjs";

function attachServices(server: ViteDevServer | PreviewServer) {
  server.middlewares.use("/api/ai", createRaonHandler());
  if (server.httpServer) attachBoard(server.httpServer);
}

export default defineConfig({
  base: "./",
  esbuild: { jsx: "automatic" },
  plugins: [
    {
      name: "nook-services",
      configureServer: attachServices,
      configurePreviewServer: attachServices,
    },
  ],
});
