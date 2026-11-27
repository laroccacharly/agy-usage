import tsLint, { defineConfig } from "ts-lint/config"

export default defineConfig({
  extends: [tsLint],
  // The Omarchy plugin's script is plain QML JavaScript: QML calls its functions, with no exports.
  ignorePatterns: ["plugin/**"],
  options: {
    typeAware: true,
    typeCheck: true,
  },
})
