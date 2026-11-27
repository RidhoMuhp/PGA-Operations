import {
  createOperationsSessionToken,
  isOperationsAuthConfigured,
  isTrustedOperationsRequestOrigin,
  operationsSessionCookie,
  operationsSessionMaxAge,
  verifyOperationsPassword,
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

  if (
    typeof body !== "object" ||
    body === null ||
    !("password" in body) ||
    !verifyOperationsPassword(body.password)
  ) {
    return Response.json(
      { error: "Password salah." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const token = createOperationsSessionToken();
  if (!token) {
    return Response.json(
      { error: "Login belum dikonfigurasi pada server." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const response = Response.json({ success: true });
  response.headers.append(
    "Set-Cookie",
    `${operationsSessionCookie}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${operationsSessionMaxAge}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
  );
  response.headers.set("Cache-Control", "no-store");
  return response;
}
