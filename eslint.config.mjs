import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Preserved legacy workspace and Node CommonJS test scripts:
    "history/**",
    "e2e/**",
    "scripts/**/*.cjs",
    // Marketing asset renderers (Node CommonJS, not app code):
    "docs/**",
  ]),
]);

export default eslintConfig;
