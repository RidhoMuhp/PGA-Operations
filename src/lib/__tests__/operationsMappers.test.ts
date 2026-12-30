import { describe, expect, it } from "vitest";
import {
  mapAttendanceRow,
  mapEmployeeRow,
  mapLegacyWasteReportRow,
  mapOperationsReportRow,
  mapTerminalRow,
  reportPayload,
} from "@/lib/operationsMappers";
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
});
