import { NextResponse, type NextRequest } from "next/server";
import { canRoleAccessPath, isPublicPagePath } from "@/lib/authRoles";
import {
  isOperationsAuthConfigured,
  isOperationsAuthEnforced,
  operationsSessionCookie,
  parseOperationsSessionToken,
} from "@/lib/operationsAuth";

export function proxy(request: NextRequest) {
  if (!isOperationsAuthEnforced()) return NextResponse.next();

  const { pathname, search } = request.nextUrl;

  // Dashboard (/ and /dashboard) and read-only operations feed (GET /api/operations)
  // are publicly accessible without login.
  if (isPublicPagePath(pathname)) {
    return NextResponse.next();
  }
  if (pathname === "/api/operations" && request.method === "GET") {
    return NextResponse.next();
  }

  if (!isOperationsAuthConfigured()) {
    if (pathname.startsWith("/api/")) {
      return Response.json(
        { error: "Autentikasi belum dikonfigurasi pada server." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    const setupUrl = new URL("/login?setup=required", request.url);
    return NextResponse.redirect(setupUrl);
  }

  const token = request.cookies.get(operationsSessionCookie)?.value;
  const session = parseOperationsSessionToken(token);

  if (!session) {
    if (pathname.startsWith("/api/")) {
      return Response.json(
        { error: "Autentikasi diperlukan." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  if (!canRoleAccessPath(session.role, pathname)) {
    const forbiddenUrl = new URL("/dashboard", request.url);
    forbiddenUrl.searchParams.set("forbidden", "1");
    return NextResponse.redirect(forbiddenUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icons/|login|api/auth/login|api/auth/logout|api/auth/session|api/health).*)",
  ],
};
