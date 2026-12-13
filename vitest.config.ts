import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // supabase/tests run against a local Postgres (scripts/pg-local.sh) and skip without one.
    include: ["src/**/*.test.ts", "supabase/tests/**/*.test.ts", "scripts/**/*.test.mjs"],
  },
});
