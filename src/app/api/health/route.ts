import { query } from "@/lib/postgres/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Lightweight, read-only health check for deployment verification.
 * Confirms both the Next.js server and PostgreSQL connectivity without
 * mutating data or exposing internal configuration, credentials, or error details.
 */
export async function GET() {
  const timestamp = new Date().toISOString();

  try {
    await query<{ ok: number }>("select 1 as ok");
    return Response.json(
      {
        status: "ok",
        database: "connected",
        timestamp,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch {
    return Response.json(
      {
        status: "degraded",
        database: "error",
        timestamp,
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
