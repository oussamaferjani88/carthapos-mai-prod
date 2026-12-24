import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    // Same-origin API in tests: with VITE_API_PROXY_TARGET set and VITE_API_URL=/api the dev
    // server forwards /api to the backend (Host kept, so its CSRF/CORS checks see one origin).
    ...(process.env.VITE_API_PROXY_TARGET
      ? { proxy: { "/api": { target: process.env.VITE_API_PROXY_TARGET, changeOrigin: false } } }
      : {}),
  },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "jsdom",
    globals: false,
    css: false,
    include: ["src/features/pos-builder/**/*.test.{ts,tsx}", "src/lib/**/*.test.ts"],
    setupFiles: ["./src/features/pos-builder/test/setup.ts"],
  },
}));
