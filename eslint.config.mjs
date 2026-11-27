import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: [
      "src/app/reports/*/page.tsx",
      "src/components/layout/AppShell.tsx",
      "src/components/operations/ProductionReportList.tsx",
      "src/components/operations/TerminalAttendanceScreen.tsx",
    ],
    rules: {
      // These effects synchronize URL/data state or initialize client-only date displays after hydration.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);
