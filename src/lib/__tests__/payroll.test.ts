import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  canRoleAccessPath,
  PAYROLL_ACCESS_ROLES,
  PAYROLL_APPROVE_ROLES,
} from "@/lib/authRoles";
import {
  authenticateOperationsPassword,
  createOperationsSessionToken,
  operationsSessionCookie,
} from "@/lib/operationsAuth";
import { guardPayrollApiRequest } from "@/lib/payroll/apiAccess";
import {
  calculatePayrollPeriod,
  resolveEffectiveRate,
} from "@/lib/payroll/engine";
import {
  buildManualTestCsv,
  calculateManualPayrollTest,
  createAsriantiSingleDayPreset,
  createAsriantiSixDaysPreset,
  createMixedActivitiesPreset,
  createPositionTransferPreset,
  sanitizeCsvCell,
} from "@/lib/payroll/manualTest";
import {
  addMoney,
  dividePieceworkUnrounded,
  multiplyQuantityByRate,
  roundRupiah,
  sumHighPrecisionMoney,
  sumMoney,
} from "@/lib/payroll/money";
import {
  validateCreateManualPieceworkPayload,
  validateCreateRatePayload,
  validateTransitionPeriodStatusPayload,
} from "@/lib/payroll/validation";
import type {
  AttendanceRecord,
  Employee,
  OperationsReport,
} from "@/types/operations";
import type {
  PayrollActivityRule,
  PayrollRateConfig,
} from "@/types/payroll";

const BASE_RULES: PayrollActivityRule[] = [
  {
    id: "rule-awal",
    ruleCode: "RULE-AWAL-EXCLUDED",
    label: "Absensi Awal",
    divisionId: "operations",
    terminalId: "TERM-GENERAL-01",
    productionTypeId: null,
    attendanceRole: null,
    payrollScheme: "excluded",
    priority: 10,
    isActive: true,
    notes: null,
    updatedBy: "Sistem",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "rule-cleaning-ops",
    ruleCode: "RULE-CLEANING-OPS",
    label: "Kebersihan",
    divisionId: "operations",
    terminalId: "TERM-CLEANING-OPS-01",
    productionTypeId: null,
    attendanceRole: null,
    payrollScheme: "daily_standard",
    priority: 20,
    isActive: true,
    notes: null,
    updatedBy: "Sistem",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "rule-cleaning-div",
    ruleCode: "RULE-CLEANING-DIV",
    label: "Divisi Kebersihan",
    divisionId: "cleaning",
    terminalId: null,
    productionTypeId: null,
    attendanceRole: null,
    payrollScheme: "daily_standard",
    priority: 25,
    isActive: true,
    notes: null,
    updatedBy: "Sistem",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "rule-sapu-mobil",
    ruleCode: "RULE-SAPU-MOBIL",
    label: "Sapu Mobil",
    divisionId: "operations",
    terminalId: "TERM-TRUCK-SWEEP-01",
    productionTypeId: null,
    attendanceRole: null,
    payrollScheme: "daily_standard",
    priority: 20,
    isActive: true,
    notes: null,
    updatedBy: "Sistem",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "rule-helper-gudang",
    ruleCode: "RULE-OPS-HELPER-GUDANG",
    label: "Helper Gudang",
    divisionId: "operations",
    terminalId: "TERM-HELPER-GUDANG-01",
    productionTypeId: null,
    attendanceRole: null,
    payrollScheme: "daily_machine",
    priority: 30,
    isActive: true,
    notes: null,
    updatedBy: "Sistem",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "rule-forklift",
    ruleCode: "RULE-OPS-FORKLIFT",
    label: "Forklift",
    divisionId: "operations",
    terminalId: "TERM-FORKLIFT-01",
    productionTypeId: null,
    attendanceRole: null,
    payrollScheme: "daily_machine",
    priority: 30,
    isActive: true,
    notes: null,
    updatedBy: "Sistem",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "rule-prod-operator",
    ruleCode: "RULE-PROD-OPERATOR",
    label: "Operator Mesin",
    divisionId: "production",
    terminalId: null,
    productionTypeId: null,
    attendanceRole: "machine_operator",
    payrollScheme: "daily_machine",
    priority: 40,
    isActive: true,
    notes: null,
    updatedBy: "Sistem",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "rule-tapioka-1kg-staff",
    ruleCode: "RULE-TAPIOKA-1KG-STAFF",
    label: "Staf Produksi Tapioka 1 kg",
    divisionId: "production",
    terminalId: null,
    productionTypeId: "tapioka-1kg",
    attendanceRole: "production_staff",
    payrollScheme: "piecework_kanji",
    priority: 50,
    isActive: true,
    notes: null,
    updatedBy: "Sistem",
    updatedAt: "2026-01-01T00:00:00Z",
  },
];

const BASE_RATES: PayrollRateConfig[] = [
  {
    id: "rate-daily-std",
    rateCategory: "daily_standard",
    code: "HARIAN-BIASA",
    label: "Harian Biasa",
    employeeId: null,
    productVariant: null,
    unit: "hari",
    rateAmount: 131000,
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    isActive: true,
    notes: null,
    createdBy: "HRD",
    updatedBy: "HRD",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "rate-mach-emp1",
    rateCategory: "daily_machine",
    code: "MESIN-EMP-001",
    label: "Harian Mesin Andi",
    employeeId: "EMP-001",
    productVariant: null,
    unit: "hari",
    rateAmount: 155000,
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    isActive: true,
    notes: null,
    createdBy: "HRD",
    updatedBy: "HRD",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "rate-mach-emp2",
    rateCategory: "daily_machine",
    code: "MESIN-EMP-002",
    label: "Harian Mesin Budi",
    employeeId: "EMP-002",
    productVariant: null,
    unit: "hari",
    rateAmount: 170000,
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    isActive: true,
    notes: null,
    createdBy: "HRD",
    updatedBy: "HRD",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "rate-kanji-1kg",
    rateCategory: "piecework_kanji",
    code: "KANJI-1KG",
    label: "Kanji 1 kg",
    employeeId: null,
    productVariant: "kanji_1kg",
    unit: "zak",
    rateAmount: 455,
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    isActive: true,
    notes: null,
    createdBy: "HRD",
    updatedBy: "HRD",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "rate-kanji-500gr",
    rateCategory: "piecework_kanji",
    code: "KANJI-500GR",
    label: "Kanji 1/2 kg",
    employeeId: null,
    productVariant: "kanji_500gr",
    unit: "zak",
    rateAmount: 565,
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    isActive: true,
    notes: null,
    createdBy: "HRD",
    updatedBy: "HRD",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "rate-kanji-2kg",
    rateCategory: "piecework_kanji",
    code: "KANJI-2KG",
    label: "Kanji 2 kg",
    employeeId: null,
    productVariant: "kanji_2kg",
    unit: "zak",
    rateAmount: 538,
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    isActive: true,
    notes: null,
    createdBy: "HRD",
    updatedBy: "HRD",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "rate-cinnamon-dus",
    rateCategory: "piecework_cinnamon",
    code: "KAYU-MANIS-DUS",
    label: "Kayu Manis",
    employeeId: null,
    productVariant: "cinnamon_dus",
    unit: "dus",
    rateAmount: 38400,
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    isActive: true,
    notes: null,
    createdBy: "HRD",
    updatedBy: "HRD",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
];

const EMPLOYEES: Employee[] = [
  { id: "EMP-001", barcode: "PGA-0001", name: "Andi", role: "Operator Mesin" },
  { id: "EMP-002", barcode: "PGA-0002", name: "Budi", role: "Forklift" },
  { id: "EMP-003", barcode: "PGA-0003", name: "Candra", role: "Staff Produksi" },
  {
    id: "EMP-TEST",
    barcode: "PGA-9999",
    name: "Pegawai Uji Coba",
    role: "Operator Mesin",
    isTestRecord: true,
  },
];

describe("Payroll decimal-safe money math", () => {
  it("avoids JavaScript floating-point drift on decimal multiplication and sums", () => {
    expect(multiplyQuantityByRate(100, 455)).toBe(45500);
    expect(multiplyQuantityByRate(37, 565)).toBe(20905);
    expect(multiplyQuantityByRate(12, 538)).toBe(6456);
    expect(multiplyQuantityByRate(15, 38400)).toBe(576000);
    expect(addMoney(0.1, 0.2)).toBe(0.3);
    expect(sumMoney([131000, 155000, 170000])).toBe(456000);
  });
});

describe("Payroll Calculation Engine — Fase 4 Scenarios", () => {
  it("1. calculates Harian Biasa (Cleaning & Sapu Mobil) at Rp131.000/day, excluding AWAL & test records", () => {
    const attendance: AttendanceRecord[] = [
      // Apel pagi AWAL must be excluded from daily pay
      {
        id: "att-awal-1",
        employeeId: "EMP-003",
        divisionId: "operations",
        terminalId: "TERM-GENERAL-01",
        workDate: "2026-12-07",
        scannedAt: "2026-12-07T00:45:00Z",
        checkInAt: "2026-12-07T00:45:00Z",
        checkOutAt: "2026-12-07T10:00:00Z",
        workDurationMinutes: 540,
        method: "barcode",
      },
      {
        id: "att-clean-1",
        employeeId: "EMP-003",
        divisionId: "operations",
        terminalId: "TERM-CLEANING-OPS-01",
        workDate: "2026-12-07",
        scannedAt: "2026-12-07T01:00:00Z",
        checkInAt: "2026-12-07T01:00:00Z",
        checkOutAt: "2026-12-07T10:00:00Z",
        workDurationMinutes: 540,
        method: "barcode",
      },
      {
        id: "att-sapu-1",
        employeeId: "EMP-003",
        divisionId: "operations",
        terminalId: "TERM-TRUCK-SWEEP-01",
        workDate: "2026-12-08",
        scannedAt: "2026-12-08T01:00:00Z",
        checkInAt: "2026-12-08T01:00:00Z",
        checkOutAt: "2026-12-08T10:00:00Z",
        workDurationMinutes: 540,
        method: "barcode",
      },
      // Test employee must be completely ignored
      {
        id: "att-test-1",
        employeeId: "EMP-TEST",
        divisionId: "operations",
        terminalId: "TERM-CLEANING-OPS-01",
        workDate: "2026-12-07",
        scannedAt: "2026-12-07T01:00:00Z",
        checkInAt: "2026-12-07T01:00:00Z",
        checkOutAt: "2026-12-07T10:00:00Z",
        workDurationMinutes: 540,
        method: "barcode",
      },
    ];

    const result = calculatePayrollPeriod({
      startDate: "2026-12-07",
      endDate: "2026-12-12",
      employees: EMPLOYEES,
      attendanceRecords: attendance,
      operationsReports: [],
      rateConfigs: BASE_RATES,
      activityRules: BASE_RULES,
      calculatedBy: "HRD",
    });

    expect(result.employeeSummaries).toHaveLength(1);
    expect(result.employeeSummaries[0].employeeId).toBe("EMP-003");
    expect(result.employeeSummaries[0].dailyStandardDays).toBe(2);
    expect(result.employeeSummaries[0].dailyStandardAmount).toBe(262000);
    expect(result.employeeSummaries[0].totalConfirmedPay).toBe(262000);
    expect(result.employeeSummaries[0].status).toBe("ready");
  });

  it("2. calculates Harian Mesin using different per-employee rates and flags missing rates", () => {
    const attendance: AttendanceRecord[] = [
      {
        id: "att-m-1",
        employeeId: "EMP-001",
        divisionId: "operations",
        terminalId: "TERM-HELPER-GUDANG-01",
        workDate: "2026-12-07",
        scannedAt: "2026-12-07T01:00:00Z",
        checkInAt: "2026-12-07T01:00:00Z",
        checkOutAt: "2026-12-07T10:00:00Z",
        workDurationMinutes: 540,
        method: "barcode",
      },
      {
        id: "att-m-2",
        employeeId: "EMP-002",
        divisionId: "operations",
        terminalId: "TERM-FORKLIFT-01",
        workDate: "2026-12-07",
        scannedAt: "2026-12-07T01:00:00Z",
        checkInAt: "2026-12-07T01:00:00Z",
        checkOutAt: "2026-12-07T10:00:00Z",
        workDurationMinutes: 540,
        method: "barcode",
      },
      // EMP-003 has no daily_machine rate -> must be flagged missing_rate
      {
        id: "att-m-3",
        employeeId: "EMP-003",
        divisionId: "production",
        productionTypeId: "tapioka-1kg",
        terminalId: "TERM-TAPIOKA-1KG-01",
        attendanceRole: "machine_operator",
        workDate: "2026-12-07",
        scannedAt: "2026-12-07T01:00:00Z",
        checkInAt: "2026-12-07T01:00:00Z",
        checkOutAt: "2026-12-07T10:00:00Z",
        workDurationMinutes: 540,
        method: "barcode",
      },
    ];

    const result = calculatePayrollPeriod({
      startDate: "2026-12-07",
      endDate: "2026-12-12",
      employees: EMPLOYEES,
      attendanceRecords: attendance,
      operationsReports: [],
      rateConfigs: BASE_RATES,
      activityRules: BASE_RULES,
      calculatedBy: "HRD",
    });

    const emp1 = result.employeeSummaries.find((s) => s.employeeId === "EMP-001")!;
    const emp2 = result.employeeSummaries.find((s) => s.employeeId === "EMP-002")!;
    const emp3 = result.employeeSummaries.find((s) => s.employeeId === "EMP-003")!;

    expect(emp1.dailyMachineAmount).toBe(155000);
    expect(emp2.dailyMachineAmount).toBe(170000);
    expect(emp3.dailyMachineAmount).toBe(0);
    expect(emp3.status).toBe("pending_validation");
    expect(
      result.dailyEntries.find((e) => e.employeeId === "EMP-003")?.validationStatus,
    ).toBe("missing_rate");
  });

  it("3. calculates Borongan Kanji (1 kg, 1/2 kg, 2 kg) & Kayu Manis without auto-splitting to individuals", () => {
    const attendance: AttendanceRecord[] = [
      {
        id: "att-pw-1",
        employeeId: "EMP-001",
        divisionId: "production",
        productionTypeId: "tapioka-1kg",
        terminalId: "TERM-TAPIOKA-1KG-01",
        attendanceRole: "production_staff",
        workDate: "2026-12-08",
        scannedAt: "2026-12-08T01:00:00Z",
        checkInAt: "2026-12-08T01:00:00Z",
        checkOutAt: "2026-12-08T10:00:00Z",
        workDurationMinutes: 540,
        method: "barcode",
      },
      {
        id: "att-pw-2",
        employeeId: "EMP-003",
        divisionId: "production",
        productionTypeId: "tapioka-1kg",
        terminalId: "TERM-TAPIOKA-1KG-01",
        attendanceRole: "production_staff",
        workDate: "2026-12-08",
        scannedAt: "2026-12-08T01:00:00Z",
        checkInAt: "2026-12-08T01:00:00Z",
        checkOutAt: "2026-12-08T10:00:00Z",
        workDurationMinutes: 540,
        method: "barcode",
      },
    ];

    const tapiocaReport: OperationsReport = {
      id: "rep-tapioka-1",
      reportNumber: "PRD-20261208-001",
      reportName: "Produksi Tepung Tapioka",
      department: "Produksi",
      divisionId: "production",
      productionTypeId: "tapioka-1kg",
      reportDate: "2026-12-08",
      submittedBy: "SPV",
      status: "approved",
      createdAt: "2026-12-08T10:30:00Z",
      tapiocaProduction: {
        selectedProductTypes: [
          "Tepung Tapioka 1 kg",
          "Tepung Tapioka 500 gr",
          "Tepung Tapioka 2 kg",
          "Tepung Tapioka 200 gr",
        ],
        operatorNames: [],
        technicianNames: [],
        machineCounters: [],
        staffAssignments: [
          { name: "Andi", task: "packing", machineNumber: 1, sewingMachineNumber: null, color: null },
          { name: "Candra", task: "packing", machineNumber: 2, sewingMachineNumber: null, color: null },
        ],
        conveyorCounter: null,
        counterDifference: null,
        plasticRollKilograms: null,
        wasteTotals: {
          rejectSheets: null,
          wastePeKg: null,
          wasteCoverRollKg: null,
          wasteCardboardRollKg: null,
        },
        wasteRecords: [],
        products: [
          { productType: "Tepung Tapioka 1 kg", sacks: 200 }, // 200 * 455 = 91.000
          { productType: "Tepung Tapioka 500 gr", sacks: 100 }, // 100 * 565 = 56.500
          { productType: "Tepung Tapioka 2 kg", sacks: 50 }, // 50 * 538 = 26.900
          { productType: "Tepung Tapioka 200 gr", sacks: 40 }, // No rate -> blocked_missing_rate
        ],
        rawMaterials: [],
      },
    };

    const result = calculatePayrollPeriod({
      startDate: "2026-12-07",
      endDate: "2026-12-12",
      employees: EMPLOYEES,
      attendanceRecords: attendance,
      operationsReports: [tapiocaReport],
      manualPieceworkBatches: [
        {
          id: "manual-km-1",
          workDate: "2026-12-09",
          payrollScheme: "piecework_cinnamon",
          productVariant: "cinnamon_dus",
          productLabel: "Borongan Kayu Manis",
          outputQuantity: 10, // 10 * 38.400 = 384.000
          outputUnit: "dus",
          participantEmployeeIds: ["EMP-002", "EMP-003"],
          createdBy: "HRD",
        },
      ],
      rateConfigs: BASE_RATES,
      activityRules: BASE_RULES,
      calculatedBy: "HRD",
    });

    const b1kg = result.pieceworkBatches.find((b) => b.productVariant === "kanji_1kg")!;
    const b500 = result.pieceworkBatches.find((b) => b.productVariant === "kanji_500gr")!;
    const b2kg = result.pieceworkBatches.find((b) => b.productVariant === "kanji_2kg")!;
    const b200 = result.pieceworkBatches.find((b) => b.productVariant === "kanji_200gr")!;
    const bKm = result.pieceworkBatches.find((b) => b.productVariant === "cinnamon_dus")!;

    expect(b1kg.totalProductionValue).toBe(91000);
    expect(b500.totalProductionValue).toBe(56500);
    expect(b2kg.totalProductionValue).toBe(26900);
    expect(b200.allocationStatus).toBe("blocked_missing_rate");
    expect(bKm.totalProductionValue).toBe(384000);

    // Confirmed HRD rule: equal split across attending workers WITHOUT daily rounding
    expect(b1kg.allocationStatus).toBe("allocated");
    expect(b500.allocationStatus).toBe("allocated");
    expect(b2kg.allocationStatus).toBe("allocated");
    expect(bKm.allocationStatus).toBe("allocated");

    expect(b1kg.participants[0].allocatedAmount).toBe(45500); // 91.000 / 2
    expect(b500.participants[0].allocatedAmount).toBe(28250); // 56.500 / 2
    expect(b2kg.participants[0].allocatedAmount).toBe(13450); // 26.900 / 2
    expect(bKm.participants[0].allocatedAmount).toBe(192000); // 384.000 / 2

    // EMP-001 gets sum of allocated Kanji shares (45.500 + 28.250 + 13.450 = 87.200)
    // while b200 (missing rate) keeps status pending_validation
    const emp1 = result.employeeSummaries.find((s) => s.employeeId === "EMP-001")!;
    expect(emp1.pieceworkBatchCount).toBe(4);
    expect(emp1.pieceworkAllocatedAmount).toBe(87200);
    expect(emp1.totalConfirmedPay).toBe(87200);
    expect(emp1.status).toBe("pending_validation");
  });

  it("3b. matches HRD Excel scenario: Asrianti 11 Des 2026 Kanji 1 kg (6033 zak x Rp455 / 17 org) with rounding ONLY after Day 6", () => {
    const team17: Employee[] = [
      { id: "EMP-ASRI", barcode: "PGA-0101", name: "Asrianti", role: "Staff Produksi" },
      ...Array.from({ length: 16 }, (_, idx) => ({
        id: `EMP-T${String(idx + 2).padStart(2, "0")}`,
        barcode: `PGA-${String(idx + 102).padStart(4, "0")}`,
        name: `Pekerja ${idx + 2}`,
        role: "Staff Produksi",
      })),
    ];

    const dates = [
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ];

    // Verify single day (11 Des 2026): 6033 * 455 = 2.745.015 / 17 = 161.471,470588 (unrounded)
    const dailyGross = multiplyQuantityByRate(6033, 455);
    expect(dailyGross).toBe(2745015);
    const dailyPerWorker = dividePieceworkUnrounded(dailyGross, 17);
    expect(dailyPerWorker).toBeCloseTo(161471.470588, 5);

    // Verify 6 workdays accumulation WITHOUT per-day rounding, then rounded once at Day 6:
    // 6 * (2.745.015 / 17) = 968.828,823529 -> rounded = 968.829 (NOT 6 * 161.471 = 968.826!)
    const sixDayRaw = sumHighPrecisionMoney(Array(6).fill(dailyPerWorker));
    expect(sixDayRaw).toBeCloseTo(968828.823528, 4);
    expect(roundRupiah(sixDayRaw)).toBe(968829);

    // Run full Payroll Calculation Engine across 6 workdays for 17 workers including Asrianti
    const result = calculatePayrollPeriod({
      startDate: "2026-12-07",
      endDate: "2026-12-12",
      employees: team17,
      attendanceRecords: [],
      operationsReports: [],
      manualPieceworkBatches: dates.map((workDate, idx) => ({
        id: `batch-kanji-d${idx + 1}`,
        workDate,
        payrollScheme: "piecework_kanji",
        productVariant: "kanji_1kg",
        productLabel: "Borongan Kanji 1 kg",
        outputQuantity: 6033,
        outputUnit: "zak",
        participantEmployeeIds: team17.map((e) => e.id),
        createdBy: "HRD",
      })),
      rateConfigs: BASE_RATES,
      activityRules: BASE_RULES,
      calculatedBy: "HRD",
    });

    const dec11Batch = result.pieceworkBatches.find((b) => b.workDate === "2026-12-11")!;
    expect(dec11Batch.totalProductionValue).toBe(2745015);
    expect(dec11Batch.participants).toHaveLength(17);
    const asriantiDec11 = dec11Batch.participants.find((p) => p.employeeId === "EMP-ASRI")!;
    expect(asriantiDec11.allocatedAmount).toBeCloseTo(161471.470588, 5);

    const asriantiSummary = result.employeeSummaries.find((s) => s.employeeId === "EMP-ASRI")!;
    expect(asriantiSummary.pieceworkBatchCount).toBe(6);
    expect(asriantiSummary.pieceworkAllocatedAmount).toBeCloseTo(968828.823528, 4);
    expect(asriantiSummary.totalConfirmedPay).toBe(968829);
    expect(asriantiSummary.status).toBe("ready");
  });

  it("3c. combines Harian Biasa + Harian Mesin + Borongan Kanji in one employee's 6-day total pay based on actual jobs worked", () => {
    const team17: Employee[] = [
      { id: "EMP-001", barcode: "PGA-0001", name: "Andi", role: "Operator Mesin" },
      ...Array.from({ length: 16 }, (_, idx) => ({
        id: `EMP-X${String(idx + 2).padStart(2, "0")}`,
        barcode: `PGA-${String(idx + 202).padStart(4, "0")}`,
        name: `Tim ${idx + 2}`,
        role: "Staff Produksi",
      })),
    ];

    const result = calculatePayrollPeriod({
      startDate: "2026-12-07",
      endDate: "2026-12-12",
      employees: team17,
      attendanceRecords: [
        // Day 1: Harian Biasa (Cleaning) -> Rp131.000
        {
          id: "att-mix-1",
          employeeId: "EMP-001",
          divisionId: "operations",
          terminalId: "TERM-CLEANING-OPS-01",
          workDate: "2026-12-07",
          scannedAt: "2026-12-07T01:00:00Z",
          checkInAt: "2026-12-07T01:00:00Z",
          checkOutAt: "2026-12-07T10:00:00Z",
          workDurationMinutes: 540,
          method: "barcode",
        },
        // Day 2: Harian Mesin (Helper Gudang) -> Rp155.000 (EMP-001 personal rate)
        {
          id: "att-mix-2",
          employeeId: "EMP-001",
          divisionId: "operations",
          terminalId: "TERM-HELPER-GUDANG-01",
          workDate: "2026-12-08",
          scannedAt: "2026-12-08T01:00:00Z",
          checkInAt: "2026-12-08T01:00:00Z",
          checkOutAt: "2026-12-08T10:00:00Z",
          workDurationMinutes: 540,
          method: "barcode",
        },
      ],
      operationsReports: [],
      manualPieceworkBatches: [
        // Days 3..6: 4 days Borongan Kanji 1 kg (6033 zak * Rp455 / 17 = Rp161.471,470588/day)
        "2026-12-09",
        "2026-12-10",
        "2026-12-11",
        "2026-12-12",
      ].map((workDate, idx) => ({
        id: `mix-batch-${idx + 1}`,
        workDate,
        payrollScheme: "piecework_kanji" as const,
        productVariant: "kanji_1kg",
        productLabel: "Borongan Kanji 1 kg",
        outputQuantity: 6033,
        outputUnit: "zak" as const,
        participantEmployeeIds: team17.map((e) => e.id),
        createdBy: "HRD",
      })),
      rateConfigs: BASE_RATES,
      activityRules: BASE_RULES,
      calculatedBy: "HRD",
    });

    const emp1 = result.employeeSummaries.find((s) => s.employeeId === "EMP-001")!;
    // 131.000 + 155.000 + (4 * 161.471,470588 = 645.885,882352) = 931.885,882352 -> rounded = 931.886
    expect(emp1.dailyStandardAmount).toBe(131000);
    expect(emp1.dailyMachineAmount).toBe(155000);
    expect(emp1.pieceworkAllocatedAmount).toBeCloseTo(645885.882352, 4);
    expect(emp1.totalConfirmedPay).toBe(931886);
    expect(emp1.status).toBe("ready");
  });

  it("4. handles employee job transfers (same scheme = 1 day, cross-scheme = multi_activity_review) & different systems across different days", () => {
    const attendance: AttendanceRecord[] = [
      // Day 1 (EMP-001): Harian Biasa (Cleaning) -> Rp131.000
      {
        id: "att-d1",
        employeeId: "EMP-001",
        divisionId: "operations",
        terminalId: "TERM-CLEANING-OPS-01",
        workDate: "2026-12-07",
        scannedAt: "2026-12-07T01:00:00Z",
        checkInAt: "2026-12-07T01:00:00Z",
        checkOutAt: "2026-12-07T10:00:00Z",
        workDurationMinutes: 540,
        method: "barcode",
      },
      // Day 2 (EMP-001): Moves within SAME Harian Mesin scheme (Helper Gudang -> Forklift) => 1 day (Rp155.000), NOT 2x!
      {
        id: "att-d2-a",
        employeeId: "EMP-001",
        divisionId: "operations",
        terminalId: "TERM-HELPER-GUDANG-01",
        workDate: "2026-12-08",
        scannedAt: "2026-12-08T01:00:00Z",
        checkInAt: "2026-12-08T01:00:00Z",
        checkOutAt: "2026-12-08T05:00:00Z",
        workDurationMinutes: 240,
        method: "barcode",
      },
      {
        id: "att-d2-b",
        employeeId: "EMP-001",
        divisionId: "operations",
        terminalId: "TERM-FORKLIFT-01",
        workDate: "2026-12-08",
        scannedAt: "2026-12-08T05:05:00Z",
        checkInAt: "2026-12-08T05:05:00Z",
        checkOutAt: "2026-12-08T10:00:00Z",
        workDurationMinutes: 295,
        method: "barcode",
      },
      // Day 3 (EMP-001): Cross-scheme transfer (Cleaning -> Forklift) => flagged multi_activity_review
      {
        id: "att-d3-a",
        employeeId: "EMP-001",
        divisionId: "operations",
        terminalId: "TERM-CLEANING-OPS-01",
        workDate: "2026-12-09",
        scannedAt: "2026-12-09T01:00:00Z",
        checkInAt: "2026-12-09T01:00:00Z",
        checkOutAt: "2026-12-09T05:00:00Z",
        workDurationMinutes: 240,
        method: "barcode",
      },
      {
        id: "att-d3-b",
        employeeId: "EMP-001",
        divisionId: "operations",
        terminalId: "TERM-FORKLIFT-01",
        workDate: "2026-12-09",
        scannedAt: "2026-12-09T05:05:00Z",
        checkInAt: "2026-12-09T05:05:00Z",
        checkOutAt: "2026-12-09T10:00:00Z",
        workDurationMinutes: 295,
        method: "barcode",
      },
    ];

    const result = calculatePayrollPeriod({
      startDate: "2026-12-07",
      endDate: "2026-12-12",
      employees: EMPLOYEES,
      attendanceRecords: attendance,
      operationsReports: [],
      rateConfigs: BASE_RATES,
      activityRules: BASE_RULES,
      calculatedBy: "HRD",
    });

    const emp1 = result.employeeSummaries.find((s) => s.employeeId === "EMP-001")!;
    expect(emp1.dailyStandardDays).toBe(1);
    expect(emp1.dailyStandardAmount).toBe(131000);
    expect(emp1.dailyMachineDays).toBe(1);
    expect(emp1.dailyMachineAmount).toBe(155000);
    expect(emp1.totalConfirmedPay).toBe(286000);
    expect(emp1.pendingValidationCount).toBe(2); // 2 cross-scheme entries on Day 3

    const secondary = result.dailyEntries.find((e) => e.attendanceRecordId === "att-d2-b")!;
    expect(secondary.validationStatus).toBe("same_day_secondary_segment");
    expect(secondary.grossAmount).toBe(0);

    const crossA = result.dailyEntries.find((e) => e.attendanceRecordId === "att-d3-a")!;
    expect(crossA.validationStatus).toBe("multi_activity_review");
  });

  it("5. respects effective_from rate changes so prior dates keep old rate", () => {
    const ratesWithIncrease: PayrollRateConfig[] = [
      ...BASE_RATES,
      {
        id: "rate-daily-std-new",
        rateCategory: "daily_standard",
        code: "HARIAN-BIASA-NEW",
        label: "Harian Biasa Baru",
        employeeId: null,
        productVariant: null,
        unit: "hari",
        rateAmount: 145000,
        effectiveFrom: "2026-12-10",
        effectiveTo: null,
        isActive: true,
        notes: null,
        createdBy: "HRD",
        updatedBy: "HRD",
        createdAt: "2026-12-10T00:00:00Z",
        updatedAt: "2026-12-10T00:00:00Z",
      },
    ];

    const rateDec9 = resolveEffectiveRate(ratesWithIncrease, {
      rateCategory: "daily_standard",
      workDate: "2026-12-09",
    });
    const rateDec10 = resolveEffectiveRate(ratesWithIncrease, {
      rateCategory: "daily_standard",
      workDate: "2026-12-10",
    });

    expect(rateDec9?.rateAmount).toBe(131000);
    expect(rateDec10?.rateAmount).toBe(145000);
  });

  it("6. flags incomplete barcode check-out while accepting manual present attendance", () => {
    const attendance: AttendanceRecord[] = [
      {
        id: "att-open-1",
        employeeId: "EMP-001",
        divisionId: "operations",
        terminalId: "TERM-HELPER-GUDANG-01",
        workDate: "2026-12-07",
        scannedAt: "2026-12-07T01:00:00Z",
        checkInAt: "2026-12-07T01:00:00Z",
        // checkOutAt missing!
        method: "barcode",
      },
      {
        id: "att-manual-1",
        employeeId: "EMP-003",
        divisionId: "cleaning",
        attendanceStatus: "present",
        workDate: "2026-12-07",
        scannedAt: "2026-12-07T01:00:00Z",
        method: "manual",
      },
    ];

    const result = calculatePayrollPeriod({
      startDate: "2026-12-07",
      endDate: "2026-12-12",
      employees: EMPLOYEES,
      attendanceRecords: attendance,
      operationsReports: [],
      rateConfigs: BASE_RATES,
      activityRules: BASE_RULES,
      calculatedBy: "HRD",
    });

    const openEntry = result.dailyEntries.find((e) => e.attendanceRecordId === "att-open-1")!;
    expect(openEntry.validationStatus).toBe("incomplete_attendance");
    expect(openEntry.grossAmount).toBe(0);

    const manualEntry = result.dailyEntries.find((e) => e.attendanceRecordId === "att-manual-1")!;
    expect(manualEntry.validationStatus).toBe("valid");
    expect(manualEntry.grossAmount).toBe(131000);
  });
});

describe("Payroll RBAC (HRD, Manager, Developer) & Server Validation", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.OPERATIONS_AUTH_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";
    process.env.OPERATIONS_PASSWORD_DEV = "dev-pass-2026";
    process.env.OPERATIONS_PASSWORD_MANAGER = "mgr-pass-2026";
    process.env.OPERATIONS_PASSWORD_HRD = "hrd-pass-2026";
    process.env.OPERATIONS_PASSWORD_ADMIN = "adm-pass-2026";
    process.env.OPERATIONS_PASSWORD_SPV = "spv-pass-2026";
    process.env.OPERATIONS_PASSWORD_IT = "it-pass-2026";
    process.env.OPERATIONS_API_ALLOW_PROTECTED_PRODUCTION = "true";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("authenticates new HRD role and restricts /payroll strictly to developer, manager, and hrd", () => {
    expect(authenticateOperationsPassword("hrd-pass-2026")).toBe("hrd");

    expect(canRoleAccessPath("developer", "/payroll")).toBe(true);
    expect(canRoleAccessPath("manager", "/payroll")).toBe(true);
    expect(canRoleAccessPath("hrd", "/payroll")).toBe(true);
    expect(canRoleAccessPath("hrd", "/payroll/rates")).toBe(true);
    expect(canRoleAccessPath("hrd", "/master-data")).toBe(true);

    // Strictly blocked roles
    expect(canRoleAccessPath("production_spv", "/payroll")).toBe(false);
    expect(canRoleAccessPath("admin_staff", "/payroll")).toBe(false);
    expect(canRoleAccessPath("it", "/payroll")).toBe(false);
    expect(canRoleAccessPath(null, "/payroll")).toBe(false);

    // Only Manager & Developer can approve payroll
    expect(PAYROLL_APPROVE_ROLES).toEqual(["developer", "manager"]);
    expect(PAYROLL_ACCESS_ROLES).toEqual(["developer", "manager", "hrd"]);
  });

  it("enforces server-side API authorization (401 unauthenticated, 403 SPV/IT, 200 HRD/Manager)", () => {
    const unauthReq = new Request("http://localhost:3001/api/payroll/periods", {
      method: "GET",
    });
    const unauthRes = guardPayrollApiRequest(unauthReq);
    expect(unauthRes.error?.status).toBe(401);

    const spvToken = createOperationsSessionToken("production_spv")!;
    const spvReq = new Request("http://localhost:3001/api/payroll/periods", {
      method: "GET",
      headers: { cookie: `${operationsSessionCookie}=${spvToken}` },
    });
    expect(guardPayrollApiRequest(spvReq).error?.status).toBe(403);

    const itToken = createOperationsSessionToken("it")!;
    const itReq = new Request("http://localhost:3001/api/payroll/periods", {
      method: "GET",
      headers: { cookie: `${operationsSessionCookie}=${itToken}` },
    });
    expect(guardPayrollApiRequest(itReq).error?.status).toBe(403);

    const hrdToken = createOperationsSessionToken("hrd")!;
    const hrdReq = new Request("http://localhost:3001/api/payroll/periods", {
      method: "GET",
      headers: { cookie: `${operationsSessionCookie}=${hrdToken}` },
    });
    const hrdGuard = guardPayrollApiRequest(hrdReq);
    expect(hrdGuard.error).toBeNull();
    expect(hrdGuard.actor?.role).toBe("hrd");
  });

  it("validates rate, piecework, and revision status payloads safely", () => {
    expect(() =>
      validateCreateRatePayload({
        rateCategory: "daily_machine",
        code: "MESIN-1",
        label: "Mesin tanpa ID",
        unit: "hari",
        rateAmount: 150000,
        effectiveFrom: "2026-12-01",
      }),
    ).toThrow("ID Karyawan wajib diisi");

    expect(() =>
      validateTransitionPeriodStatusPayload({
        targetStatus: "revision_requested",
        reason: "",
      }),
    ).toThrow("Alasan pengembalian revisi wajib diisi");

    const manual = validateCreateManualPieceworkPayload({
      periodId: "11111111-1111-4111-8111-111111111111",
      workDate: "2026-12-08",
      payrollScheme: "piecework_cinnamon",
      productVariant: "cinnamon_dus",
      productLabel: "Borongan Kayu Manis",
      outputQuantity: 12,
      outputUnit: "dus",
      participantEmployeeIds: ["EMP-001", "EMP-001", "EMP-002"],
    });
    expect(manual.participantEmployeeIds).toEqual(["EMP-001", "EMP-002"]);
  });

  it("calculates manual test presets identically to HRD Excel rules and sanitizes CSV", () => {
    const singleDay = calculateManualPayrollTest(createAsriantiSingleDayPreset());
    expect(singleDay.batches[0].totalProductionValue).toBe(2_745_015);
    expect(singleDay.batches[0].perWorkerUnrounded).toBeCloseTo(161_471.470588, 5);
    expect(singleDay.employees[0].totalRoundedPay).toBe(161_471);
    expect(singleDay.employees[0].excelMatchStatus).toBe("match");

    const sixDays = calculateManualPayrollTest(createAsriantiSixDaysPreset());
    expect(sixDays.employees[0].pieceworkUnroundedAmount).toBeCloseTo(
      968_828.823528,
      4,
    );
    expect(sixDays.employees[0].totalRoundedPay).toBe(968_829);
    expect(sixDays.employees[0].excelMatchStatus).toBe("match");

    const mixedDataset = createMixedActivitiesPreset();
    const mixed = calculateManualPayrollTest(mixedDataset);
    expect(mixed.employees.map((e) => e.totalRoundedPay)).toEqual([
      926_886,
      990_000,
      786_000,
    ]);
    expect(mixed.employees.every((e) => e.excelMatchStatus === "match")).toBe(true);

    // CSV formula injection sanitization
    expect(sanitizeCsvCell("=SUM(A1:A5)")).toBe("'=SUM(A1:A5)");
    expect(sanitizeCsvCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    const csv = buildManualTestCsv(mixedDataset, mixed);
    expect(csv).toContain("Asrianti");
    expect(csv).toContain("926886");
  });

  it("calculates same-day position transfer scenarios accurately (same-scheme, cross-daily prorata, daily-to-piecework, and HRD hold)", () => {
    const transferDataset = createPositionTransferPreset();
    const res = calculateManualPayrollTest(transferDataset);

    // 1. Andi: Helper Gudang -> Forklift (same scheme Harian Mesin) = 1 full day Rp150.000 (anti double count)
    const andi = res.employees.find((e) => e.employeeId === "TEST-ANDI")!;
    expect(andi.dailyMachineDays).toBe(1);
    expect(andi.dailyMachineAmount).toBe(150_000);
    expect(andi.totalRoundedPay).toBe(150_000);
    expect(andi.transferCount).toBe(1);
    expect(andi.excelMatchStatus).toBe("match");

    // 2. Dina: Kebersihan (08:00-12:00 = 4/9 day @ 131.000) -> Helper Gudang (12:00-17:00 = 5/9 day @ 150.000)
    // = 58.222,222222 + 83.333,333333 = 141.555,555555 -> Rp141.556
    const dina = res.employees.find((e) => e.employeeId === "TEST-DINA")!;
    expect(dina.totalRawPay).toBeCloseTo(141_555.555555, 4);
    expect(dina.totalRoundedPay).toBe(141_556);
    expect(dina.excelMatchStatus).toBe("match");

    // 3. Asrianti: Operator Mesin (08:00-11:00 = 3/9 day @ 150.000 = 50.000) -> Borongan Kanji 1 kg (161.471,470588)
    // = 211.471,470588 -> Rp211.471
    const asri = res.employees.find((e) => e.employeeId === "TEST-ASRIANTI")!;
    expect(asri.dailyMachineAmount).toBe(50_000);
    expect(asri.pieceworkUnroundedAmount).toBeCloseTo(161_471.470588, 5);
    expect(asri.totalRoundedPay).toBe(211_471);
    expect(asri.excelMatchStatus).toBe("match");

    // 4. Highest rate & pending_hrd_review rules
    const holdRes = calculateManualPayrollTest({
      ...transferDataset,
      transfers: [
        {
          ...transferDataset.transfers[1],
          rule: "pending_hrd_review",
        },
        {
          ...transferDataset.transfers[1],
          id: "tr-highest",
          employeeId: "TEST-ANDI",
          rule: "highest_rate",
        },
      ],
    });
    const dinaHold = holdRes.employees.find((e) => e.employeeId === "TEST-DINA")!;
    expect(dinaHold.totalRoundedPay).toBe(0);
    expect(dinaHold.pendingReviewCount).toBe(1);

    const andiHighest = holdRes.employees.find((e) => e.employeeId === "TEST-ANDI")!;
    expect(andiHighest.totalRoundedPay).toBe(150_000);
  });

  it("restricts /payroll/manual-test exclusively to developer role", () => {
    expect(canRoleAccessPath("developer", "/payroll/manual-test")).toBe(true);
    expect(canRoleAccessPath("manager", "/payroll/manual-test")).toBe(false);
    expect(canRoleAccessPath("hrd", "/payroll/manual-test")).toBe(false);
    expect(canRoleAccessPath("admin_staff", "/payroll/manual-test")).toBe(false);
    expect(canRoleAccessPath("production_spv", "/payroll/manual-test")).toBe(false);
    expect(canRoleAccessPath("it", "/payroll/manual-test")).toBe(false);
    expect(canRoleAccessPath(null, "/payroll/manual-test")).toBe(false);
  });

  it("estimates ongoing today shift pay in live mode while keeping official calculation strict", () => {
    const attendance: AttendanceRecord[] = [
      {
        id: "att-live-awal",
        employeeId: "EMP-003",
        divisionId: "operations",
        terminalId: "TERM-GENERAL-01",
        workDate: "2026-12-19",
        scannedAt: "2026-12-19T00:00:00Z",
        checkInAt: "2026-12-19T00:00:00Z",
        method: "barcode",
      },
      {
        id: "att-live-kbr",
        employeeId: "EMP-003",
        divisionId: "operations",
        terminalId: "TERM-CLEANING-OPS-01",
        workDate: "2026-12-19",
        scannedAt: "2026-12-19T00:10:00Z",
        checkInAt: "2026-12-19T00:10:00Z",
        // Still working today (checkOutAt not yet recorded)
        method: "barcode",
      },
      {
        id: "att-prev-day-kbr",
        employeeId: "EMP-003",
        divisionId: "operations",
        terminalId: "TERM-CLEANING-OPS-01",
        workDate: "2026-12-18",
        scannedAt: "2026-12-18T00:10:00Z",
        checkInAt: "2026-12-18T00:10:00Z",
        checkOutAt: "2026-12-18T09:00:00Z",
        workDurationMinutes: 530,
        method: "barcode",
      },
    ];

    // 1. Official mode (today only): ongoing shift without check-out remains Rp0 (incomplete_attendance)
    const officialToday = calculatePayrollPeriod({
      startDate: "2026-12-19",
      endDate: "2026-12-19",
      employees: EMPLOYEES,
      attendanceRecords: attendance,
      operationsReports: [],
      rateConfigs: BASE_RATES,
      activityRules: BASE_RULES,
      calculatedBy: "HRD",
    });
    expect(officialToday.employeeSummaries[0].totalConfirmedPay).toBe(0);
    expect(officialToday.dailyEntries[0].validationStatus).toBe(
      "incomplete_attendance",
    );

    // 2. Live estimate mode (today only): immediately estimates Rp131.000 and marks isOngoingEstimate
    const liveToday = calculatePayrollPeriod({
      startDate: "2026-12-19",
      endDate: "2026-12-19",
      employees: EMPLOYEES,
      attendanceRecords: attendance,
      operationsReports: [],
      rateConfigs: BASE_RATES,
      activityRules: BASE_RULES,
      calculatedBy: "Estimasi Live",
      includeOngoingAttendanceEstimate: true,
    });
    expect(liveToday.employeeSummaries[0].totalConfirmedPay).toBe(131000);
    expect(liveToday.dailyEntries[0].isOngoingEstimate).toBe(true);

    // 3. Live estimate mode (date range 18-19 Des): totals both days (Rp262.000)
    const liveRange = calculatePayrollPeriod({
      startDate: "2026-12-18",
      endDate: "2026-12-19",
      employees: EMPLOYEES,
      attendanceRecords: attendance,
      operationsReports: [],
      rateConfigs: BASE_RATES,
      activityRules: BASE_RULES,
      calculatedBy: "Estimasi Live",
      includeOngoingAttendanceEstimate: true,
    });
    expect(liveRange.employeeSummaries[0].dailyStandardDays).toBe(2);
    expect(liveRange.employeeSummaries[0].totalConfirmedPay).toBe(262000);
  });

  it("calculates Packing, Tumpah, and Pallet Hasil roles on Tapioka lines as Borongan Kanji (piecework_kanji)", () => {
    const packingAndTumpahRules: PayrollActivityRule[] = [
      ...BASE_RULES,
      {
        id: "rule-tapioka-1kg-packing",
        ruleCode: "RULE-TAPIOKA-1KG-PACKING",
        label: "Packing Tapioka 1 kg",
        divisionId: "production",
        terminalId: null,
        productionTypeId: "tapioka-1kg",
        attendanceRole: "packing",
        payrollScheme: "piecework_kanji",
        priority: 50,
        isActive: true,
        notes: null,
        updatedBy: "Sistem",
        updatedAt: "2026-12-19T00:00:00Z",
      },
      {
        id: "rule-tapioka-1kg-tumpah",
        ruleCode: "RULE-TAPIOKA-1KG-TUMPAH",
        label: "Tumpah Tapioka 1 kg",
        divisionId: "production",
        terminalId: null,
        productionTypeId: "tapioka-1kg",
        attendanceRole: "tumpah",
        payrollScheme: "piecework_kanji",
        priority: 50,
        isActive: true,
        notes: null,
        updatedBy: "Sistem",
        updatedAt: "2026-12-19T00:00:00Z",
      },
      {
        id: "rule-tapioka-1kg-pallet-output",
        ruleCode: "RULE-TAPIOKA-1KG-PALLET-OUTPUT",
        label: "Pallet Hasil Tapioka 1 kg",
        divisionId: "production",
        terminalId: null,
        productionTypeId: "tapioka-1kg",
        attendanceRole: "pallet_output",
        payrollScheme: "piecework_kanji",
        priority: 50,
        isActive: true,
        notes: null,
        updatedBy: "Sistem",
        updatedAt: "2026-12-19T00:00:00Z",
      },
    ];

    const attendance: AttendanceRecord[] = [
      {
        id: "att-pack-1",
        employeeId: "EMP-001",
        divisionId: "production",
        productionTypeId: "tapioka-1kg",
        terminalId: "TERM-TAPIOKA-1KG-01",
        attendanceRole: "packing",
        workDate: "2026-12-19",
        scannedAt: "2026-12-19T00:00:00Z",
        checkInAt: "2026-12-19T00:00:00Z",
        checkOutAt: "2026-12-19T09:00:00Z",
        workDurationMinutes: 540,
        method: "barcode",
      },
      {
        id: "att-tumpah-1",
        employeeId: "EMP-002",
        divisionId: "production",
        productionTypeId: "tapioka-1kg",
        terminalId: "TERM-TAPIOKA-1KG-01",
        attendanceRole: "tumpah",
        workDate: "2026-12-19",
        scannedAt: "2026-12-19T00:00:00Z",
        checkInAt: "2026-12-19T00:00:00Z",
        checkOutAt: "2026-12-19T09:00:00Z",
        workDurationMinutes: 540,
        method: "barcode",
      },
      {
        id: "att-pallet-out-1",
        employeeId: "EMP-003",
        divisionId: "production",
        productionTypeId: "tapioka-1kg",
        terminalId: "TERM-TAPIOKA-1KG-01",
        attendanceRole: "pallet_output",
        workDate: "2026-12-19",
        scannedAt: "2026-12-19T00:00:00Z",
        checkInAt: "2026-12-19T00:00:00Z",
        checkOutAt: "2026-12-19T09:00:00Z",
        workDurationMinutes: 540,
        method: "barcode",
      },
    ];

    const tapiocaReport: OperationsReport = {
      id: "rep-tapioka-pt-1",
      reportNumber: "PRD-20261219-001",
      reportName: "Produksi Tepung Tapioka 1 kg",
      department: "Produksi",
      divisionId: "production",
      productionTypeId: "tapioka-1kg",
      reportDate: "2026-12-19",
      submittedBy: "SPV",
      status: "approved",
      createdAt: "2026-12-19T10:00:00Z",
      tapiocaProduction: {
        selectedProductTypes: ["Tepung Tapioka 1 kg"],
        operatorNames: [],
        technicianNames: [],
        machineCounters: [],
        staffAssignments: [
          { name: "Andi", task: "packing", machineNumber: null, sewingMachineNumber: 1, color: "merah" },
          { name: "Budi", task: "tumpah", machineNumber: 1, sewingMachineNumber: null, color: null },
          { name: "Candra", task: "pallet_output", machineNumber: null, sewingMachineNumber: null, color: null },
        ],
        conveyorCounter: null,
        counterDifference: null,
        plasticRollKilograms: null,
        wasteTotals: {
          rejectSheets: null,
          wastePeKg: null,
          wasteCoverRollKg: null,
          wasteCardboardRollKg: null,
        },
        wasteRecords: [],
        products: [{ productType: "Tepung Tapioka 1 kg", sacks: 600 }], // 600 * 455 = 273.000 / 3 = 91.000
        rawMaterials: [],
      },
    };

    const result = calculatePayrollPeriod({
      startDate: "2026-12-19",
      endDate: "2026-12-19",
      employees: EMPLOYEES,
      attendanceRecords: attendance,
      operationsReports: [tapiocaReport],
      rateConfigs: BASE_RATES,
      activityRules: packingAndTumpahRules,
      calculatedBy: "HRD",
    });

    expect(result.pieceworkBatches).toHaveLength(1);
    expect(result.pieceworkBatches[0].totalProductionValue).toBe(273000);
    expect(result.pieceworkBatches[0].participants).toHaveLength(3);
    const emp1 = result.employeeSummaries.find((s) => s.employeeId === "EMP-001")!;
    const emp2 = result.employeeSummaries.find((s) => s.employeeId === "EMP-002")!;
    const emp3 = result.employeeSummaries.find((s) => s.employeeId === "EMP-003")!;
    expect(emp1.pieceworkAllocatedAmount).toBe(91000);
    expect(emp2.pieceworkAllocatedAmount).toBe(91000);
    expect(emp3.pieceworkAllocatedAmount).toBe(91000);
    expect(emp3.totalConfirmedPay).toBe(91000);

    // Verify Pallet Bahan Baku & Sagu Packing on production lines are Harian Biasa (daily_standard = Rp131.000), NOT Borongan
    const palletMaterialRules: PayrollActivityRule[] = [
      ...packingAndTumpahRules,
      {
        id: "rule-prod-pallet-material",
        ruleCode: "RULE-PROD-PALLET-MATERIAL",
        label: "Pallet Bahan Baku (Produksi)",
        divisionId: "production",
        terminalId: null,
        productionTypeId: null,
        attendanceRole: "pallet_material",
        payrollScheme: "daily_standard",
        priority: 40,
        isActive: true,
        notes: null,
        updatedBy: "Sistem",
        updatedAt: "2026-12-19T00:00:00Z",
      },
      {
        id: "rule-sagu-packing",
        ruleCode: "RULE-SAGU-PACKING",
        label: "Packing Sagu",
        divisionId: "production",
        terminalId: null,
        productionTypeId: "sagu",
        attendanceRole: "packing",
        payrollScheme: "daily_standard",
        priority: 50,
        isActive: true,
        notes: null,
        updatedBy: "Sistem",
        updatedAt: "2026-12-19T00:00:00Z",
      },
    ];
    const palletMaterialResult = calculatePayrollPeriod({
      startDate: "2026-12-19",
      endDate: "2026-12-19",
      employees: EMPLOYEES,
      attendanceRecords: [
        {
          id: "att-pallet-mat-1",
          employeeId: "EMP-001",
          divisionId: "production",
          productionTypeId: "tapioka-1kg",
          terminalId: "TERM-TAPIOKA-1KG-01",
          attendanceRole: "pallet_material",
          workDate: "2026-12-19",
          scannedAt: "2026-12-19T00:00:00Z",
          checkInAt: "2026-12-19T00:00:00Z",
          checkOutAt: "2026-12-19T04:00:00Z",
          workDurationMinutes: 240,
          method: "barcode",
        },
        {
          id: "att-sagu-pack-1",
          employeeId: "EMP-001",
          divisionId: "production",
          productionTypeId: "sagu",
          terminalId: "TERM-SAGU-01",
          attendanceRole: "packing",
          workDate: "2026-12-19",
          scannedAt: "2026-12-19T04:05:00Z",
          checkInAt: "2026-12-19T04:05:00Z",
          checkOutAt: "2026-12-19T09:00:00Z",
          workDurationMinutes: 295,
          method: "barcode",
        },
      ],
      operationsReports: [],
      rateConfigs: BASE_RATES,
      activityRules: palletMaterialRules,
      calculatedBy: "HRD",
    });
    const emp1Daily = palletMaterialResult.employeeSummaries.find(
      (s) => s.employeeId === "EMP-001",
    )!;
    // Same-day transfer between Pallet Bahan Baku & Packing Sagu (both daily_standard) -> 1 day Rp131.000, status ready
    expect(emp1Daily.dailyStandardDays).toBe(1);
    expect(emp1Daily.dailyStandardAmount).toBe(131000);
    expect(emp1Daily.pieceworkAllocatedAmount).toBe(0);
    expect(emp1Daily.totalConfirmedPay).toBe(131000);
    expect(emp1Daily.status).toBe("ready");
  });

  it("calculates Checker (TERM-CHECKER-01) at Rp136.000/hari and line-free Teknisi (TERM-TECHNICIAN-01) as daily_machine", () => {
    const extendedRates: PayrollRateConfig[] = [
      ...BASE_RATES,
      {
        id: "rate-daily-checker",
        rateCategory: "daily_standard",
        code: "HARIAN-CHECKER",
        label: "Tarif Harian Checker",
        employeeId: null,
        productVariant: "checker",
        unit: "hari",
        rateAmount: 136000,
        effectiveFrom: "2026-01-01",
        effectiveTo: null,
        isActive: true,
        notes: null,
        createdBy: "HRD",
        updatedBy: "HRD",
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      },
    ];
    const extendedRules: PayrollActivityRule[] = [
      ...BASE_RULES,
      {
        id: "rule-ops-technician",
        ruleCode: "RULE-OPS-TECHNICIAN",
        label: "Teknisi (Bebas Lini)",
        divisionId: "operations",
        terminalId: "TERM-TECHNICIAN-01",
        productionTypeId: null,
        attendanceRole: null,
        payrollScheme: "daily_machine",
        priority: 26,
        isActive: true,
        notes: null,
        updatedBy: "Sistem",
        updatedAt: "2026-12-24T00:00:00Z",
      },
      {
        id: "rule-ops-checker",
        ruleCode: "RULE-OPS-CHECKER",
        label: "Checker",
        divisionId: "operations",
        terminalId: "TERM-CHECKER-01",
        productionTypeId: null,
        attendanceRole: null,
        payrollScheme: "daily_standard",
        priority: 34,
        isActive: true,
        notes: null,
        updatedBy: "Sistem",
        updatedAt: "2026-12-24T00:00:00Z",
      },
    ];

    // Verify resolveEffectiveRate isolates checker variant from standard daily_standard
    expect(
      resolveEffectiveRate(extendedRates, {
        rateCategory: "daily_standard",
        workDate: "2026-12-24",
        productVariant: "checker",
      })?.rateAmount,
    ).toBe(136000);
    expect(
      resolveEffectiveRate(extendedRates, {
        rateCategory: "daily_standard",
        workDate: "2026-12-24",
      })?.rateAmount,
    ).toBe(131000);

    // Verify validation allows optional productVariant on daily_standard
    const checkerRatePayload = validateCreateRatePayload({
      rateCategory: "daily_standard",
      code: "HARIAN-CHECKER",
      label: "Tarif Harian Checker",
      productVariant: "checker",
      unit: "hari",
      rateAmount: 136000,
      effectiveFrom: "2026-01-01",
      reason: "Tarif baru checker",
    });
    expect(checkerRatePayload.productVariant).toBe("checker");
    expect(checkerRatePayload.rateAmount).toBe(136000);

    const result = calculatePayrollPeriod({
      startDate: "2026-12-24",
      endDate: "2026-12-24",
      employees: EMPLOYEES,
      attendanceRecords: [
        // EMP-001 works as line-free Teknisi (TERM-TECHNICIAN-01) -> daily_machine Rp155.000
        {
          id: "att-tek-1",
          employeeId: "EMP-001",
          divisionId: "operations",
          terminalId: "TERM-TECHNICIAN-01",
          workDate: "2026-12-24",
          scannedAt: "2026-12-24T00:00:00Z",
          checkInAt: "2026-12-24T00:00:00Z",
          checkOutAt: "2026-12-24T08:00:00Z",
          workDurationMinutes: 480,
          method: "barcode",
        },
        // EMP-002 works as Checker (TERM-CHECKER-01) -> daily_standard variant checker Rp136.000
        {
          id: "att-chk-1",
          employeeId: "EMP-002",
          divisionId: "operations",
          terminalId: "TERM-CHECKER-01",
          workDate: "2026-12-24",
          scannedAt: "2026-12-24T00:00:00Z",
          checkInAt: "2026-12-24T00:00:00Z",
          checkOutAt: "2026-12-24T08:00:00Z",
          workDurationMinutes: 480,
          method: "barcode",
        },
        // EMP-003 works as regular Kebersihan (TERM-CLEANING-OPS-01) -> daily_standard Rp131.000
        {
          id: "att-cln-1",
          employeeId: "EMP-003",
          divisionId: "operations",
          terminalId: "TERM-CLEANING-OPS-01",
          workDate: "2026-12-24",
          scannedAt: "2026-12-24T00:00:00Z",
          checkInAt: "2026-12-24T00:00:00Z",
          checkOutAt: "2026-12-24T08:00:00Z",
          workDurationMinutes: 480,
          method: "barcode",
        },
      ],
      operationsReports: [],
      rateConfigs: extendedRates,
      activityRules: extendedRules,
      calculatedBy: "HRD",
    });

    const emp1 = result.employeeSummaries.find((s) => s.employeeId === "EMP-001")!;
    const emp2 = result.employeeSummaries.find((s) => s.employeeId === "EMP-002")!;
    const emp3 = result.employeeSummaries.find((s) => s.employeeId === "EMP-003")!;

    expect(emp1.dailyMachineDays).toBe(1);
    expect(emp1.dailyMachineAmount).toBe(155000);
    expect(emp1.totalConfirmedPay).toBe(155000);
    expect(emp1.status).toBe("ready");

    expect(emp2.dailyStandardDays).toBe(1);
    expect(emp2.dailyStandardAmount).toBe(136000);
    expect(emp2.totalConfirmedPay).toBe(136000);
    expect(emp2.status).toBe("ready");

    expect(emp3.dailyStandardDays).toBe(1);
    expect(emp3.dailyStandardAmount).toBe(131000);
    expect(emp3.totalConfirmedPay).toBe(131000);
    expect(emp3.status).toBe("ready");
  });

  it("calculates Borongan Kayu Manis from approved cinnamonProduction report and line-free Pallet Bahan Baku as daily_standard", () => {
    const cinnamonRules: PayrollActivityRule[] = [
      ...BASE_RULES,
      {
        id: "rule-ops-pallet-material",
        ruleCode: "RULE-OPS-PALLET-MATERIAL",
        label: "Pallet Bahan Baku (Umum / Tanpa Lini)",
        divisionId: null,
        terminalId: "TERM-PALLET-MATERIAL-01",
        productionTypeId: null,
        attendanceRole: null,
        payrollScheme: "daily_standard",
        priority: 32,
        isActive: true,
        notes: null,
        updatedBy: "Sistem",
        updatedAt: "2026-12-26T00:00:00Z",
      },
      {
        id: "rule-kayu-manis-packing",
        ruleCode: "RULE-KAYU-MANIS-PACKING",
        label: "Packing — Produksi Kayu Manis",
        divisionId: "production",
        terminalId: null,
        productionTypeId: "kayu-manis",
        attendanceRole: "packing",
        payrollScheme: "piecework_cinnamon",
        priority: 48,
        isActive: true,
        notes: null,
        updatedBy: "Sistem",
        updatedAt: "2026-12-26T00:00:00Z",
      },
    ];

    const result = calculatePayrollPeriod({
      startDate: "2026-12-26",
      endDate: "2026-12-26",
      employees: EMPLOYEES,
      attendanceRecords: [
        // EMP-001 & EMP-002 pack Kayu Manis (piecework_cinnamon)
        {
          id: "att-km-1",
          employeeId: "EMP-001",
          divisionId: "production",
          productionTypeId: "kayu-manis",
          terminalId: "TERM-KAYU-MANIS-01",
          attendanceRole: "packing",
          workDate: "2026-12-26",
          scannedAt: "2026-12-26T00:00:00Z",
          checkInAt: "2026-12-26T00:00:00Z",
          checkOutAt: "2026-12-26T08:00:00Z",
          workDurationMinutes: 480,
          method: "barcode",
        },
        {
          id: "att-km-2",
          employeeId: "EMP-002",
          divisionId: "production",
          productionTypeId: "kayu-manis",
          terminalId: "TERM-KAYU-MANIS-01",
          attendanceRole: "packing",
          workDate: "2026-12-26",
          scannedAt: "2026-12-26T00:00:00Z",
          checkInAt: "2026-12-26T00:00:00Z",
          checkOutAt: "2026-12-26T08:00:00Z",
          workDurationMinutes: 480,
          method: "barcode",
        },
        // EMP-003 works line-free Pallet Bahan Baku (TERM-PALLET-MATERIAL-01) -> daily_standard Rp131.000
        {
          id: "att-plb-1",
          employeeId: "EMP-003",
          divisionId: "operations",
          terminalId: "TERM-PALLET-MATERIAL-01",
          workDate: "2026-12-26",
          scannedAt: "2026-12-26T00:00:00Z",
          checkInAt: "2026-12-26T00:00:00Z",
          checkOutAt: "2026-12-26T08:00:00Z",
          workDurationMinutes: 480,
          method: "barcode",
        },
      ],
      operationsReports: [
        {
          id: "rep-km-1",
          reportNumber: "PRD-KYM-001",
          reportName: "Laporan Harian Kayu Manis",
          department: "Produksi",
          divisionId: "production",
          productionTypeId: "kayu-manis",
          reportTypeSlug: "kayu-manis",
          reportDate: "2026-12-26",
          submittedBy: "SPV Produksi",
          status: "approved",
          createdAt: "2026-12-26T09:00:00Z",
          cinnamonProduction: {
            operatorNames: ["Andi"],
            technicianNames: [],
            machineCounters: [{ machineNumber: 1, counter: 1200 }],
            productionStaffNames: ["Andi", "Budi"],
            rollCounts: [2],
            rollWeightsKg: [15.5],
            responsibleName: "",
            products: [
              { productType: "Kayu Manis Jangkar", dus: 6 },
              { productType: "Bumbu Spekuk Cap Jangkar", dus: 4 },
            ],
            rawMaterials: [
              { materialType: "Kayu Manis", kilograms: 40 },
              { materialType: "Cengkeh", kilograms: 10 },
              { materialType: "Pala", kilograms: 8 },
              { materialType: "Kapulaga", kilograms: 5 },
            ],
          },
        },
      ],
      rateConfigs: BASE_RATES,
      activityRules: cinnamonRules,
      calculatedBy: "HRD",
    });

    // 6 + 4 = 10 dus * Rp38.400 = Rp384.000 split equally between 2 workers -> Rp192.000 each
    expect(result.pieceworkBatches).toHaveLength(2);
    const emp1 = result.employeeSummaries.find((s) => s.employeeId === "EMP-001")!;
    const emp2 = result.employeeSummaries.find((s) => s.employeeId === "EMP-002")!;
    const emp3 = result.employeeSummaries.find((s) => s.employeeId === "EMP-003")!;

    expect(emp1.pieceworkAllocatedAmount).toBe(192000);
    expect(emp1.totalConfirmedPay).toBe(192000);
    expect(emp2.pieceworkAllocatedAmount).toBe(192000);
    expect(emp2.totalConfirmedPay).toBe(192000);

    expect(emp3.dailyStandardDays).toBe(1);
    expect(emp3.dailyStandardAmount).toBe(131000);
    expect(emp3.totalConfirmedPay).toBe(131000);
  });

  it("excludes cleaning pay for male (Laki-laki) employees while still paying female employees and other paid roles on the same day", () => {
    const genderedEmployees: Employee[] = [
      {
        id: "EMP-001",
        barcode: "PGA-0001",
        name: "Andi",
        role: "Staff Produksi",
        gender: "Laki-laki",
      },
      {
        id: "EMP-002",
        barcode: "PGA-0002",
        name: "Budi",
        role: "Operator Mesin",
        gender: "Laki-laki",
      },
      {
        id: "EMP-003",
        barcode: "PGA-0003",
        name: "Siti",
        role: "Petugas Kebersihan",
        gender: "Perempuan",
      },
    ];

    const attendance: AttendanceRecord[] = [
      // EMP-001 (Laki-laki) on Cleaning Ops terminal -> NOT counted (Rp 0)
      {
        id: "att-cln-male-1",
        employeeId: "EMP-001",
        divisionId: "operations",
        terminalId: "TERM-CLEANING-OPS-01",
        workDate: "2026-12-28",
        scannedAt: "2026-12-28T00:00:00Z",
        checkInAt: "2026-12-28T00:00:00Z",
        checkOutAt: "2026-12-28T08:00:00Z",
        workDurationMinutes: 480,
        method: "barcode",
      },
      // EMP-002 (Laki-laki) on Cleaning division AND Operator Mesin same day -> Cleaning ignored, Operator Mesin paid normally (no cross-scheme conflict)
      {
        id: "att-cln-male-2",
        employeeId: "EMP-002",
        divisionId: "cleaning",
        terminalId: "TERM-CLEANING-01",
        workDate: "2026-12-28",
        scannedAt: "2026-12-28T00:00:00Z",
        checkInAt: "2026-12-28T00:00:00Z",
        checkOutAt: "2026-12-28T02:00:00Z",
        workDurationMinutes: 120,
        method: "barcode",
      },
      {
        id: "att-op-male-2",
        employeeId: "EMP-002",
        divisionId: "production",
        productionTypeId: "sagu",
        terminalId: "TERM-SAGU-01",
        attendanceRole: "machine_operator",
        workDate: "2026-12-28",
        scannedAt: "2026-12-28T02:00:00Z",
        checkInAt: "2026-12-28T02:00:00Z",
        checkOutAt: "2026-12-28T08:00:00Z",
        workDurationMinutes: 360,
        method: "barcode",
      },
      // EMP-003 (Perempuan) on Cleaning Ops terminal -> paid normally Rp 131.000
      {
        id: "att-cln-female-3",
        employeeId: "EMP-003",
        divisionId: "operations",
        terminalId: "TERM-CLEANING-OPS-01",
        workDate: "2026-12-28",
        scannedAt: "2026-12-28T00:00:00Z",
        checkInAt: "2026-12-28T00:00:00Z",
        checkOutAt: "2026-12-28T08:00:00Z",
        workDurationMinutes: 480,
        method: "barcode",
      },
    ];

    const result = calculatePayrollPeriod({
      startDate: "2026-12-28",
      endDate: "2026-12-28",
      employees: genderedEmployees,
      attendanceRecords: attendance,
      operationsReports: [],
      rateConfigs: BASE_RATES,
      activityRules: BASE_RULES,
      calculatedBy: "HRD",
      includeOngoingAttendanceEstimate: true,
    });

    // EMP-001 (Laki-laki, only Cleaning) has no payable summary and 0 daily entries
    expect(result.employeeSummaries.find((s) => s.employeeId === "EMP-001")).toBeUndefined();
    expect(result.dailyEntries.filter((e) => e.employeeId === "EMP-001")).toHaveLength(0);

    // EMP-002 (Laki-laki, Cleaning + Operator Mesin) only gets Operator Mesin pay, ready without conflict
    const emp2 = result.employeeSummaries.find((s) => s.employeeId === "EMP-002")!;
    expect(emp2.dailyStandardDays).toBe(0);
    expect(emp2.dailyStandardAmount).toBe(0);
    expect(emp2.dailyMachineDays).toBe(1);
    expect(emp2.dailyMachineAmount).toBe(170000);
    expect(emp2.totalConfirmedPay).toBe(170000);
    expect(emp2.status).toBe("ready");

    // EMP-003 (Perempuan, Cleaning) gets daily_standard Rp 131.000
    const emp3 = result.employeeSummaries.find((s) => s.employeeId === "EMP-003")!;
    expect(emp3.dailyStandardDays).toBe(1);
    expect(emp3.dailyStandardAmount).toBe(131000);
    expect(emp3.totalConfirmedPay).toBe(131000);
    expect(emp3.status).toBe("ready");

    // Info warnings emitted for both male cleaning exclusions
    const excludedWarnings = result.warnings.filter(
      (w) => w.code === "male_cleaning_excluded",
    );
    expect(excludedWarnings).toHaveLength(2);
    expect(excludedWarnings.map((w) => w.employeeId).sort()).toEqual([
      "EMP-001",
      "EMP-002",
    ]);
  });
});
