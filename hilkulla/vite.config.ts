import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "client",
  plugins: [react()],
  // Nothing is inlined as a data: URL; the content security policy allows only own files.
  build: { outDir: "../dist/client", emptyOutDir: true, assetsInlineLimit: 0 },
  server: {
    host: true,
    proxy: { "/socket.io": { target: `http://localhost:${process.env.SERVER_PORT ?? 3001}`, ws: true } },
  },
});
