import { defineConfig } from "eslint/config";
import js from "@eslint/js";
import globals from "globals";

export default defineConfig([
  { ignores: ["node_modules/", "playwright-report/", "test-results/"] },
  js.configs.recommended,
  {
    files: ["site/**/*.js"],
    languageOptions: { sourceType: "module", globals: { ...globals.browser } },
  },
  {
    files: ["scripts/**", "tests/**", "*.js", "*.mjs"],
    languageOptions: { sourceType: "module", globals: { ...globals.node } },
  },
  {
    // Browser tests pass callbacks that run inside the page.
    files: ["tests/e2e/**"],
    languageOptions: { globals: { ...globals.browser } },
  },
]);
