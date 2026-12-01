import { NextResponse, type NextRequest } from "next/server";
import {
  isOperationsAuthConfigured,
  isValidOperationsSessionToken,
  operationsSessionCookie,
} from "@/lib/operationsAuth";

export function proxy(request: NextRequest) {
  if (process.env.NODE_ENV !== "production") return NextResponse.next();

  if (!isOperationsAuthConfigured()) {
    if (request.nextUrl.pathname.startsWith("/api/")) {
      return Response.json(
        { error: "Autentikasi belum dikonfigurasi pada server." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    const setupUrl = new URL("/login?setup=required", request.url);
    return NextResponse.redirect(setupUrl);
  }

  const token = request.cookies.get(operationsSessionCookie)?.value;
  if (isValidOperationsSessionToken(token)) return NextResponse.next();

  if (request.nextUrl.pathname.startsWith("/api/")) {
    return Response.json(
      { error: "Autentikasi diperlukan." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set(
    "next",
    `${request.nextUrl.pathname}${request.nextUrl.search}`,
  );
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|login|api/auth/login|api/auth/logout|api/health).*)",
  ],
};
