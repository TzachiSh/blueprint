import { defineConfig } from "@playwright/test";

export default defineConfig({ testDir: "checks", reporter: "line" });
