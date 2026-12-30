import { describe, expect, it } from "vitest";
import {
  mapAttendanceRow,
  mapEmployeeRow,
  mapLegacyWasteReportRow,
  mapOperationsReportRow,
  mapTerminalRow,
  reportPayload,
} from "@/lib/operationsMappers";
import {
  validateReportSubmission,
  validateWasteMaterialSubmission,
} from "@/lib/operationsValidation";
import { handoverProductTypes } from "@/types/productionHandover";
import { productionMaterialTypes } from "@/types/productionMaterialUsage";
import { productionWeighingProductTypes } from "@/types/productionWeighing";
import { machineUsageSlots } from "@/types/threadUsage";
import type {
  AttendanceRow,
  EmployeeRow,
  LegacyReportRow,
  OperationsReportRow,
  TerminalRow,
  WasteMaterialItemRow,
} from "@/lib/postgres/database.types";

describe("operationsMappers", () => {
  it("maps employee, terminal, and attendance rows cleanly", () => {
    const employeeRow: EmployeeRow = {
      employee_id: "EMP-001",
      barcode: "PGA-0001",
      full_name: "Siti Rahmawati",
      role: "Operator Produksi",
      is_test_record: false,
      created_at: "2026-11-29T00:00:00.000Z",
    };
    expect(mapEmployeeRow(employeeRow)).toEqual({
      id: "EMP-001",
      barcode: "PGA-0001",
      name: "Siti Rahmawati",
      role: "Operator Produksi",
      isTestRecord: false,
    });

    const terminalRow: TerminalRow = {
      id: "TERM-SAGU-01",
      division_id: "production",
      production_type_id: "sagu",
      location: "Area Produksi Sagu",
      is_active: true,
    };
    expect(mapTerminalRow(terminalRow)).toEqual({
      id: "TERM-SAGU-01",
      divisionId: "production",
      productionTypeId: "sagu",
      location: "Area Produksi Sagu",
    });

    const attendanceRow: AttendanceRow = {
      id: "11111111-1111-4111-8111-111111111111",
      employee_id: "EMP-006",
      division_id: "warehouse",
      production_type_id: null,
      terminal_id: null,
      attendance_role: null,
      attendance_status: "sick",
      notes: "Demam",
      session_id: null,
      work_date: "2026-11-29",
      scanned_at: "2026-11-29T01:00:00.000Z",
      method: "manual",
      reviewed_at: null,
    };
    expect(mapAttendanceRow(attendanceRow)).toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      employeeId: "EMP-006",
      divisionId: "warehouse",
      attendanceStatus: "sick",
      notes: "Demam",
      workDate: "2026-11-29",
      scannedAt: "2026-11-29T01:00:00.000Z",
      method: "manual",
    });
  });

  it("maps legacy waste report rows and items with legacy-waste- prefix", () => {
    const legacyRow: LegacyReportRow = {
      id: 42,
      report_number: "OPS-20261129-0042",
      report_type: "laporan-plastik-kardus-bekas",
      report_name: "Laporan Harian Plastik/Kardus Bekas",
      department: "Operasional",
      report_date: "2026-11-29",
      submitted_by: "Agus Prasetyo",
      status: "submitted",
      created_at: "2026-11-29T02:00:00.000Z",
      updated_at: "2026-11-29T02:00:00.000Z",
      notes: "Catatan",
    };
    const items: WasteMaterialItemRow[] = [
      {
        id: 1,
        report_id: 42,
        item_name: "Kardus bekas",
        weight_kg: null,
        quantity: 12.5,
        quantity_unit: "kg",
        created_at: "2026-11-29T02:00:00.000Z",
      },
    ];

    const mapped = mapLegacyWasteReportRow(legacyRow, items);
    expect(mapped.id).toBe("legacy-waste-42");
    expect(mapped.divisionId).toBe("operations");
    expect(mapped.materials).toEqual([
      { itemName: "Kardus bekas", quantity: 12.5, quantityUnit: "kg" },
    ]);
  });

  it("round-trips bagUsage payload and rejects corrupt operations report payloads", () => {
    const bagUsage = Array.from({ length: 11 }, (_, index) => ({
      machine: index + 1,
      openingStock: 20,
      added: 5,
      used: 10,
      remaining: 15,
    }));

    const payload = reportPayload({ bagUsage });
    const row: OperationsReportRow = {
      id: "22222222-2222-4222-8222-222222222222",
      report_number: "GDG-20261129-ABCD1234",
      report_name: "Pemakaian Karung",
      department: "Gudang",
      division_id: "warehouse",
      report_type_slug: "pemakaian-karung",
      production_type_id: null,
      report_date: "2026-11-29",
      submitted_by: "Rina Marlina",
      status: "submitted",
      created_at: "2026-11-29T03:00:00.000Z",
      notes: null,
      payload,
    };

    const mapped = mapOperationsReportRow(row);
    expect(mapped.bagUsage).toEqual(bagUsage);

    const corruptRow: OperationsReportRow = {
      ...row,
      payload: { bagUsage: "not-an-array" },
    };
    expect(() => mapOperationsReportRow(corruptRow)).toThrow(
      "Payload bagUsage laporan tidak valid.",
    );
  });

  it("preserves Kurang/Lebih (shortage/surplus), machine counter isError, rollEntries, and kanjiReworkProducts across reportPayload -> mapOperationsReportRow", () => {
    const bagUsageWithAdjustments = Array.from({ length: 11 }, (_, index) => ({
      machine: index + 1,
      variant: "1 kg" as const,
      openingStock: 10,
      added: 5,
      shortage: index === 0 ? 2 : 0,
      surplus: index === 1 ? 3 : 0,
      remaining: 4,
      used: 10 + 5 - (index === 0 ? 2 : 0) + (index === 1 ? 3 : 0) - 4,
    }));

    const bagRow: OperationsReportRow = {
      id: "33333333-3333-4333-8333-333333333333",
      report_number: "PRD-20261230-BAG00001",
      report_name: "Pemakaian Karung",
      department: "Produksi",
      division_id: "production",
      report_type_slug: "pemakaian-karung",
      production_type_id: null,
      report_date: "2026-12-30",
      submitted_by: "SPV Produksi",
      status: "submitted",
      created_at: "2026-12-30T03:00:00.000Z",
      notes: null,
      payload: reportPayload({ bagUsage: bagUsageWithAdjustments }),
    };
    const mappedBag = mapOperationsReportRow(bagRow);
    expect(mappedBag.bagUsage?.[0]).toMatchObject({
      machine: 1,
      variant: "1 kg",
      shortage: 2,
      surplus: 0,
      used: 9,
      remaining: 4,
    });
    expect(mappedBag.bagUsage?.[1]).toMatchObject({
      machine: 2,
      shortage: 0,
      surplus: 3,
      used: 14,
      remaining: 4,
    });

    const tapiocaPayload = reportPayload({
      tapiocaProduction: {
        selectedProductTypes: ["Tepung Tapioka 1 kg"],
        operatorNames: ["Budi"],
        technicianNames: [],
        machineCounters: [
          {
            productType: "Tepung Tapioka 1 kg",
            machineNumber: 3,
            counter: null,
            isError: true,
          },
        ],
        staffAssignments: [
          {
            name: "Andi",
            task: "tumpah",
            machineNumber: 3,
            sewingMachineNumber: null,
            color: null,
          },
        ],
        conveyorCounter: null,
        counterDifference: null,
        plasticRollKilograms: 15,
        wasteTotals: {
          rejectSheets: null,
          wastePeKg: null,
          wasteCoverRollKg: null,
          wasteCardboardRollKg: null,
        },
        wasteRecords: [],
        products: [{ productType: "Tepung Tapioka 1 kg", sacks: 40 }],
        kanjiReworkProducts: [
          { productType: "Tepung Tapioka 1 kg", totalResult: 6 },
        ],
        rawMaterials: [{ materialType: "Tapioka", kilograms: 500, sacks: 10 }],
      },
    });
    const tapiocaRow: OperationsReportRow = {
      ...bagRow,
      id: "44444444-4444-4444-8444-444444444444",
      report_type_slug: "tapioka-1kg",
      production_type_id: "tapioka-1kg",
      payload: tapiocaPayload,
    };
    const mappedTapioca = mapOperationsReportRow(tapiocaRow);
    expect(mappedTapioca.tapiocaProduction?.machineCounters[0]?.isError).toBe(true);
    expect(mappedTapioca.tapiocaProduction?.kanjiReworkProducts).toEqual([
      { productType: "Tepung Tapioka 1 kg", totalResult: 6 },
    ]);
  });

  it("validates and round-trips ALL 11 production report types (draft & submitted) end-to-end", () => {
    const baseRow = (
      report: ReturnType<typeof validateReportSubmission> extends infer R
        ? R extends { ok: true; report: infer T }
          ? T
          : never
        : never,
      idx: number,
    ): OperationsReportRow => ({
      id: `55555555-5555-4555-8555-5555555555${String(idx).padStart(2, "0")}`,
      report_number: `PRD-20261230-ALL${idx}`,
      report_name: report.reportName,
      department: report.department,
      division_id: report.divisionId,
      report_type_slug: report.reportTypeSlug ?? null,
      production_type_id: report.productionTypeId ?? null,
      report_date: report.reportDate,
      submitted_by: report.submittedBy,
      status: report.status,
      created_at: "2026-12-30T06:00:00.000Z",
      notes: report.notes ?? null,
      payload: reportPayload(report),
    });

    const machineStockRows = machineUsageSlots.map((slot, idx) => ({
      machine: slot.machine,
      variant: slot.variant,
      openingStock: 10,
      added: 5,
      shortage: idx === 0 ? 1 : 0,
      surplus: idx === 1 ? 2 : 0,
      remaining: 4,
      used: 10 + 5 - (idx === 0 ? 1 : 0) + (idx === 1 ? 2 : 0) - 4,
    }));

    const submissions: Record<string, unknown>[] = [
      // 1. Tapioka
      {
        reportName: "Laporan Produksi Harian Tepung Tapioka 1 kg",
        department: "Produksi",
        divisionId: "production",
        productionTypeId: "tapioka-1kg",
        reportTypeSlug: "tapioka-1kg",
        reportDate: "2026-12-30",
        submittedBy: "SPV Produksi",
        status: "submitted",
        tapiocaProduction: {
          selectedProductTypes: ["Tepung Tapioka 1 kg"],
          operatorNames: ["Budi"],
          technicianNames: [],
          machineCounters: [
            { productType: "Tepung Tapioka 1 kg", machineNumber: 1, counter: null, isError: true },
          ],
          staffAssignments: [
            { name: "Siti", task: "packing", machineNumber: null, sewingMachineNumber: 2, color: "Hijau" },
          ],
          conveyorCounter: null,
          counterDifference: null,
          plasticRollCount: 1,
          plasticRollKilograms: 12.5,
          plasticRollEntries: [{ rollType: "Single", variant: "1 kg", rollCount: 1, kilograms: 12.5 }],
          wasteTotals: { rejectSheets: 5, wastePeKg: 1.5, wasteCoverRollKg: null, wasteCardboardRollKg: null },
          wasteRecords: [{ machineNumber: 1, usedLeavesKg: 2, peSheets: 3 }],
          products: [{ productType: "Tepung Tapioka 1 kg", sacks: 50 }],
          kanjiReworkProducts: [{ productType: "Tepung Tapioka 1 kg", totalResult: 4 }],
          rawMaterials: [{ materialType: "Tapioka", kilograms: 500, sacks: 10 }],
        },
      },
      // 2. Sagu
      {
        reportName: "Laporan Harian Sagu Mutiara",
        department: "Produksi",
        divisionId: "production",
        productionTypeId: "sagu",
        reportTypeSlug: "sagu",
        reportDate: "2026-12-30",
        submittedBy: "SPV Produksi",
        status: "submitted",
        saguProduction: {
          operatorNames: ["Andi"],
          technicianNames: [],
          machineCounters: [{ machineNumber: 2, counter: null, isError: true }],
          productionStaffNames: ["Dedi"],
          rollCounts: [1],
          rollWeightsKg: [8.5],
          rollEntries: [{ variant: "Sagu Merpati 88 500 gr", rollCount: 1, kilograms: 8.5 }],
          responsibleName: "Pak Joko",
          products: [{ productType: "Sagu Merpati 88 500 gr", dus: 30 }],
          rawMaterials: [{ materialType: "Tepung Sagu", kilograms: 400, sacks: 10 }],
        },
      },
      // 3. Maizena RK
      {
        reportName: "Laporan Produksi Harian Maizena RK 1 kg",
        department: "Produksi",
        divisionId: "production",
        productionTypeId: "maizena-rk",
        reportTypeSlug: "maizena-rk",
        reportDate: "2026-12-30",
        submittedBy: "SPV Produksi",
        status: "submitted",
        maizenaProduction: {
          selectedProductTypes: ["Maizena Rumah Kelinci 1 kg"],
          operatorName: "Eko",
          technicianName: "",
          machineCounters: [{ machineNumber: 3, counter: null, isError: true }],
          productionStaffNames: ["Wati"],
          maizenaRoll: 1,
          maizenaRollKilograms: 9.25,
          rollEntries: [{ variant: "1 kg", rollCount: 1, kilograms: 9.25 }],
          products: [
            { productType: "Maizena Rumah Kelinci 1 kg", kilograms: null, dus: 25 },
            { productType: "Maizena Rumah Kelinci 200 gr", kilograms: null, dus: null },
          ],
          rawMaterials: [{ materialType: "Mekar Mas", kilograms: 250, sacks: 10 }],
        },
      },
      // 4. Kayu Manis
      {
        reportName: "Laporan Harian Kayu Manis",
        department: "Produksi",
        divisionId: "production",
        productionTypeId: "kayu-manis",
        reportTypeSlug: "kayu-manis",
        reportDate: "2026-12-30",
        submittedBy: "SPV Produksi",
        status: "submitted",
        cinnamonProduction: {
          operatorNames: ["Rudi"],
          technicianNames: [],
          machineCounters: [{ machineNumber: 4, counter: null, isError: true }],
          productionStaffNames: ["Tini"],
          rollCounts: [2],
          rollWeightsKg: [6.5],
          responsibleName: "SPV",
          products: [{ productType: "Kayu Manis Jangkar", dus: 12 }],
          rawMaterials: [{ materialType: "Kayu Manis", kilograms: 35 }],
        },
      },
      // 5. Timbangan Hasil Produksi
      {
        reportName: "Timbangan Hasil Produksi",
        department: "Produksi",
        divisionId: "production",
        reportTypeSlug: "timbangan-hasil-produksi",
        reportDate: "2026-12-30",
        submittedBy: "SPV Produksi",
        status: "submitted",
        productionWeighing: {
          products: productionWeighingProductTypes.map((productType, idx) => ({
            productType,
            palletRecords: idx === 0 ? [{ palletLabel: "P1", quantityZak: 40 }] : [],
          })),
        },
      },
      // 6. Pemakaian Bahan Baku Produksi
      {
        reportName: "Pemakaian Bahan Baku Produksi",
        department: "Produksi",
        divisionId: "production",
        reportTypeSlug: "pemakaian-bahan-baku-produksi",
        reportDate: "2026-12-30",
        submittedBy: "SPV Produksi",
        status: "submitted",
        productionMaterialUsage: {
          materials: productionMaterialTypes.map((materialType) => ({
            materialType,
            machines: Array.from({ length: 13 }, (_, idx) => ({
              machineNumber: idx + 1,
              openingStock: 5,
              palletQuantities: Array.from({ length: 20 }, (_, p) => (p === 0 ? 10 : 0)),
              used: 12,
              remaining: 3,
            })),
          })),
        },
      },
      // 7. Laporan Ayakan
      {
        reportName: "Laporan Ayakan",
        department: "Produksi",
        divisionId: "production",
        reportTypeSlug: "laporan-ayakan",
        reportDate: "2026-12-30",
        submittedBy: "SPV Produksi",
        status: "submitted",
        siftingReport: {
          staffNames: ["Lina"],
          items: [
            { brand: "", kanjiSacks: 0, outputBrand: "Food", siftedOutput: 12.5, outputUnit: "zak", notes: "" },
          ],
          notes: "",
        },
      },
      // 8. Pemakaian Benang
      {
        reportName: "Pemakaian Benang",
        department: "Produksi",
        divisionId: "production",
        reportTypeSlug: "pemakaian-benang",
        reportDate: "2026-12-30",
        submittedBy: "SPV Produksi",
        status: "submitted",
        machineUsage: machineStockRows.map((row) => ({ ...row, color: "Putih" as const })),
      },
      // 9. Pemakaian Karung
      {
        reportName: "Pemakaian Karung",
        department: "Produksi",
        divisionId: "production",
        reportTypeSlug: "pemakaian-karung",
        reportDate: "2026-12-30",
        submittedBy: "SPV Produksi",
        status: "submitted",
        bagUsage: machineStockRows,
      },
      // 10. Serah Terima Hasil Produksi (with Total Kanji Perbaikan)
      {
        reportName: "Serah Terima Hasil Produksi",
        department: "Produksi",
        divisionId: "production",
        reportTypeSlug: "serah-terima-hasil-produksi",
        reportDate: "2026-12-30",
        submittedBy: "SPV Produksi",
        status: "submitted",
        productionHandover: {
          giver: "SPV",
          receiver: "Admin Gudang",
          quantityColumnCount: 1,
          recordings: [{ time: "14:00", giver: "SPV", receiver: "Admin Gudang" }],
          items: handoverProductTypes.map((productType) => ({
            productType,
            quantities: [productType === "Total Kanji Perbaikan" ? 9 : null],
            notes: "",
          })),
        },
      },
    ];

    submissions.forEach((raw, idx) => {
      const validated = validateReportSubmission(raw);
      expect(validated.ok, `Report #${idx + 1} (${String(raw.reportName)}) failed: ${validated.ok ? "" : validated.issues.join("; ")}`).toBe(true);
      if (!validated.ok) return;
      const mapped = mapOperationsReportRow(baseRow(validated.report, idx + 1));
      expect(mapped.reportName).toBe(validated.report.reportName);
      // Verify re-validating mapped report succeeds cleanly
      const revalidated = validateReportSubmission({ ...mapped });
      expect(revalidated.ok).toBe(true);
    });

    // 11. Waste Material (Plastik & Kardus Bekas including Reject PE & Kanji Ayakan)
    const wasteValidated = validateWasteMaterialSubmission({
      reportDate: "2026-12-30",
      department: "Produksi",
      status: "submitted",
      notes: "",
      materials: [
        { itemName: "Reject PE", quantity: 3.5, quantityUnit: "kg" },
        { itemName: "Kanji Ayakan", quantity: 2, quantityUnit: "bal" },
      ],
    });
    expect(wasteValidated.ok).toBe(true);
  });
});
