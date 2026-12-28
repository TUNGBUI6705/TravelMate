import path from "path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: { output: { manualChunks: { leaflet: ['leaflet'] } } }
  },
  server: {
    host: "127.0.0.1",
    proxy: { "/api": "http://127.0.0.1:8790" },
  },
  preview: {
    host: "127.0.0.1",
    proxy: { "/api": "http://127.0.0.1:8790" },
  },
  resolve: {
    alias: {
      "@": path.resolve("./src"),
    },
  },
});
