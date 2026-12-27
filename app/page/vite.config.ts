import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

// The ports of this folder's copy: 4780 to 4784, or the start that scripts/setup.sh wrote for Docker.
let env = "";
try {
  env = readFileSync(new URL("../../.env", import.meta.url), "utf8");
} catch {
  // Not set up yet.
}
const ports = /^BLUEPRINT_PORTS=(\d+)$/m.exec(env)?.[1] ?? "478";

// The server answers only its own page, so what comes from here carries its address.
const target = `http://127.0.0.1:${ports}0`;
const server = { target, changeOrigin: true, headers: { origin: target } };

export default defineConfig({
  plugins: [react()],
  server: { host: "127.0.0.1", port: Number(`${ports}4`), strictPort: true, proxy: { "/ask": server, "/enter": server, "/health": server } },
});
