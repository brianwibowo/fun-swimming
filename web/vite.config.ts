import { defineConfig } from "vite";
export default defineConfig({
  esbuild: { jsx: "automatic" },
  server: {
    proxy: { "/api": process.env.FSC_API_ORIGIN || "http://127.0.0.1:3100" },
  },
});
