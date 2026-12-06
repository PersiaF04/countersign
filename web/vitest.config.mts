import { defineConfig } from "vitest/config";

export default defineConfig({
  esbuild: { jsx: "automatic" },
  test: {
    environment: "jsdom",
    include: ["components/**/*.test.tsx", "lib/**/*.test.{ts,tsx}", "app/**/*.test.ts"],
    // These are node:test files run by `npm run test:checker`, not vitest.
    exclude: ["**/node_modules/**", "lib/figureCheck.test.ts", "lib/whatsappPayload.test.ts", "lib/caseStore.test.ts"],
    setupFiles: ["test/setup.ts"],
  },
});
