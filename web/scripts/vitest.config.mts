import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const web = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig({
  root: web,
  resolve: { alias: { "@": `${web}src` } },
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
