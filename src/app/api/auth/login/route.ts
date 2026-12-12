import { authRoleMeta } from "@/lib/authRoles";
import { recordAuthAuditEvent } from "@/lib/authAudit";
import {
  authenticateOperationsPassword,
  createOperationsSessionToken,
  isOperationsAuthConfigured,
  isTrustedOperationsRequestOrigin,
  operationsSessionCookie,
  operationsSessionMaxAge,
} from "@/lib/operationsAuth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isOperationsAuthConfigured()) {
    return Response.json(
      { error: "Login belum dikonfigurasi pada server." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!isTrustedOperationsRequestOrigin(request)) {
    return Response.json({ error: "Permintaan login tidak valid." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Data login tidak valid." }, { status: 400 });
  }

  const matchedRole =
    typeof body === "object" && body !== null && "password" in body
      ? authenticateOperationsPassword(body.password)
      : null;

  if (!matchedRole) {
    await recordAuthAuditEvent({
      request,
      eventType: "login_failed",
      role: null,
    });
    return Response.json(
      { error: "Password salah." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const token = createOperationsSessionToken(matchedRole);
  if (!token) {
    return Response.json(
      { error: "Login belum dikonfigurasi pada server." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  await recordAuthAuditEvent({
    request,
    eventType: "login_success",
    role: matchedRole,
  });

  const meta = authRoleMeta[matchedRole];
  const response = Response.json({
    success: true,
    role: matchedRole,
    label: meta.label,
    shortLabel: meta.shortLabel,
  });
  response.headers.append(
    "Set-Cookie",
    `${operationsSessionCookie}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${operationsSessionMaxAge}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
  );
  response.headers.set("Cache-Control", "no-store");
  return response;
}
