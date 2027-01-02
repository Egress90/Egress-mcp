import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "guide/", "node_modules"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ["examples/**"], languageOptions: { globals: { process: "readonly", URL: "readonly", console: "readonly" } } },
);
