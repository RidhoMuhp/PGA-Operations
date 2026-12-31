import ExcelJS from "exceljs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildCsvBuffer } from "@/lib/export/csv-export";
import {
  EXPORT_COMPANY_NAME,
  EXPORT_MODULE_IDS,
  type ExportWorkbookPayload,
} from "@/lib/export/export-config";
import { buildExcelBuffer } from "@/lib/export/excel-export";
import {
  escapeCsvCell,
  parseExportQueryParams,
} from "@/lib/export/export-utils";
import {
  createOperationsSessionToken,
  operationsSessionCookie,
} from "@/lib/operationsAuth";

const mockQuery = vi.fn();
const mockListWasteReports = vi.fn();

vi.mock("@/lib/postgres/db", () => ({
  query: (...args: unknown[]) => mockQuery(...args),
}));

vi.mock("@/lib/wasteReports", () => ({
  listWasteReports: (...args: unknown[]) => mockListWasteReports(...args),
}));

const VALID_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";

describe("Centralized Export Engine (CSV & ExcelJS)", () => {
  it("generates UTF-8 BOM CSV with proper RFC 4180 escaping, Indonesian characters, and formula neutralization", () => {
    const csvBuf = buildCsvBuffer({
      name: "Test CSV",
      columns: [
        { key: "name", header: "Nama Pegawai" },
        { key: "notes", header: "Catatan" },
        { key: "qty", header: "Jumlah", type: "number" },
        { key: "formula", header: "Input Formula" },
      ],
      rows: [
        {
          name: 'Siti "Rahma", S.T.',
          notes: "Pulang tengah hari\nIzin keluarga — selesai",
          qty: 125.5,
          formula: "=SUM(A1:A5)",
        },
        {
          name: "Budi Santoso",
          notes: "Normal",
          qty: -10,
          formula: "+cmd|' /C calc'!A0",
        },
      ],
    });

    const text = csvBuf.toString("utf8");
    expect(text.startsWith("\uFEFF")).toBe(true);
    expect(text).toContain('"Siti ""Rahma"", S.T."');
    expect(text).toContain('"Pulang tengah hari\nIzin keluarga — selesai"');
    expect(text).toContain("125.5");
    expect(text).toContain("-10");
    expect(text).toContain("'=SUM(A1:A5)");
    expect(text).toContain("'+cmd|' /C calc'!A0");
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(true)).toBe("Ya");
  });

  it("generates professionally formatted multi-worksheet Excel (.xlsx) with frozen header, company info, and empty-state support", async () => {
    const payload: ExportWorkbookPayload = {
      title: "Laporan Produksi Harian Sagu",
      moduleName: "Produksi Sagu",
      periodLabel: "01 Des 2026 s.d. 02 Des 2026",
      filterSummary: "Status: Disetujui",
      exportedAt: new Date("2026-12-02T01:30:00.000Z"),
      exportedByLabel: "Owner / Manajer",
      sheets: [
        {
          name: "Ringkasan Sagu",
          columns: [
            { key: "reportNumber", header: "No. Laporan" },
            { key: "dus", header: "Total Dus", type: "integer" },
            { key: "kg", header: "Bahan Baku (Kg)", type: "decimal" },
          ],
          rows: [
            { reportNumber: "PRD-20261201-0001", dus: 150, kg: 375.5 },
          ],
        },
        {
          name: "Sheet Kosong",
          columns: [
            { key: "a", header: "Kolom A" },
            { key: "b", header: "Kolom B" },
          ],
          rows: [],
        },
      ],
    };

    const buffer = await buildExcelBuffer(payload);
    expect(buffer.byteLength).toBeGreaterThan(2000);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    expect(wb.worksheets).toHaveLength(2);

    const summarySheet = wb.getWorksheet("Ringkasan Sagu")!;
    expect(summarySheet.getCell(1, 1).value).toBe(
      EXPORT_COMPANY_NAME.toUpperCase(),
    );
    expect(String(summarySheet.getCell(2, 1).value)).toContain(
      "Laporan Produksi Harian Sagu",
    );
    expect(String(summarySheet.getCell(3, 1).value)).toContain(
      "01 Des 2026 s.d. 02 Des 2026",
    );
    expect(summarySheet.views[0]?.state).toBe("frozen");
    expect((summarySheet.views[0] as { ySplit?: number })?.ySplit).toBe(6);
    expect(summarySheet.getCell(6, 1).value).toBe("No. Laporan");
    expect(summarySheet.getCell(7, 2).value).toBe(150);
    expect(summarySheet.getCell(7, 2).numFmt).toBe("#,##0");
    expect(summarySheet.getCell(7, 3).numFmt).toBe("#,##0.00");
    expect(summarySheet.getColumn(1).width).toBeGreaterThanOrEqual(12);

    const emptySheet = wb.getWorksheet("Sheet Kosong")!;
    expect(String(emptySheet.getCell(7, 1).value)).toContain("Tidak ada data");
  });

  it("handles large datasets efficiently (2,500 rows in Excel and CSV)", async () => {
    const rows = Array.from({ length: 2500 }, (_, i) => ({
      id: `EMP-${String(i + 1).padStart(4, "0")}`,
      name: `Pegawai Produksi ${i + 1}`,
      duration: (i % 480) + 60,
    }));

    const sheet = {
      name: "Large Attendance",
      columns: [
        { key: "id", header: "ID Pegawai" },
        { key: "name", header: "Nama Pegawai" },
        { key: "duration", header: "Durasi (Menit)", type: "integer" as const },
      ],
      rows,
    };

    const csv = buildCsvBuffer(sheet);
    expect(csv.toString("utf8").split("\r\n").length).toBe(2502);

    const xlsx = await buildExcelBuffer({
      title: "Laporan Absensi Besar",
      moduleName: "Absensi",
      periodLabel: "Semua Tanggal",
      filterSummary: "Semua data",
      exportedAt: new Date("2026-12-02T02:00:00.000Z"),
      exportedByLabel: "Developer",
      sheets: [sheet],
    });
    expect(xlsx.byteLength).toBeGreaterThan(20_000);
  });

  it("validates query parameters and rejects invalid date ranges, modules, or formats", () => {
    expect(
      parseExportQueryParams(new URLSearchParams("module=unknown&format=xlsx"))
        .ok,
    ).toBe(false);
    expect(
      parseExportQueryParams(new URLSearchParams("module=attendance&format=pdf"))
        .ok,
    ).toBe(false);
    expect(
      parseExportQueryParams(
        new URLSearchParams(
          "module=attendance&format=csv&dateFrom=2026-12-10&dateTo=2026-12-01",
        ),
      ).ok,
    ).toBe(false);
    expect(
      parseExportQueryParams(
        new URLSearchParams(
          "module=attendance&format=xlsx&dateFrom=2026-02-30",
        ),
      ).ok,
    ).toBe(false);

    const valid = parseExportQueryParams(
      new URLSearchParams(
        "module=all-reports&format=xlsx&dateFrom=2026-11-01&dateTo=2026-12-01&status=approved&division=production&reportId=rep-001",
      ),
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.params.dateFrom).toBe("2026-11-01");
      expect(valid.params.dateTo).toBe("2026-12-01");
      expect(valid.params.status).toBe("approved");
      expect(valid.params.division).toBe("production");
      expect(valid.params.reportId).toBe("rep-001");
    }

    expect(
      parseExportQueryParams(
        new URLSearchParams("module=all-reports&format=xlsx&reportId=bad id!"),
      ).ok,
    ).toBe(false);
  });

  it("renders Detail Laporan worksheet matching ReportDetail sections, totals row, and print pageSetup", async () => {
    const sampleSaguReport = {
      id: "11111111-1111-4111-8111-111111111111",
      reportNumber: "PRD-SG-20261207-001",
      reportName: "Laporan Produksi Sagu",
      reportTypeSlug: "laporan-produksi-sagu",
      divisionId: "production" as const,
      productionTypeId: "sagu" as const,
      department: "Produksi" as const,
      submittedBy: "SPV Produksi",
      reportDate: "2026-12-07",
      status: "approved" as const,
      notes: "Produksi berjalan lancar tanpa kendala mesin.",
      createdAt: "2026-12-07T08:00:00.000Z",
      saguProduction: {
        operatorNames: ["Budi Santoso"],
        technicianNames: ["Agus Pratama"],
        productionStaffNames: ["Dedi", "Rina"],
        responsibleName: "Hendra",
        machineCounters: [
          { machineNumber: 1, counter: 1250 },
          { machineNumber: 2, counter: 1100 },
        ],
        rollCounts: [12, 15],
        products: [
          { productType: "Sagu Merpati 500 gr" as const, dus: 140 },
          { productType: "Sagu Merpati 1 kg" as const, dus: 85 },
        ],
        rawMaterials: [
          { materialType: "Tepung Sagu" as const, kilograms: 2250, sacks: 45 },
        ],
      },
    };

    const sampleMaterialReport = {
      id: "22222222-2222-4222-8222-222222222222",
      reportNumber: "PRD-BB-20261207-001",
      reportName: "Pemakaian Bahan Baku Produksi",
      reportTypeSlug: "pemakaian-bahan-baku-produksi",
      divisionId: "production" as const,
      department: "Produksi" as const,
      submittedBy: "SPV Produksi",
      reportDate: "2026-12-07",
      status: "submitted" as const,
      createdAt: "2026-12-07T09:00:00.000Z",
      productionMaterialUsage: {
        materials: [
          {
            materialType: "SPM" as const,
            machines: Array.from({ length: 12 }, (_, idx) => ({
              machineNumber: idx + 1,
              openingStock: idx === 0 ? 50 : 0,
              palletQuantities: Array.from({ length: 20 }, (_, p) =>
                idx === 0 && p === 0 ? 20 : 0,
              ),
              used: idx === 0 ? 45 : 0,
              remaining: idx === 0 ? 25 : 0,
            })),
          },
        ],
      },
    };

    const buffer = await buildExcelBuffer({
      title: "Laporan Produksi Sagu",
      moduleName: "PRD-SG-20261207-001",
      periodLabel: "07 Des 2026",
      filterSummary: "Detail Laporan · Produksi",
      exportedAt: new Date("2026-12-07T10:00:00.000Z"),
      exportedByLabel: "Owner / Manajer",
      detailFirst: true,
      detailReports: [sampleSaguReport, sampleMaterialReport],
      sheets: [
        {
          name: "Ringkasan",
          columns: [
            { key: "reportNumber", header: "No. Laporan" },
            { key: "totalDus", header: "Total Dus", type: "integer" },
            { key: "status", header: "Status" },
          ],
          rows: [
            {
              reportNumber: "PRD-SG-20261207-001",
              totalDus: 225,
              status: "Disetujui",
            },
          ],
          totalsRow: {
            reportNumber: "TOTAL",
            totalDus: 225,
          },
        },
      ],
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);

    // Detail Laporan must be first when detailFirst=true
    expect(wb.worksheets[0].name).toBe("Detail Laporan");
    expect(wb.worksheets[1].name).toBe("Ringkasan");

    const detailSheet = wb.worksheets[0];
    expect(detailSheet.pageSetup.fitToPage).toBe(true);
    expect(detailSheet.pageSetup.fitToWidth).toBe(1);
    expect(detailSheet.pageSetup.orientation).toBe("landscape"); // 14-col matrix

    const allValues: string[] = [];
    detailSheet.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value !== null && cell.value !== undefined) {
          allValues.push(String(cell.value));
        }
      });
    });

    expect(allValues).toContain("PT PANCARAN GEMILANG ABADI");
    expect(allValues).toContain("Data Produksi Tepung Sagu");
    expect(allValues).toContain("Pencatatan Roll Tepung Sagu");
    expect(allValues).toContain("Counter Mesin Terpakai");
    expect(allValues).toContain("Hasil Produksi");
    expect(allValues).toContain("Bahan Baku Terpakai");
    expect(allValues).toContain("Catatan Pemakaian Bahan Baku Produksi (zak)");
    expect(allValues).toContain("M12");
    expect(allValues).toContain("Sisa");
    expect(allValues).toContain("225");

    // Tabular summary sheet includes styled TOTAL footer row and print setup
    const summarySheet = wb.worksheets[1];
    expect(summarySheet.getCell(8, 1).value).toBe("TOTAL");
    expect(summarySheet.getCell(8, 2).value).toBe(225);
    expect(summarySheet.pageSetup.fitToWidth).toBe(1);
  });

  it("renders Tapioka Plastik Roll entries as a dedicated sub-table with jenis roll, varian, qty, and berat", async () => {
    const sampleTapiocaReport = {
      id: "33333333-3333-4333-8333-333333333333",
      reportNumber: "PRD-TP-20261207-001",
      reportName: "Laporan Produksi Tepung Tapioka",
      reportTypeSlug: "laporan-produksi-tepung-tapioka",
      divisionId: "production" as const,
      productionTypeId: "tapioka-1kg" as const,
      department: "Produksi" as const,
      submittedBy: "SPV Produksi",
      reportDate: "2026-12-07",
      status: "draft" as const,
      createdAt: "2026-12-07T08:00:00.000Z",
      tapiocaProduction: {
        selectedProductTypes: ["Tepung Tapioka 1 kg" as const],
        operatorNames: ["Budi"],
        technicianNames: [],
        machineCounters: [
          {
            productType: "Tepung Tapioka 1 kg" as const,
            machineNumber: 1,
            counter: 450,
            isError: false,
          },
        ],
        staffAssignments: [],
        conveyorCounter: null,
        counterDifference: null,
        plasticRollCount: 3,
        plasticRollKilograms: 34.5,
        plasticRollEntries: [
          {
            rollType: "Single" as const,
            variant: "1 kg" as const,
            rollCount: 1,
            kilograms: 12.5,
          },
          {
            rollType: "Single" as const,
            variant: "1 kg" as const,
            rollCount: 1,
            kilograms: 11,
          },
          {
            rollType: "Multi" as const,
            variant: "500 gr" as const,
            rollCount: 1,
            kilograms: 11,
          },
        ],
        wasteTotals: {
          rejectSheets: 10,
          wastePeKg: 2.5,
          wasteCoverRollKg: 1,
          wasteCardboardRollKg: 1.5,
        },
        wasteRecords: [],
        products: [{ productType: "Tepung Tapioka 1 kg" as const, sacks: 80 }],
        rawMaterials: [
          { materialType: "Tapioka" as const, kilograms: 2000, sacks: 40 },
        ],
      },
    };

    const buffer = await buildExcelBuffer({
      title: "Laporan Produksi Tepung Tapioka",
      moduleName: "PRD-TP-20261207-001",
      periodLabel: "07 Des 2026",
      filterSummary: "Detail Laporan",
      exportedAt: new Date("2026-12-07T10:00:00.000Z"),
      exportedByLabel: "SPV Produksi",
      detailFirst: true,
      detailReports: [sampleTapiocaReport],
      sheets: [
        {
          name: "Ringkasan",
          columns: [{ key: "reportNumber", header: "No. Laporan" }],
          rows: [{ reportNumber: "PRD-TP-20261207-001" }],
        },
      ],
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
    const detailSheet = wb.getWorksheet("Detail Laporan")!;
    const allValues: string[] = [];
    detailSheet.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value !== null && cell.value !== undefined) {
          allValues.push(String(cell.value));
        }
      });
    });

    expect(allValues).toContain("Pencatatan Plastik Roll");
    expect(allValues).toContain("Ringkasan Total Roll per Varian");
    expect(allValues).toContain("Ringkasan Counter per Varian");
    expect(allValues).toContain("TOTAL KESELURUHAN");
    expect(allValues).toContain("Jenis Roll");
    expect(allValues).toContain("Single");
    expect(allValues).toContain("Multi");
    expect(allValues).toContain("1 kg");
    expect(allValues).toContain("500 gr");
    expect(allValues).toContain("23.5");
    expect(allValues).toContain("34.5");
  });
});

describe("GET /api/operations/export RBAC & multi-module endpoint", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    mockQuery.mockReset();
    mockListWasteReports.mockReset();

    process.env.OPERATIONS_PASSWORD_DEV = "dev-password-2026";
    process.env.OPERATIONS_PASSWORD_MANAGER = "mgr-password-2026";
    process.env.OPERATIONS_PASSWORD_ADMIN = "adm-password-2026";
    process.env.OPERATIONS_PASSWORD_SPV = "spv-password-2026";
    process.env.OPERATIONS_AUTH_SECRET = VALID_SECRET;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  async function callExport(queryString: string, cookieToken?: string) {
    const { GET } = await import("@/app/api/operations/export/route");
    return GET(
      new Request(`http://localhost/api/operations/export?${queryString}`, {
        headers: cookieToken
          ? { cookie: `${operationsSessionCookie}=${cookieToken}` }
          : undefined,
      }),
    );
  }

  it("enforces strict RBAC (401 unauthenticated, 403 unauthorized role, 200 authorized role)", async () => {
    // Public / unauthenticated -> 401
    const unauth = await callExport("module=attendance&format=csv");
    expect(unauth.status).toBe(401);

    const spvToken = createOperationsSessionToken("production_spv")!;
    const adminToken = createOperationsSessionToken("admin_staff")!;
    const mgrToken = createOperationsSessionToken("manager")!;

    // SPV cannot export Approvals (403)
    const spvApprovals = await callExport(
      "module=approvals&format=xlsx",
      spvToken,
    );
    expect(spvApprovals.status).toBe(403);

    // Admin Staff cannot export Production operational category directly (403)
    const adminSagu = await callExport(
      "module=production-sagu&format=xlsx",
      adminToken,
    );
    expect(adminSagu.status).toBe(403);

    // Admin Staff CAN export Approvals & Attendance (200)
    mockQuery.mockResolvedValueOnce({ rows: [] });
    mockListWasteReports.mockResolvedValueOnce({ reports: [] });
    const adminApprovals = await callExport(
      "module=approvals&format=csv",
      adminToken,
    );
    expect(adminApprovals.status).toBe(200);
    expect(adminApprovals.headers.get("content-type")).toContain("text/csv");

    // Manager CAN export any module (200)
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const mgrSagu = await callExport(
      "module=production-sagu&format=xlsx&dateFrom=2026-12-01&dateTo=2026-12-02",
      mgrToken,
    );
    expect(mgrSagu.status).toBe(200);
    expect(mgrSagu.headers.get("content-type")).toContain("spreadsheetml.sheet");
    expect(mgrSagu.headers.get("content-disposition")).toContain(
      "pga-produksi-sagu_2026-12-01_sd_2026-12-02.xlsx",
    );
  });

  it("supports all registered export modules cleanly in both xlsx and csv formats", async () => {
    const devToken = createOperationsSessionToken("developer")!;
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    for (const moduleId of EXPORT_MODULE_IDS) {
      mockQuery.mockResolvedValue({ rows: [] });
      mockListWasteReports.mockResolvedValue({ reports: [] });

      const xlsxRes = await callExport(
        `module=${moduleId}&format=xlsx`,
        devToken,
      );
      expect(xlsxRes.status).toBe(200);

      const csvRes = await callExport(
        `module=${moduleId}&format=csv`,
        devToken,
      );
      expect(csvRes.status).toBe(200);
    }

    infoSpy.mockRestore();
  });

  it("exports a single report in Detail Laporan format via reportId for all staff roles", async () => {
    const adminToken = createOperationsSessionToken("admin_staff")!;
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: "33333333-3333-4333-8333-333333333333",
          report_number: "GDG-BNG-20261207-001",
          report_name: "Pemakaian Benang",
          report_type_slug: "pemakaian-benang",
          division_id: "warehouse",
          production_type_id: null,
          department: "Gudang",
          submitted_by: "SPV Produksi",
          report_date: "2026-12-07",
          status: "approved",
          notes: "Stok benang aman.",
          payload: {
            machineUsage: [
              {
                machine: 1,
                color: "Putih",
                openingStock: 10,
                added: 5,
                used: 8,
                remaining: 7,
              },
              {
                machine: 2,
                color: "Biru",
                openingStock: 6,
                added: 4,
                used: 3,
                remaining: 7,
              },
            ],
          },
          created_at: "2026-12-07T08:00:00.000Z",
          updated_at: "2026-12-07T08:00:00.000Z",
        },
      ],
    });
    mockListWasteReports.mockResolvedValueOnce({ reports: [] });

    const res = await callExport(
      "module=all-reports&format=xlsx&reportId=33333333-3333-4333-8333-333333333333",
      adminToken,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain(
      "pga-detail-GDG-BNG-20261207-001.xlsx",
    );

    const wb = new ExcelJS.Workbook();
    const arrayBuf = await res.arrayBuffer();
    await wb.xlsx.load(arrayBuf);
    expect(wb.worksheets[0].name).toBe("Detail Laporan");

    const sheetTexts: string[] = [];
    wb.worksheets[0].eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value !== null && cell.value !== undefined) {
          sheetTexts.push(String(cell.value));
        }
      });
    });
    expect(sheetTexts).toContain("Catatan Pemakaian Benang (roll/cone)");
    expect(sheetTexts).toContain("M1");
    expect(sheetTexts).toContain("TOTAL");
    expect(sheetTexts).toContain("14");
    // 8-column Benang detail layout uses landscape orientation without column overflow
    expect(wb.worksheets[0].pageSetup.orientation).toBe("landscape");
    expect(wb.worksheets[0].columns.length).toBeGreaterThanOrEqual(8);

    infoSpy.mockRestore();
  });

  it("accepts kayu-manis productionType filter and exports detail rows in CSV for thread-usage", async () => {
    const parsed = parseExportQueryParams(
      new URLSearchParams(
        "module=production-kayu-manis&format=xlsx&productionType=kayu-manis",
      ),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.params.productionType).toBe("kayu-manis");
    }

    const managerToken = createOperationsSessionToken("manager");
    expect(managerToken).toBeTruthy();
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: "44444444-4444-4444-8444-444444444444",
          report_number: "PRD-BNG-20261230-001",
          report_name: "Pemakaian Benang",
          report_type_slug: "pemakaian-benang",
          division_id: "production",
          production_type_id: null,
          department: "Produksi",
          submitted_by: "SPV Produksi",
          report_date: "2026-12-30",
          status: "submitted",
          notes: null,
          payload: {
            machineUsage: [
              {
                machine: 1,
                variant: "1 kg",
                color: "Putih",
                openingStock: 10,
                added: 5,
                shortage: 1,
                surplus: 2,
                remaining: 4,
                used: 12,
              },
            ],
          },
          created_at: "2026-12-30T08:00:00.000Z",
          updated_at: "2026-12-30T08:00:00.000Z",
        },
      ],
    });

    const csvRes = await callExport(
      "module=thread-usage&format=csv",
      managerToken ?? undefined,
    );
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain("Warna Benang");
    expect(csvText).toContain("Kurang");
    expect(csvText).toContain("Lebih");
    expect(csvText).toContain("Putih");
    expect(csvText).toContain("Mesin 1 (1 kg)");

    infoSpy.mockRestore();
  });
});
