import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extractClientIp, parseDeviceLabel } from "@/lib/authAudit";
import {
  createOperationsSessionToken,
  operationsSessionCookie,
} from "@/lib/operationsAuth";

const mockQuery = vi.fn();

vi.mock("@/lib/postgres/db", () => ({
  query: (...args: unknown[]) => mockQuery(...args),
  isPostgresErrorCode: (error: unknown, code: string) =>
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === code,
}));

const VALID_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";

describe("authAudit helpers & login/logout/audit-logs routes", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    mockQuery.mockReset();
    process.env.OPERATIONS_PASSWORD_DEV = "dev-password-2026";
    process.env.OPERATIONS_PASSWORD_MANAGER = "mgr-password-2026";
    process.env.OPERATIONS_PASSWORD_ADMIN = "adm-password-2026";
    process.env.OPERATIONS_PASSWORD_SPV = "spv-password-2026";
    process.env.OPERATIONS_PASSWORD_IT = "it-password-2026";
    process.env.OPERATIONS_AUTH_SECRET = VALID_SECRET;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("parses OS & browser cleanly from User-Agent and extracts client IP from proxy headers", () => {
    expect(
      parseDeviceLabel(
        "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36",
      ),
    ).toBe("Android · Chrome");
    expect(
      parseDeviceLabel(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("iPhone · Safari");
    expect(
      parseDeviceLabel(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0",
      ),
    ).toBe("Windows · Edge");
    expect(parseDeviceLabel("")).toBe("Perangkat tidak diketahui");

    const reqCf = new Request("http://localhost/api/auth/login", {
      headers: { "cf-connecting-ip": "103.10.20.30" },
    });
    expect(extractClientIp(reqCf)).toBe("103.10.20.30");

    const reqXff = new Request("http://localhost/api/auth/login", {
      headers: { "x-forwarded-for": "192.168.1.50, 10.0.0.1" },
    });
    expect(extractClientIp(reqXff)).toBe("192.168.1.50");
  });

  it("records login_success and login_failed without storing passwords, and stays non-blocking if DB fails", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { POST } = await import("@/app/api/auth/login/route");

    // 1. Successful login records audit log with role & device, never password
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const okRes = await POST(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "http://localhost",
          "sec-fetch-site": "same-origin",
          "user-agent":
            "Mozilla/5.0 (Linux; Android 14) Chrome/125.0.0.0 Mobile Safari/537.36",
          "x-forwarded-for": "192.168.10.12",
        },
        body: JSON.stringify({ password: "spv-password-2026" }),
      }),
    );
    expect(okRes.status).toBe(200);
    expect(mockQuery).toHaveBeenCalledTimes(1);
    const okParams = mockQuery.mock.calls[0]?.[1] as unknown[];
    expect(okParams[0]).toBe("login_success");
    expect(okParams[1]).toBe("production_spv");
    expect(okParams[3]).toBe("192.168.10.12");
    expect(okParams[4]).toBe("Android · Chrome");
    expect(JSON.stringify(okParams)).not.toContain("spv-password-2026");

    // 2. Failed login records login_failed with null role, never submitted password
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const failRes = await POST(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "http://localhost",
          "sec-fetch-site": "same-origin",
        },
        body: JSON.stringify({ password: "wrong-secret-attempt" }),
      }),
    );
    expect(failRes.status).toBe(401);
    const failParams = mockQuery.mock.calls[1]?.[1] as unknown[];
    expect(failParams[0]).toBe("login_failed");
    expect(failParams[1]).toBeNull();
    expect(JSON.stringify(failParams)).not.toContain("wrong-secret-attempt");

    // 3. Login STILL succeeds even if audit table is not migrated yet (42P01)
    mockQuery.mockRejectedValueOnce({ code: "42P01" });
    const nonBlockingRes = await POST(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "http://localhost",
          "sec-fetch-site": "same-origin",
        },
        body: JSON.stringify({ password: "it-password-2026" }),
      }),
    );
    expect(nonBlockingRes.status).toBe(200);
    const nonBlockingBody = await nonBlockingRes.json();
    expect(nonBlockingBody.role).toBe("it");

    warnSpy.mockRestore();
  });

  it("enforces strict RBAC on GET /api/auth/audit-logs (401 public, 403 SPV/Admin, 200 Dev/Manager/IT) and handles missing table", async () => {
    const { GET } = await import("@/app/api/auth/audit-logs/route");

    const unauth = await GET(new Request("http://localhost/api/auth/audit-logs"));
    expect(unauth.status).toBe(401);

    const spvToken = createOperationsSessionToken("production_spv")!;
    const adminToken = createOperationsSessionToken("admin_staff")!;
    const itToken = createOperationsSessionToken("it")!;

    const spvRes = await GET(
      new Request("http://localhost/api/auth/audit-logs", {
        headers: { cookie: `${operationsSessionCookie}=${spvToken}` },
      }),
    );
    expect(spvRes.status).toBe(403);

    const adminRes = await GET(
      new Request("http://localhost/api/auth/audit-logs", {
        headers: { cookie: `${operationsSessionCookie}=${adminToken}` },
      }),
    );
    expect(adminRes.status).toBe(403);

    mockQuery
      .mockResolvedValueOnce({
        rows: [
          {
            id: "11111111-1111-4111-8111-111111111111",
            event_type: "login_success",
            role: "production_spv",
            role_label: "SPV / Penanggung Jawab Produksi",
            ip_address: "192.168.10.12",
            device_label: "Android · Chrome",
            created_at: "2026-12-11T03:00:00.000Z",
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            today_total: 3,
            today_success: 2,
            today_failed: 1,
            today_logout: 0,
          },
        ],
      });

    const itRes = await GET(
      new Request("http://localhost/api/auth/audit-logs?eventType=login_success", {
        headers: { cookie: `${operationsSessionCookie}=${itToken}` },
      }),
    );
    expect(itRes.status).toBe(200);
    const itBody = await itRes.json();
    expect(itBody.logs).toHaveLength(1);
    expect(itBody.logs[0].deviceLabel).toBe("Android · Chrome");
    expect(itBody.summary.todaySuccess).toBe(2);

    // Missing table returns 503 with migrationRequired=true
    mockQuery.mockRejectedValueOnce({ code: "42P01" });
    const missingRes = await GET(
      new Request("http://localhost/api/auth/audit-logs", {
        headers: { cookie: `${operationsSessionCookie}=${itToken}` },
      }),
    );
    expect(missingRes.status).toBe(503);
    const missingBody = await missingRes.json();
    expect(missingBody.migrationRequired).toBe(true);
  });
});
