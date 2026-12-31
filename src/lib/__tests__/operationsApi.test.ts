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
  getOperationsEffectiveRoleFromRequest: () => mockCurrentRole,
  getOperationsReporterNameFromRequest: () =>
    getReporterNameForRole(mockCurrentRole),
  isOperationsAuthEnforced: () => false,
  isTrustedOperationsRequestOrigin: () => true,
}));

vi.mock("@/lib/operationsApiAccess", () => ({
  getOperationsApiUnavailableResponse: (
    _request: Request,
    options?: {
      allowedRoles?: readonly AuthRole[];
      allowPublicRead?: boolean;
      allowPublicWrite?: boolean;
    },
  ) => {
    if (options?.allowPublicRead || options?.allowPublicWrite) return null;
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

  it("registers a new employee with selected position (Teknisi) and gender", async () => {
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
            gender: "Laki-laki",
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
        body: JSON.stringify({
          name: "Budi Hartono",
          role: "Teknisi",
          gender: "Laki-laki",
        }),
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.success).toBe(true);
    expect(body.employee.role).toBe("Teknisi");
    expect(body.employee.gender).toBe("Laki-laki");
    expect(mockClientRelease).toHaveBeenCalledTimes(1);
  });

  it("updates employee name, position, and gender via PATCH and rejects invalid values", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          employee_id: "EMP-001",
          barcode: "PGA-0001",
          full_name: "Budi Hartono",
          role: "Staff Produksi",
          gender: "Perempuan",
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
        body: JSON.stringify({
          name: "Budi Hartono",
          role: "Staff Produksi",
          gender: "Perempuan",
        }),
      }),
      { params: Promise.resolve({ id: "EMP-001" }) },
    );
    const okBody = await okResponse.json();
    expect(okResponse.status).toBe(200);
    expect(okBody.employee.role).toBe("Staff Produksi");
    expect(okBody.employee.gender).toBe("Perempuan");

    const badResponse = await PATCH(
      new Request("http://localhost/api/operations/employees/EMP-001", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Budi Hartono", role: "   " }),
      }),
      { params: Promise.resolve({ id: "EMP-001" }) },
    );
    expect(badResponse.status).toBe(400);

    const badGenderResponse = await PATCH(
      new Request("http://localhost/api/operations/employees/EMP-001", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Budi Hartono",
          role: "Staff Produksi",
          gender: "Lainnya",
        }),
      }),
      { params: Promise.resolve({ id: "EMP-001" }) },
    );
    expect(badGenderResponse.status).toBe(400);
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

  it("supports independent per-account approval for admin_staff and manager before finalizing approved status", async () => {
    const { PATCH } = await import("@/app/api/operations/reports/[id]/route");
    const reportId = "44444444-4444-4444-8444-444444444444";
    const baseRow: OperationsReportRow = {
      id: reportId,
      report_number: "PRD-20261231-DUAL",
      report_name: "Laporan Harian Sagu",
      department: "Produksi",
      division_id: "production",
      report_type_slug: "sagu",
      production_type_id: "sagu",
      report_date: "2026-12-31",
      submitted_by: "SPV Produksi",
      status: "submitted",
      created_at: "2026-12-31T08:00:00.000Z",
      notes: null,
      payload: {},
    };

    // 1. Admin approves first -> status becomes under_review, approvals.admin set
    mockCurrentRole = "admin_staff";
    mockQuery.mockResolvedValueOnce({ rows: [baseRow] });
    mockQuery.mockImplementationOnce(async (_sql, params) => {
      const nextStatus = params[0] as OperationsReportRow["status"];
      const nextPayload = JSON.parse(String(params[3]));
      return {
        rows: [
          {
            ...baseRow,
            status: nextStatus,
            payload: nextPayload,
          },
        ],
      };
    });

    const adminRes = await PATCH(
      new Request(`http://localhost/api/operations/reports/${reportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: reportId }) },
    );
    expect(adminRes.status).toBe(200);
    const adminBody = (await adminRes.json()) as {
      report: {
        status: string;
        approvals?: { admin?: { approvedBy: string }; manager?: { approvedBy: string } };
      };
    };
    expect(adminBody.report.status).toBe("under_review");
    expect(adminBody.report.approvals?.admin?.approvedBy).toBe("Staff Admin");
    expect(adminBody.report.approvals?.manager).toBeUndefined();

    // 2. Admin tries to approve the same report again -> 409 Conflict
    const afterAdminRow: OperationsReportRow = {
      ...baseRow,
      status: "under_review",
      payload: {
        approvals: adminBody.report.approvals,
      },
    };
    mockQuery.mockResolvedValueOnce({ rows: [afterAdminRow] });
    const adminDuplicateRes = await PATCH(
      new Request(`http://localhost/api/operations/reports/${reportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: reportId }) },
    );
    expect(adminDuplicateRes.status).toBe(409);

    // 3. Manager approves the same report -> succeeds & finalizes status to approved with both approvals
    mockCurrentRole = "manager";
    mockQuery.mockResolvedValueOnce({ rows: [afterAdminRow] });
    mockQuery.mockImplementationOnce(async (_sql, params) => {
      const nextStatus = params[0] as OperationsReportRow["status"];
      const nextPayload = JSON.parse(String(params[3]));
      return {
        rows: [
          {
            ...afterAdminRow,
            status: nextStatus,
            payload: nextPayload,
          },
        ],
      };
    });

    const managerRes = await PATCH(
      new Request(`http://localhost/api/operations/reports/${reportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: reportId }) },
    );
    expect(managerRes.status).toBe(200);
    const managerBody = (await managerRes.json()) as {
      report: {
        status: string;
        approvals?: { admin?: { approvedBy: string }; manager?: { approvedBy: string } };
      };
    };
    expect(managerBody.report.status).toBe("approved");
    expect(managerBody.report.approvals?.admin?.approvedBy).toBe("Staff Admin");
    expect(managerBody.report.approvals?.manager?.approvedBy).toBe(
      "Owner / Manajer",
    );

    // 4. Roles outside admin_staff & manager (e.g. hrd, developer) cannot approve -> 403
    mockCurrentRole = "hrd";
    mockQuery.mockResolvedValueOnce({ rows: [baseRow] });
    const hrdRes = await PATCH(
      new Request(`http://localhost/api/operations/reports/${reportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: reportId }) },
    );
    expect(hrdRes.status).toBe(403);
  });

  it("preserves clean user notes while round-tripping legacy waste report approvals", async () => {
    const { attachLegacyApprovalsToNotes, extractLegacyApprovalsFromNotes } =
      await import("@/lib/reportApprovals");

    const encoded = attachLegacyApprovalsToNotes("Catatan barang bekas", {
      admin: {
        approvedAt: "2026-12-31T04:00:00.000Z",
        approvedBy: "Staff Admin",
      },
      manager: {
        approvedAt: "2026-12-31T04:10:00.000Z",
        approvedBy: "Owner / Manajer",
      },
    });
    expect(encoded).toContain("Catatan barang bekas");
    const decoded = extractLegacyApprovalsFromNotes(encoded);
    expect(decoded.notes).toBe("Catatan barang bekas");
    expect(decoded.approvals?.admin?.approvedBy).toBe("Staff Admin");
    expect(decoded.approvals?.manager?.approvedBy).toBe("Owner / Manajer");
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

describe("Internal staff chat API (/api/operations/chat)", () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockCurrentRole = "production_spv";
  });

  it("blocks unauthenticated public users from reading chat (401)", async () => {
    mockCurrentRole = null;
    const { GET } = await import("@/app/api/operations/chat/route");
    const response = await GET(
      new Request("http://localhost/api/operations/chat?channel=general"),
    );
    expect(response.status).toBe(401);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("returns messages and latestByChannel for authenticated staff and handles missing table gracefully", async () => {
    mockCurrentRole = "admin_staff";
    mockQuery
      .mockResolvedValueOnce({
        rows: [
          {
            id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            channel: "general",
            sender_role: "production_spv",
            sender_label: "SPV / Penanggung Jawab Produksi",
            message: "Laporan sagu hari ini sudah disubmit.",
            created_at: "2026-12-04T07:00:00.000Z",
          },
          {
            id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
            channel: "production",
            sender_role: "manager",
            sender_label: "Owner / Manajer",
            message: "Cek stok tapioka sore ini.",
            created_at: "2026-12-04T07:05:00.000Z",
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            channel: "general",
            sender_role: "production_spv",
            sender_label: "SPV / Penanggung Jawab Produksi",
            message: "Laporan sagu hari ini sudah disubmit.",
            created_at: "2026-12-04T07:00:00.000Z",
          },
        ],
      });

    const { GET } = await import("@/app/api/operations/chat/route");
    const okResponse = await GET(
      new Request("http://localhost/api/operations/chat?channel=general"),
    );
    const okBody = await okResponse.json();
    expect(okResponse.status).toBe(200);
    expect(okBody.messages).toHaveLength(1);
    expect(okBody.messages[0].senderRole).toBe("production_spv");
    expect(okBody.latestByChannel.production).toBe("2026-12-04T07:05:00.000Z");
    expect(okBody.latestMessageByChannel.production.message).toBe(
      "Cek stok tapioka sore ini.",
    );

    mockQuery.mockRejectedValueOnce({ code: "42P01" });
    const missingTableResponse = await GET(
      new Request("http://localhost/api/operations/chat?channel=general"),
    );
    const missingBody = await missingTableResponse.json();
    expect(missingTableResponse.status).toBe(503);
    expect(missingBody.migrationRequired).toBe(true);
  });

  it("derives sender identity from logged-in role on POST and validates channel/message", async () => {
    mockCurrentRole = "production_spv";
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          channel: "production",
          sender_role: "production_spv",
          sender_label: "SPV / Penanggung Jawab Produksi",
          message: "Mesin 2 perlu cek teknisi.",
          created_at: "2026-12-04T07:10:00.000Z",
        },
      ],
    });

    const { POST } = await import("@/app/api/operations/chat/route");
    const response = await POST(
      new Request("http://localhost/api/operations/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: "production",
          message: "Mesin 2 perlu cek teknisi.",
          senderRole: "manager",
        }),
      }),
    );
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body.message.senderRole).toBe("production_spv");
    expect(body.message.senderLabel).toBe("SPV / Penanggung Jawab Produksi");
    const params = mockQuery.mock.calls[0]?.[1] as unknown[];
    expect(params[1]).toBe("production_spv");

    const invalidChannel = await POST(
      new Request("http://localhost/api/operations/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: "unknown", message: "Halo" }),
      }),
    );
    expect(invalidChannel.status).toBe(400);
  });

  it("enforces delete permissions: blocks deleting other role messages for non-manager/dev, allows own role and manager", async () => {
    const { DELETE } = await import("@/app/api/operations/chat/[id]/route");
    const msgId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

    mockCurrentRole = "production_spv";
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: msgId, sender_role: "admin_staff" }],
    });
    const forbidden = await DELETE(
      new Request(`http://localhost/api/operations/chat/${msgId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: msgId }) },
    );
    expect(forbidden.status).toBe(403);

    mockCurrentRole = "manager";
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ id: msgId, sender_role: "admin_staff" }],
      })
      .mockResolvedValueOnce({ rows: [] });
    const managerOk = await DELETE(
      new Request(`http://localhost/api/operations/chat/${msgId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: msgId }) },
    );
    expect(managerOk.status).toBe(200);
  });
});

describe("Developer-only manual terminal attendance (POST /api/operations/attendance/manual)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentRole = "developer";
  });

  it("rejects non-developer roles and allows developer to insert terminal attendance with check-in/check-out", async () => {
    const { POST } = await import("@/app/api/operations/attendance/manual/route");
    const payload = {
      employeeId: "EMP-001",
      terminalId: "TERM-TAPIOKA-1KG-01",
      workDate: "2026-12-11",
      checkInAt: "2026-12-11T01:00:00.000Z",
      checkOutAt: "2026-12-11T10:00:00.000Z",
      attendanceRole: "production_staff",
      notes: "Input manual Dev",
    };

    for (const blockedRole of ["production_spv", "hrd", "manager", "admin_staff", "it"] as const) {
      mockCurrentRole = blockedRole;
      const res = await POST(
        new Request("http://localhost/api/operations/attendance/manual", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
      );
      expect(res.status).toBe(403);
    }

    mockCurrentRole = "developer";
    // 1. Blocked when employee has NO Absensi Awal on workDate
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ employee_id: "EMP-001", full_name: "Asrianti", role: "Staff Produksi" }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "TERM-TAPIOKA-1KG-01",
            division_id: "production",
            production_type_id: "tapioka-1kg",
            location: "Area Produksi Tapioka 1 kg",
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });

    const blockedNoMorning = await POST(
      new Request("http://localhost/api/operations/attendance/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    );
    expect(blockedNoMorning.status).toBe(400);
    const blockedJson = await blockedNoMorning.json();
    expect(blockedJson.error).toContain("Absensi Awal");

    // 2. Allowed once employee HAS open Absensi Awal on workDate (auto-closes AWAL on entry)
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ employee_id: "EMP-001", full_name: "Asrianti", role: "Staff Produksi" }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "TERM-TAPIOKA-1KG-01",
            division_id: "production",
            production_type_id: "tapioka-1kg",
            location: "Area Produksi Tapioka 1 kg",
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "att-awal-1",
            employee_id: "EMP-001",
            division_id: "operations",
            production_type_id: null,
            terminal_id: "TERM-GENERAL-01",
            attendance_role: null,
            attendance_status: "present",
            notes: null,
            work_date: "2026-12-11",
            scanned_at: "2026-12-11T00:00:00.000Z",
            check_in_at: "2026-12-11T00:00:00.000Z",
            check_out_at: null,
            work_duration_minutes: null,
            method: "manual",
            session_id: null,
            reviewed_at: null,
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "att-awal-1",
            employee_id: "EMP-001",
            division_id: "operations",
            production_type_id: null,
            terminal_id: "TERM-GENERAL-01",
            attendance_role: null,
            attendance_status: "present",
            notes: "Masuk lini TP-1K",
            work_date: "2026-12-11",
            scanned_at: "2026-12-11T00:00:00.000Z",
            check_in_at: "2026-12-11T00:00:00.000Z",
            check_out_at: "2026-12-11T01:00:00.000Z",
            work_duration_minutes: 60,
            method: "manual",
            session_id: null,
            reviewed_at: null,
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "att-dev-1",
            employee_id: "EMP-001",
            division_id: "production",
            production_type_id: "tapioka-1kg",
            terminal_id: "TERM-TAPIOKA-1KG-01",
            attendance_role: "production_staff",
            attendance_status: "present",
            notes: "Dari Absensi Awal · Input manual Dev",
            work_date: "2026-12-11",
            scanned_at: "2026-12-11T01:00:00.000Z",
            check_in_at: "2026-12-11T01:00:00.000Z",
            check_out_at: "2026-12-11T10:00:00.000Z",
            work_duration_minutes: 540,
            method: "manual",
            session_id: null,
            reviewed_at: null,
          },
        ],
      });

    const devOk = await POST(
      new Request("http://localhost/api/operations/attendance/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    );
    expect(devOk.status).toBe(200);
    const json = await devOk.json();
    expect(json.success).toBe(true);
    expect(json.record.method).toBe("manual");
    expect(json.record.terminalId).toBe("TERM-TAPIOKA-1KG-01");
    expect(json.record.workDurationMinutes).toBe(540);
  });

  it("blocks barcode production check-in when employee has not recorded Absensi Awal today", async () => {
    const { POST } = await import("@/app/api/operations/attendance/route");
    mockCurrentRole = "production_spv";

    mockQuery
      .mockResolvedValueOnce({
        rows: [
          {
            employee_id: "EMP-001",
            full_name: "Asrianti",
            role: "Staff Produksi",
            barcode: "PGA-EMP-001",
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "TERM-TAPIOKA-1KG-01",
            division_id: "production",
            production_type_id: "tapioka-1kg",
            location: "Area Produksi Tapioka 1 kg",
            is_active: true,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });

    const res = await POST(
      new Request("http://localhost/api/operations/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          barcode: "PGA-EMP-001",
          terminalId: "TERM-TAPIOKA-1KG-01",
          workDate: "2026-12-11",
          attendanceRole: "production_staff",
          attendanceType: "check_in",
        }),
      }),
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.error).toContain("Absensi Awal");
  });

  it("accepts a BioFinger 10-digit NFC card UID on public Absensi Awal (TERM-GENERAL-01)", async () => {
    mockCurrentRole = null; // Public unauthenticated Absensi Awal
    const { POST } = await import("@/app/api/operations/attendance/route");

    mockQuery
      // 1. operations_employees by barcode -> not found
      .mockResolvedValueOnce({ rows: [] })
      // 2. operations_attendance_terminals -> TERM-GENERAL-01
      .mockResolvedValueOnce({
        rows: [
          {
            id: "TERM-GENERAL-01",
            division_id: "operations",
            production_type_id: null,
            location: "Absensi Awal",
            is_active: true,
          },
        ],
      })
      // 3. nfc_cards join operations_employees -> active card linked to EMP-001
      .mockResolvedValueOnce({
        rows: [
          {
            card_id: "33333333-3333-4333-8333-333333333333",
            card_uid: "E7FCCD40",
            display_name: "Kartu NFC Asrianti",
            card_status: "active",
            card_employee_id: "EMP-001",
            employee_id: "EMP-001",
            full_name: "Asrianti",
            barcode: "PGA-EMP-001",
            role: "Staff Produksi",
            is_test_record: false,
            created_at: "2026-12-01T00:00:00.000Z",
          },
        ],
      })
      // 4. existing general attendance check -> none
      .mockResolvedValueOnce({ rows: [] })
      // 5. insert general attendance record
      .mockResolvedValueOnce({
        rows: [
          {
            id: "44444444-4444-4444-8444-444444444444",
            employee_id: "EMP-001",
            division_id: "operations",
            production_type_id: null,
            terminal_id: "TERM-GENERAL-01",
            attendance_role: null,
            attendance_status: "present",
            notes: null,
            session_id: "TERM-GENERAL-01:2026-12-21",
            work_date: "2026-12-21",
            scanned_at: "2026-12-21T00:00:00.000Z",
            check_in_at: "2026-12-21T00:00:00.000Z",
            check_out_at: null,
            work_duration_minutes: null,
            method: "barcode",
          },
        ],
      })
      // 6. insert nfc_card_events audit log
      .mockResolvedValueOnce({ rows: [] });

    const res = await POST(
      new Request("http://localhost/api/operations/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          barcode: "3892104512", // 10-digit BioFinger decimal -> E7FCCD40
          terminalId: "TERM-GENERAL-01",
          workDate: "2026-12-21",
          attendanceType: "check_in",
        }),
      }),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.scanSource).toBe("nfc");
    expect(json.message).toContain("Asrianti");
    expect(json.message).toContain("[Kartu NFC]");
    expect(json.record.employeeId).toBe("EMP-001");
  });

  it("rejects inactive/lost NFC cards with 403 and unassigned NFC cards with 400", async () => {
    mockCurrentRole = "production_spv";
    const { POST } = await import("@/app/api/operations/attendance/route");

    // Case 1: Lost card -> 403
    mockQuery
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "TERM-TAPIOKA-1KG-01",
            division_id: "production",
            production_type_id: "tapioka-1kg",
            location: "Area Produksi Tapioka 1 kg",
            is_active: true,
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            card_id: "55555555-5555-4555-8555-555555555555",
            card_uid: "00BC614E",
            display_name: "Kartu Hilang",
            card_status: "lost",
            card_employee_id: "EMP-001",
            employee_id: "EMP-001",
            full_name: "Asrianti",
            barcode: "PGA-EMP-001",
            role: "Staff Produksi",
            is_test_record: false,
            created_at: "2026-12-01T00:00:00.000Z",
          },
        ],
      });

    const lostRes = await POST(
      new Request("http://localhost/api/operations/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          barcode: "0012345678",
          terminalId: "TERM-TAPIOKA-1KG-01",
          workDate: "2026-12-21",
          attendanceRole: "packing",
          attendanceType: "check_in",
        }),
      }),
    );
    expect(lostRes.status).toBe(403);
    expect((await lostRes.json()).error).toContain("Hilang");

    // Case 2: Active card without employee association -> 400
    mockQuery
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "TERM-TAPIOKA-1KG-01",
            division_id: "production",
            production_type_id: "tapioka-1kg",
            location: "Area Produksi Tapioka 1 kg",
            is_active: true,
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            card_id: "66666666-6666-4666-8666-666666666666",
            card_uid: "00BC614E",
            display_name: "Kartu Kosong",
            card_status: "active",
            card_employee_id: null,
            employee_id: null,
            full_name: null,
            barcode: null,
            role: null,
            is_test_record: null,
            created_at: null,
          },
        ],
      });

    const unassignedRes = await POST(
      new Request("http://localhost/api/operations/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          barcode: "0012345678",
          terminalId: "TERM-TAPIOKA-1KG-01",
          workDate: "2026-12-21",
          attendanceRole: "packing",
          attendanceType: "check_in",
        }),
      }),
    );
    expect(unassignedRes.status).toBe(400);
    expect((await unassignedRes.json()).error).toContain("belum dihubungkan");
  });

  it("blocks Developer terminal manual attendance API with 403 in production mode", async () => {
    mockCurrentRole = "developer";
    const originalNodeEnv = process.env.NODE_ENV;
    const originalEnable = process.env.OPERATIONS_ENABLE_DEV_TOOLS;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    delete process.env.OPERATIONS_ENABLE_DEV_TOOLS;

    try {
      const { POST } = await import(
        "@/app/api/operations/attendance/manual/route"
      );
      const res = await POST(
        new Request("http://localhost/api/operations/attendance/manual", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            employeeId: "EMP-001",
            terminalId: "TERM-GENERAL-01",
            workDate: "2026-12-24",
            checkInAt: "2026-12-24T00:00:00.000Z",
          }),
        }),
      );
      expect(res.status).toBe(403);
      expect((await res.json()).error).toContain("mode Production");
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV =
        originalNodeEnv;
      if (originalEnable !== undefined) {
        process.env.OPERATIONS_ENABLE_DEV_TOOLS = originalEnable;
      } else {
        delete process.env.OPERATIONS_ENABLE_DEV_TOOLS;
      }
    }
  });

  it("re-opens Absensi Awal when deleting an active production position so the employee is not marked checked out", async () => {
    mockCurrentRole = "production_spv";
    const { DELETE } = await import(
      "@/app/api/operations/attendance/[id]/route"
    );

    const wrongPosId = "11111111-1111-4111-8111-111111111111";
    const awalId = "22222222-2222-4222-8222-222222222222";

    mockQuery
      // 1. select * target row (active TP-1K position)
      .mockResolvedValueOnce({
        rows: [
          {
            id: wrongPosId,
            employee_id: "EMP-001",
            division_id: "production",
            production_type_id: "tapioka-1kg",
            terminal_id: "TERM-TAPIOKA-1KG-01",
            attendance_role: "packing",
            attendance_status: "present",
            notes: "Dari Absensi Awal",
            session_id: "TERM-TAPIOKA-1KG-01:2026-12-24",
            work_date: "2026-12-24",
            scanned_at: "2026-12-24T00:05:00.000Z",
            check_in_at: "2026-12-24T00:05:00.000Z",
            check_out_at: null,
            work_duration_minutes: null,
            method: "barcode",
            reviewed_at: null,
          },
        ],
      })
      // 2. locked payroll periods check -> none
      .mockResolvedValueOnce({ rows: [] })
      // 3. delete unlocked payroll_daily_entries
      .mockResolvedValueOnce({ rows: [] })
      // 4. nullify unlocked payroll_piecework_participants
      .mockResolvedValueOnce({ rows: [] })
      // 5. delete attendance row
      .mockResolvedValueOnce({ rows: [{ id: wrongPosId }] })
      // 6. remaining rows on same work_date -> only closed AWAL
      .mockResolvedValueOnce({
        rows: [
          {
            id: awalId,
            employee_id: "EMP-001",
            division_id: "operations",
            production_type_id: null,
            terminal_id: "TERM-GENERAL-01",
            attendance_role: null,
            attendance_status: "present",
            notes: "Masuk lini TP-1K",
            session_id: "TERM-GENERAL-01:2026-12-24",
            work_date: "2026-12-24",
            scanned_at: "2026-12-23T23:40:00.000Z",
            check_in_at: "2026-12-23T23:40:00.000Z",
            check_out_at: "2026-12-24T00:05:00.000Z",
            work_duration_minutes: 5,
            method: "barcode",
            reviewed_at: null,
          },
        ],
      })
      // 7. update AWAL -> re-opened (check_out_at = null, notes = null)
      .mockResolvedValueOnce({
        rows: [
          {
            id: awalId,
            employee_id: "EMP-001",
            division_id: "operations",
            production_type_id: null,
            terminal_id: "TERM-GENERAL-01",
            attendance_role: null,
            attendance_status: "present",
            notes: null,
            session_id: "TERM-GENERAL-01:2026-12-24",
            work_date: "2026-12-24",
            scanned_at: "2026-12-23T23:40:00.000Z",
            check_in_at: "2026-12-23T23:40:00.000Z",
            check_out_at: null,
            work_duration_minutes: null,
            method: "barcode",
            reviewed_at: null,
          },
        ],
      });

    const res = await DELETE(
      new Request(`http://localhost/api/operations/attendance/${wrongPosId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: wrongPosId }) },
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.reopenedRecord).toBeDefined();
    expect(json.reopenedRecord.id).toBe(awalId);
    expect(json.reopenedRecord.checkOutAt).toBeUndefined();
    expect(json.reopenedRecord.notes).toBeUndefined();

    // Verify SQL update cleared check_out_at & stripped "Masuk lini TP-1K"
    const reopenCall = mockQuery.mock.calls[6];
    expect(String(reopenCall[0])).toContain("check_out_at = null");
    expect(reopenCall[1]).toEqual([awalId, null]);
  });

  it("re-opens the previous work line (preserving machine notes) when deleting an active transfer record", async () => {
    mockCurrentRole = "production_spv";
    const { DELETE } = await import(
      "@/app/api/operations/attendance/[id]/route"
    );

    const wrongTransferId = "33333333-3333-4333-8333-333333333333";
    const prevLineId = "44444444-4444-4444-8444-444444444444";

    mockQuery
      .mockResolvedValueOnce({
        rows: [
          {
            id: wrongTransferId,
            employee_id: "EMP-001",
            division_id: "production",
            production_type_id: "sagu",
            terminal_id: "TERM-SAGU-01",
            attendance_role: "packing",
            attendance_status: "present",
            notes: "Pindah dari TP-1K",
            session_id: "TERM-SAGU-01:2026-12-24",
            work_date: "2026-12-24",
            scanned_at: "2026-12-24T02:30:00.000Z",
            check_in_at: "2026-12-24T02:30:00.000Z",
            check_out_at: null,
            work_duration_minutes: null,
            method: "barcode",
            reviewed_at: null,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: wrongTransferId }] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: prevLineId,
            employee_id: "EMP-001",
            division_id: "production",
            production_type_id: "tapioka-1kg",
            terminal_id: "TERM-TAPIOKA-1KG-01",
            attendance_role: "packing",
            attendance_status: "present",
            notes: "Dari Absensi Awal · Mesin: MJ1 · Pindah ke SG",
            session_id: "TERM-TAPIOKA-1KG-01:2026-12-24",
            work_date: "2026-12-24",
            scanned_at: "2026-12-24T00:05:00.000Z",
            check_in_at: "2026-12-24T00:05:00.000Z",
            check_out_at: "2026-12-24T02:30:00.000Z",
            work_duration_minutes: 145,
            method: "barcode",
            reviewed_at: null,
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: prevLineId,
            employee_id: "EMP-001",
            division_id: "production",
            production_type_id: "tapioka-1kg",
            terminal_id: "TERM-TAPIOKA-1KG-01",
            attendance_role: "packing",
            attendance_status: "present",
            notes: "Dari Absensi Awal · Mesin: MJ1",
            session_id: "TERM-TAPIOKA-1KG-01:2026-12-24",
            work_date: "2026-12-24",
            scanned_at: "2026-12-24T00:05:00.000Z",
            check_in_at: "2026-12-24T00:05:00.000Z",
            check_out_at: null,
            work_duration_minutes: null,
            method: "barcode",
            reviewed_at: null,
          },
        ],
      });

    const res = await DELETE(
      new Request(
        `http://localhost/api/operations/attendance/${wrongTransferId}`,
        { method: "DELETE" },
      ),
      { params: Promise.resolve({ id: wrongTransferId }) },
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.reopenedRecord.id).toBe(prevLineId);
    expect(json.reopenedRecord.notes).toBe("Dari Absensi Awal · Mesin: MJ1");

    const reopenCall = mockQuery.mock.calls[6];
    expect(reopenCall[1]).toEqual([
      prevLineId,
      "Dari Absensi Awal · Mesin: MJ1",
    ]);
  });
});
