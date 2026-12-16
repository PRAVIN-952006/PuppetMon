import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    exclude: ["@puppet-mon/sameboy-wasm"],
  },
  server: {
    fs: {
      allow: ["../.."],
    },
  },
});
