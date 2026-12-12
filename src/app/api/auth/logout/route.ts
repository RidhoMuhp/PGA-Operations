import { recordAuthAuditEvent } from "@/lib/authAudit";
import {
  getOperationsSessionFromRequest,
  isTrustedOperationsRequestOrigin,
  operationsSessionCookie,
} from "@/lib/operationsAuth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isTrustedOperationsRequestOrigin(request)) {
    return Response.json(
      { error: "Permintaan logout tidak valid." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const activeSession = getOperationsSessionFromRequest(request);
  if (activeSession) {
    await recordAuthAuditEvent({
      request,
      eventType: "logout",
      role: activeSession.role,
    });
  }

  return new Response(null, {
    status: 204,
    headers: {
      "Cache-Control": "no-store",
      "Set-Cookie": `${operationsSessionCookie}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
    },
  });
}
