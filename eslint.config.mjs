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
    // Saída do sincronizador de design (gitignored): código gerado e minificado.
    "ds-bundle/**",
    // Montagem para a Cloudflare: código gerado.
    ".open-next/**",
    ".wrangler/**",
    ".ds-sync/**",
  ]),
]);

export default eslintConfig;
