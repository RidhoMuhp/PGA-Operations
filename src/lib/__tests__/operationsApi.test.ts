import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OperationsReportRow } from "@/lib/postgres/database.types";
import type { AuthRole } from "@/lib/authRoles";

const mockQuery = vi.fn();
const mockClientQuery = vi.fn();
const mockClientRelease = vi.fn();
const mockListWasteReports = vi.fn();
let mockCurrentRole: AuthRole | null = "developer";

vi.mock("@/lib/operationsApiAccess", () => ({
  getOperationsApiUnavailableResponse: (
    _request: Request,
    options?: { allowedRoles?: readonly AuthRole[]; allowPublicRead?: boolean },
  ) => {
    if (options?.allowPublicRead) return null;
    if (!mockCurrentRole) {
      return Response.json({ error: "Autentikasi diperlukan." }, { status: 401 });
    }
    if (options?.allowedRoles && !options.allowedRoles.includes(mockCurrentRole)) {
      return Response.json(
        { error: "Level akun Anda tidak memiliki izin untuk aksi ini." },
        { status: 403 },
      );
    }
    return null;
  },
}));

vi.mock("@/lib/postgres/db", () => ({
  query: (...args: unknown[]) => mockQuery(...args),
  getDatabasePool: () => ({
    connect: async () => ({
      query: (...args: unknown[]) => mockClientQuery(...args),
      release: () => mockClientRelease(),
    }),
  }),
  isPostgresErrorCode: (error: unknown, code: string) =>
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === code,
}));

vi.mock("@/lib/wasteReports", () => ({
  listWasteReports: (...args: unknown[]) => mockListWasteReports(...args),
}));

describe("GET /api/operations row isolation", () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockListWasteReports.mockReset();
  });

  it("skips a single corrupt report payload instead of failing the entire /api/operations endpoint", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const validRow: OperationsReportRow = {
      id: "11111111-1111-4111-8111-111111111111",
      report_number: "PRD-20261130-VALID001",
      report_name: "Laporan Harian Valid",
      department: "Produksi",
      division_id: "production",
      report_type_slug: null,
      production_type_id: "sagu",
      report_date: "2026-11-30",
      submitted_by: "Siti Rahmawati",
      status: "submitted",
      created_at: "2026-11-30T01:00:00.000Z",
      notes: null,
      payload: {},
    };

    const corruptRow: OperationsReportRow = {
      ...validRow,
      id: "22222222-2222-4222-8222-222222222222",
      report_number: "PRD-20261130-CORRUPT1",
      report_name: "Laporan Payload Rusak",
      payload: { saguProduction: { broken: true } },
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [validRow, corruptRow] });
    mockListWasteReports.mockResolvedValueOnce({ reports: [] });

    const { GET } = await import("@/app/api/operations/route");
    const response = await GET(new Request("http://localhost/api/operations"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reports).toHaveLength(1);
    expect(body.reports[0].reportNumber).toBe("PRD-20261130-VALID001");
    expect(errorSpy).toHaveBeenCalledWith(
      "Skipping operations report row with invalid payload",
      expect.objectContaining({
        id: "22222222-2222-4222-8222-222222222222",
        reportNumber: "PRD-20261130-CORRUPT1",
      }),
    );

    errorSpy.mockRestore();
  });
});

describe("GET /api/health", () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it("returns 200 with connected status when PostgreSQL responds", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ ok: 1 }] });

    const { GET } = await import("@/app/api/health/route");
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.database).toBe("connected");
    expect(typeof body.timestamp).toBe("string");
  });

  it("returns 503 without leaking internal error details when PostgreSQL fails", async () => {
    mockQuery.mockRejectedValueOnce(
      new Error("password authentication failed for user secret_user"),
    );

    const { GET } = await import("@/app/api/health/route");
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.status).toBe("degraded");
    expect(body.database).toBe("error");
    expect(JSON.stringify(body)).not.toContain("secret_user");
    expect(JSON.stringify(body)).not.toContain("password");
  });
});

describe("DELETE /api/operations/employees/[id]", () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockClientQuery.mockReset();
    mockClientRelease.mockReset();
    mockCurrentRole = "developer";
  });

  async function callDeleteEmployee(id: string) {
    const { DELETE } = await import("@/app/api/operations/employees/[id]/route");
    return DELETE(
      new Request(`http://localhost/api/operations/employees/${id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id }) },
    );
  }

  it.each<AuthRole>(["admin_staff", "manager", "developer"])(
    "allows %s to delete production staff even when attendance history exists",
    async (role) => {
      mockCurrentRole = role;
      mockClientQuery
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({
          rows: [
            {
              employee_id: "EMP-001",
              full_name: "Siti Rahmawati",
              role: "Operator Produksi",
            },
          ],
        }) // SELECT FOR UPDATE
        .mockResolvedValueOnce({
          rows: [{ id: "att-1" }, { id: "att-2" }],
        }) // DELETE attendance records
        .mockResolvedValueOnce({ rows: [{ employee_id: "EMP-001" }] }) // DELETE employee
        .mockResolvedValueOnce({ rows: [] }); // COMMIT

      const response = await callDeleteEmployee("EMP-001");
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toEqual({ success: true, deletedAttendanceCount: 2 });
      expect(mockClientRelease).toHaveBeenCalledTimes(1);
    },
  );

  it("rejects production_spv from deleting employees with 403", async () => {
    mockCurrentRole = "production_spv";

    const response = await callDeleteEmployee("EMP-001");
    expect(response.status).toBe(403);
    expect(mockClientQuery).not.toHaveBeenCalled();
  });

  it("blocks deleting warehouse/cleaning staff when attendance history exists (409)", async () => {
    mockCurrentRole = "admin_staff";
    mockClientQuery
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({
        rows: [
          {
            employee_id: "EMP-006",
            full_name: "Rina Marlina",
            role: "Petugas Gudang",
          },
        ],
      }) // SELECT FOR UPDATE
      .mockRejectedValueOnce({ code: "23503" }) // FK violation on DELETE employee
      .mockResolvedValueOnce({ rows: [] }); // ROLLBACK

    const response = await callDeleteEmployee("EMP-006");
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toContain("Gudang/Kebersihan");
    expect(mockClientRelease).toHaveBeenCalledTimes(1);
  });
});

describe("PATCH /api/operations/reports/[id] CRUD validation", () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockCurrentRole = "admin_staff";
  });

  it("returns 400 instead of 503 when approval action receives a non-UUID report ID", async () => {
    const { PATCH } = await import("@/app/api/operations/reports/[id]/route");
    const response = await PATCH(
      new Request("http://localhost/api/operations/reports/not-a-uuid", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: "not-a-uuid" }) },
    );

    expect(response.status).toBe(400);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});
