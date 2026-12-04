import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OperationsReportRow } from "@/lib/postgres/database.types";
import { getReporterNameForRole, type AuthRole } from "@/lib/authRoles";

const mockQuery = vi.fn();
const mockClientQuery = vi.fn();
const mockClientRelease = vi.fn();
const mockListWasteReports = vi.fn();
const mockGetWasteReport = vi.fn();
let mockCurrentRole: AuthRole | null = "developer";

vi.mock("@/lib/operationsAuth", () => ({
  getOperationsReporterNameFromRequest: () =>
    getReporterNameForRole(mockCurrentRole),
}));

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
  getWasteReport: (...args: unknown[]) => mockGetWasteReport(...args),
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
    "allows %s to delete any employee (including production/cleaning/warehouse) with attendance history",
    async (role) => {
      mockCurrentRole = role;
      mockClientQuery
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({ rows: [{ employee_id: "EMP-007" }] }) // SELECT FOR UPDATE
        .mockResolvedValueOnce({
          rows: [{ id: "att-1" }, { id: "att-2" }],
        }) // DELETE attendance records
        .mockResolvedValueOnce({ rows: [{ employee_id: "EMP-007" }] }) // DELETE employee
        .mockResolvedValueOnce({ rows: [] }); // COMMIT

      const response = await callDeleteEmployee("EMP-007");
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toEqual({ success: true, deletedAttendanceCount: 2 });
      expect(mockClientRelease).toHaveBeenCalledTimes(1);
    },
  );

  it("rejects production_spv from deleting employees with 403", async () => {
    mockCurrentRole = "production_spv";

    const response = await callDeleteEmployee("EMP-007");
    expect(response.status).toBe(403);
    expect(mockClientQuery).not.toHaveBeenCalled();
  });

  it("returns 404 and rolls back cleanly when employee does not exist", async () => {
    mockCurrentRole = "admin_staff";
    mockClientQuery
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [] }) // SELECT FOR UPDATE -> not found
      .mockResolvedValueOnce({ rows: [] }); // ROLLBACK

    const response = await callDeleteEmployee("EMP-999");
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body.error).toContain("tidak ditemukan");
    expect(mockClientRelease).toHaveBeenCalledTimes(1);
  });
});

describe("POST & PATCH /api/operations/employees position/role support", () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockClientQuery.mockReset();
    mockClientRelease.mockReset();
    mockCurrentRole = "admin_staff";
  });

  it("registers a new employee with selected position (Teknisi)", async () => {
    mockClientQuery
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [] }) // advisory lock
      .mockResolvedValueOnce({ rows: [] }) // existing employees
      .mockResolvedValueOnce({
        rows: [
          {
            employee_id: "EMP-001",
            barcode: "PGA-0001",
            full_name: "Budi Hartono",
            role: "Teknisi",
            is_test_record: false,
            created_at: "2026-12-04T00:00:00.000Z",
          },
        ],
      }) // INSERT
      .mockResolvedValueOnce({ rows: [] }); // COMMIT

    const { POST } = await import("@/app/api/operations/employees/route");
    const response = await POST(
      new Request("http://localhost/api/operations/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Budi Hartono", role: "Teknisi" }),
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.success).toBe(true);
    expect(body.employee.role).toBe("Teknisi");
    expect(mockClientRelease).toHaveBeenCalledTimes(1);
  });

  it("updates employee name and position via PATCH and rejects empty role", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          employee_id: "EMP-001",
          barcode: "PGA-0001",
          full_name: "Budi Hartono",
          role: "Staff Produksi",
          is_test_record: false,
          created_at: "2026-12-04T00:00:00.000Z",
        },
      ],
    });

    const { PATCH } = await import("@/app/api/operations/employees/[id]/route");
    const okResponse = await PATCH(
      new Request("http://localhost/api/operations/employees/EMP-001", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Budi Hartono", role: "Staff Produksi" }),
      }),
      { params: Promise.resolve({ id: "EMP-001" }) },
    );
    const okBody = await okResponse.json();
    expect(okResponse.status).toBe(200);
    expect(okBody.employee.role).toBe("Staff Produksi");

    const badResponse = await PATCH(
      new Request("http://localhost/api/operations/employees/EMP-001", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Budi Hartono", role: "   " }),
      }),
      { params: Promise.resolve({ id: "EMP-001" }) },
    );
    expect(badResponse.status).toBe(400);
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

describe("Account-based submittedBy derivation on report creation", () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockGetWasteReport.mockReset();
  });

  it("derives submittedBy from logged-in account on POST /api/operations/reports even if client sends another name", async () => {
    mockCurrentRole = "production_spv";
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: "33333333-3333-4333-8333-333333333333",
          report_number: "PRD-20261204-ABCD1234",
          report_name: "Laporan Harian Maizena",
          department: "Produksi",
          division_id: "production",
          report_type_slug: "maizena",
          production_type_id: "maizena",
          report_date: "2026-12-04",
          submitted_by: "SPV / Penanggung Jawab Produksi",
          status: "submitted",
          created_at: "2026-12-04T05:00:00.000Z",
          notes: null,
          payload: {},
        },
      ],
    });

    const { POST } = await import("@/app/api/operations/reports/route");
    const response = await POST(
      new Request("http://localhost/api/operations/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportName: "Laporan Harian Maizena",
          department: "Produksi",
          divisionId: "production",
          reportTypeSlug: "maizena",
          productionTypeId: "maizena",
          reportDate: "2026-12-04",
          submittedBy: "Spoofed Name",
          status: "submitted",
        }),
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.report.submittedBy).toBe("SPV / Penanggung Jawab Produksi");
    const sqlParams = mockQuery.mock.calls[0]?.[1] as unknown[];
    expect(sqlParams[7]).toBe("SPV / Penanggung Jawab Produksi");
  });

  it("derives submittedBy from logged-in account on POST /api/operations/waste-reports without employee ID", async () => {
    mockCurrentRole = "manager";
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 42 }] });
    mockGetWasteReport.mockResolvedValueOnce({
      report: {
        id: "legacy-waste-42",
        reportNumber: "OPS-20261204-0042",
        reportName: "Laporan Harian Plastik/Kardus Bekas",
        department: "Operasional",
        divisionId: "operations",
        reportTypeSlug: "laporan-plastik-kardus-bekas",
        reportDate: "2026-12-04",
        submittedBy: "Owner / Manajer",
        status: "submitted",
        createdAt: "2026-12-04T05:00:00.000Z",
        materials: [{ itemName: "Kardus bekas", quantity: 10, quantityUnit: "kg" }],
      },
    });

    const { POST } = await import("@/app/api/operations/waste-reports/route");
    const response = await POST(
      new Request("http://localhost/api/operations/waste-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportDate: "2026-12-04",
          department: "Operasional",
          status: "submitted",
          notes: "",
          materials: [{ itemName: "Kardus bekas", quantity: 10, quantityUnit: "kg" }],
        }),
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.report.submittedBy).toBe("Owner / Manajer");
    const sqlParams = mockQuery.mock.calls[0]?.[1] as unknown[];
    expect(sqlParams[1]).toBe("Owner / Manajer");
  });
});
