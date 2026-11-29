import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "no-console": "error",
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  {
    files: ["src/features/*/application/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "ExportNamedDeclaration > FunctionDeclaration > BlockStatement > ReturnStatement > CallExpression[callee.object.name='Effect'][callee.property.name='gen']",
          message:
            'Use Effect.fn("name")(function* ...) for exported use cases, not export function returning Effect.gen.',
        },
      ],
    },
  },
  {
    files: [
      "src/lib/logger.ts",
      "scripts/**/*.ts",
      "scripts/**/*.mjs",
      "e2e/**/*.ts",
      "tests/**/*.ts",
      "playwright.config.ts",
    ],
    rules: {
      "no-console": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".features-gen/**",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
