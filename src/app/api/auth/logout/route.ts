import {
  isTrustedOperationsRequestOrigin,
  operationsSessionCookie,
} from "@/lib/operationsAuth";

export async function POST(request: Request) {
  if (!isTrustedOperationsRequestOrigin(request)) {
    return Response.json({ error: "Permintaan logout tidak valid." }, { status: 403 });
  }

  return new Response(null, {
    status: 204,
    headers: {
      "Cache-Control": "no-store",
      "Set-Cookie": `${operationsSessionCookie}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
    },
  });
}
