import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The server answers only its own page, so what comes from here carries its address.
const target = "http://127.0.0.1:4780";
const server = { target, changeOrigin: true, headers: { origin: target } };

export default defineConfig({
  plugins: [react()],
  server: { host: "127.0.0.1", port: 4784, strictPort: true, proxy: { "/ask": server, "/health": server } },
});
