import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const configImportRestrictions = [
  {
    regex: String.raw`^(?:@/|(?:\.\.?/)+)server/config/environment(?:\.[cm]?[jt]sx?)?$`,
    message: "Import ShopHub configuration through @/server/config.",
  },
  {
    regex: String.raw`^(?:@/|(?:\.\.?/)+)scripts(?:/|$)`,
    message: "CLI modules must not be imported by application code.",
  },
];

const serverImportRestrictions = [
  ...configImportRestrictions,
  {
    regex: String.raw`^(?:\.\.?/)+config/environment(?:\.[cm]?[jt]sx?)?$`,
    message: "Import ShopHub configuration through @/server/config.",
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    ignores: ["scripts/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: configImportRestrictions }],
    },
  },
  {
    files: ["server/**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    ignores: ["server/config/index.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: serverImportRestrictions }],
    },
  },
  {
    files: ["server/config/**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    ignores: ["server/config/index.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [
          ...serverImportRestrictions,
          {
            regex: String.raw`^(?:\.\.?/)+environment(?:\.[cm]?[jt]sx?)?$`,
            message: "Import ShopHub configuration through @/server/config.",
          },
        ],
      }],
    },
  },
  {
    files: ["server/database/connection.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [
          ...configImportRestrictions,
          {
            // Permit the shared Node/CLI core to access configuration directly.
            regex: String.raw`^(?!\.\./config/environment\.ts$)(?:\.\.?/)+config/environment(?:\.[cm]?[jt]sx?)?$`,
            message: "Import ShopHub configuration through @/server/config.",
          },
        ],
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
