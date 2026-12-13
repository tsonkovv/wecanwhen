import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // supabase/tests run against a local Postgres (scripts/test-db.sh) and skip without one.
    include: ["src/**/*.test.ts", "supabase/tests/**/*.test.ts"],
  },
});
