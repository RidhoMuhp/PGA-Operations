/**
 * Controls availability of Developer-only manual testing tools:
 * - `Input Manual (Dev)` attendance modal & terminal manual API (`POST /api/operations/attendance/manual` with `terminalId`)
 * - `/payroll/manual-test` sandbox page
 *
 * Security / Production rule:
 * - DISABLED automatically whenever `NODE_ENV === "production"` (Production & default built mode).
 * - Enabled automatically in Development (`next dev`) & test runs.
 * - Can be explicitly opted in on a non-production Staging server via
 *   `OPERATIONS_ENABLE_DEV_TOOLS=true` in `.env.local` (NEVER set in Production).
 */
export function isDevManualToolsEnabled(): boolean {
  if (process.env.OPERATIONS_ENABLE_DEV_TOOLS === "true") {
    return true;
  }
  return process.env.NODE_ENV !== "production";
}
