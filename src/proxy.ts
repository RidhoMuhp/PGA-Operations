import { NextResponse, type NextRequest } from "next/server";
import { canRoleAccessPath, isPublicPagePath } from "@/lib/authRoles";
import { isDevManualToolsEnabled } from "@/lib/devToolsAccess";
import {
  isOperationsAuthConfigured,
  isOperationsAuthEnforced,
  operationsSessionCookie,
  parseOperationsSessionToken,
} from "@/lib/operationsAuth";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Disable Developer manual payroll sandbox completely in Production mode
  if (
    (pathname === "/payroll/manual-test" ||
      pathname.startsWith("/payroll/manual-test/")) &&
    !isDevManualToolsEnabled()
  ) {
    return NextResponse.redirect(new URL("/payroll", request.url));
  }

  if (!isOperationsAuthEnforced()) return NextResponse.next();

  // Public pages (/ , /home, /dashboard, /login, /terminals/TERM-GENERAL-01)
  // Still enforce role restrictions if a logged-in user (e.g. admin_staff) opens a restricted terminal.
  if (isPublicPagePath(pathname)) {
    const publicToken = request.cookies.get(operationsSessionCookie)?.value;
    const publicSession = parseOperationsSessionToken(publicToken);
    if (publicSession && !canRoleAccessPath(publicSession.role, pathname)) {
      const forbiddenUrl = new URL("/home", request.url);
      return NextResponse.redirect(forbiddenUrl);
    }
    return NextResponse.next();
  }
  if (pathname === "/api/operations" && request.method === "GET") {
    return NextResponse.next();
  }
  // Public Absensi Awal (TERM-GENERAL-01) scan is validated per-terminal inside the API route handler
  if (pathname === "/api/operations/attendance" && request.method === "POST") {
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
    const forbiddenUrl = new URL("/home", request.url);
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
