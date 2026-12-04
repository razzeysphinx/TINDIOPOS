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
    ".tmp/**",
    ".audit/**",
    "apps/backend/dist/**",
    "apps/mobile/.expo/**",
    "apps/mobile/dist/**",
    "next-env.d.ts",
  ]),
  {
    files: ["apps/mobile/plugins/*.cjs"],
    rules: {
      "@typescript-eslint/no-require-imports": ["error", {
        allow: ["^node:", "^expo/config-plugins$"],
      }],
    },
  },
  {
    // Client-side boundary: UI/client modules must not import backend-only
    // internals (server database client, DAL, feature data/service layers,
    // and other privileged server helpers). Approved client boundaries are
    // "use server" action modules, client-safe facades, and shared types/
    // schema/constant modules.
    files: ["src/**/*.ts", "src/**/*.tsx"],
    ignores: [
      // Server contexts that legitimately use the server stack:
      "src/app/**",
      "src/proxy.ts",
      // Server-stack wiring inside src/lib:
      "src/lib/**",
      // Backend service/data layers ("use server" entry points and
      // server-only read/command modules):
      "src/features/**/actions.ts",
      // Existing explicit "use server" station policy entry point.
      "src/features/pos/station-access-policy-actions.ts",
      "src/features/pos/station-outage-settings-actions.ts",
      "src/features/devices/station-sessions-actions.ts",
      "src/features/pos/shared-access-policy-actions.ts",
      "src/features/pos/shared-mode-control-actions.ts",
      "src/features/pos/shared-profile-actions.ts",
      "src/features/pos/station-checkout-reconciliation-actions.ts",
      "src/features/**/ticket-actions.ts",
      "src/features/**/improvement-6-actions.ts",
      "src/features/**/supply-chain-actions.ts",
      "src/features/**/advanced-inventory-actions.ts",
      "src/features/**/data.ts",
      "src/features/**/service.ts",
      "src/features/**/ticket-service.ts",
      "src/features/**/pos-transfer-service.ts",
      "src/features/**/replenishment-data.ts",
      // Backend modules whose filename does not follow the data/service
      // convention but which carry "import \"server-only\"":
      "src/features/reports/reporting.ts",
      "src/features/checkout/checkout-service.ts",
      "src/features/offline/pos-v2-offline-checkout-service.ts",
    ],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/lib/database/server",
                "@/lib/auth/neon-web-proof",
                // Browser database access goes through the realtime facade:
                "@/lib/database/client",
                "@/lib/auth/dal",
                "@/features/*/data",
                "@/features/*/service",
                "@/features/reports/reporting",
                "@/features/checkout/checkout-service",
                "@/features/management/invitation-token",
                "@/features/customer-display/customer-display-token",
              ],
              message:
                "Backend-only module. Client code must go through 'use server' actions, API routes, or client-safe facades/shared contracts.",
              allowTypeImports: true,
            },
          ],
        },
      ],
    },
  },
  {
    // Server-side boundary: data/service layers must not depend on the
    // presentation layer (React UI components, icons, or feature view
    // modules following this repository's UI naming conventions).
    files: [
      "src/features/**/data.ts",
      "src/features/**/service.ts",
      "src/features/**/ticket-service.ts",
      "src/features/**/pos-transfer-service.ts",
      "src/features/**/replenishment-data.ts",
      "src/lib/server/**/*.ts",
    ],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/components/**",
                "react",
                "react-dom",
                "lucide-react",
                "@/features/*/*-forms",
                "@/features/*/*-form",
                "@/features/*/*-manager",
                "@/features/*/*-dialog",
                "@/features/*/*-display",
                "@/features/*/*-screen",
                "@/features/*/*-workflows",
                "@/features/*/*-terminal",
                "@/features/*/*-picker",
                "@/features/*/*-button",
                "@/features/*/*-switcher",
              ],
              message:
                "Server data/service layers must not import presentation/UI modules.",
              allowTypeImports: true,
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
