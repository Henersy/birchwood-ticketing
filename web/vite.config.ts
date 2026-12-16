import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

//   npm run dev    -> dev server on :5173, /api proxied to the local ASP.NET Core API (development sign-in)
//   npm run build  -> production app, written into the API's wwwroot so IIS serves app + API from one site
export default defineConfig(() => {
  return {
    plugins: [react()],
    base: "/",
    build: {
      outDir: "../server/src/Birchwood.HelpDesk.Api/wwwroot",
      emptyOutDir: true,
      sourcemap: false,
      chunkSizeWarningLimit: 900,
    },
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        "/api": { target: process.env.API_URL ?? "http://localhost:5114", changeOrigin: false },
        "/hubs": { target: process.env.API_URL ?? "http://localhost:5114", changeOrigin: false, ws: true },
      },
    },
  };
});
