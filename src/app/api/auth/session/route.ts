import { authRoleMeta } from "@/lib/authRoles";
import { isDevManualToolsEnabled } from "@/lib/devToolsAccess";
import {
  getOperationsAuthConfigStatus,
  getOperationsSessionFromRequest,
  isOperationsAuthConfigured,
  isOperationsAuthEnforced,
} from "@/lib/operationsAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authEnforced = isOperationsAuthEnforced();
  const configStatus = getOperationsAuthConfigStatus();
  const devManualToolsEnabled = isDevManualToolsEnabled();
  const session = getOperationsSessionFromRequest(request);

  if (session) {
    const meta = authRoleMeta[session.role];
    return Response.json(
      {
        authEnforced,
        authConfigured: true,
        authenticated: true,
        devManualToolsEnabled,
        role: session.role,
        label: meta.label,
        shortLabel: meta.shortLabel,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!authEnforced) {
    const devMeta = authRoleMeta.developer;
    return Response.json(
      {
        authEnforced: false,
        authConfigured: isOperationsAuthConfigured(),
        configStatus: process.env.NODE_ENV === "production" ? undefined : configStatus,
        authenticated: true,
        devManualToolsEnabled,
        role: devMeta.id,
        label: devMeta.label,
        shortLabel: devMeta.shortLabel,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  return Response.json(
    {
      authEnforced: true,
      authConfigured: isOperationsAuthConfigured(),
      configStatus: process.env.NODE_ENV === "production" ? undefined : configStatus,
      authenticated: false,
      devManualToolsEnabled,
      role: null,
      label: null,
      shortLabel: null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
