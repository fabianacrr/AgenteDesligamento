import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const backendPort = process.env.PORT || env.PORT || "3001";
  return {
    plugins: [react()],
    root: "client",
    build: { outDir: "../dist/client", emptyOutDir: true },
    server: {
      proxy: {
        "/api/": {
          target: `http://127.0.0.1:${backendPort}`,
          // Keep the browser Host so the backend can validate the actual origin,
          // including when Vite selects another available development port.
          changeOrigin: false,
        },
      },
    },
  };
});
