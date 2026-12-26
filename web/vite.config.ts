import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { serviceWorkerAssets } from "./vite-sw.ts";

export default defineConfig({
  plugins: [react(), serviceWorkerAssets()],
  server: {
    proxy: { "/api": "http://localhost:3000", "/health": "http://localhost:3000" },
  },
});
