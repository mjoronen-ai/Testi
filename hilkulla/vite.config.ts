import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "client",
  plugins: [react()],
  build: { outDir: "../dist/client", emptyOutDir: true },
  server: {
    host: true,
    proxy: { "/socket.io": { target: `http://localhost:${process.env.SERVER_PORT ?? 3001}`, ws: true } },
  },
});
