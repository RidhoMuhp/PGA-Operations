import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OperationsReportRow } from "@/lib/postgres/database.types";

const mockQuery = vi.fn();
const mockListWasteReports = vi.fn();

vi.mock("@/lib/operationsApiAccess", () => ({
  getOperationsApiUnavailableResponse: () => null,
}));

vi.mock("@/lib/postgres/db", () => ({
  query: (...args: unknown[]) => mockQuery(...args),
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
