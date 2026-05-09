import react from "@vitejs/plugin-react-swc";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const devPort = env["VITE_DEV_PORT"];
  const apiBase = env["VITE_API_BASE_URL"];
  return {
    plugins: [react()],
    server: {
      port: Number(devPort ?? 5173),
      hmr: true,
      watch: {
        ignored: [
          "**/.pnpm-store/**",
          "**/node_modules/**",
          "**/dist/**",
          "**/coverage/**",
          "**/.turbo/**",
        ],
      },
      proxy: {
        "/health": {
          target: apiBase ?? "http://localhost:8000",
          changeOrigin: true,
        },
      },
    },
  };
});
