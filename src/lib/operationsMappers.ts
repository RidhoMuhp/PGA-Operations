import {
  isMachineUsageVariant,
  threadColors,
  type MachineStockUsage,
  type MachineThreadUsage,
} from "@/types/threadUsage";
import type { WasteMaterialItem } from "@/types/wasteMaterial";
import {
  AttendanceRecord,
  AttendanceTerminal,
  Employee,
  OperationsReport,
} from "@/types/operations";
import { wasteMaterialTypes } from "@/types/wasteMaterial";
import type { Json } from "@/types/database";
import {
  parseCinnamonProduction,
  parseKanjiReworkHandover,
  parseMaizenaProduction,
  parseProductionHandover,
  parseProductionMaterialUsage,
  parseProductionWeighing,
  parseSaguProduction,
  parseSiftingReport,
  parseTapiocaProduction,
} from "@/lib/operationsValidation";
import {
  AttendanceRow,
  EmployeeRow,
  LegacyReportRow,
  OperationsReportRow,
  TerminalRow,
  WasteMaterialItemRow,
} from "@/lib/postgres/database.types";
import {
  extractLegacyApprovalsFromNotes,
  parseReportApprovals,
  serializeReportApprovals,
} from "@/lib/reportApprovals";

export function mapEmployeeRow(row: EmployeeRow): Employee {
  return {
    id: row.employee_id,
    barcode: row.barcode,
    name: row.full_name,
    role: row.role,
    ...(row.gender ? { gender: row.gender } : {}),
    isTestRecord: row.is_test_record,
  };
}

export function mapTerminalRow(row: TerminalRow): AttendanceTerminal {
  return {
    id: row.id,
    divisionId: row.division_id,
    productionTypeId: row.production_type_id,
    location: row.location,
  };
}

export function mapAttendanceRow(row: AttendanceRow): AttendanceRecord {
  return {
    id: row.id,
    employeeId: row.employee_id,
    divisionId: row.division_id,
    ...(row.production_type_id ? { productionTypeId: row.production_type_id } : {}),
    ...(row.terminal_id ? { terminalId: row.terminal_id } : {}),
    ...(row.attendance_role ? { attendanceRole: row.attendance_role } : {}),
    ...(row.attendance_status
      ? { attendanceStatus: row.attendance_status }
      : {}),
    ...(row.notes ? { notes: row.notes } : {}),
    ...(row.session_id ? { sessionId: row.session_id } : {}),
    workDate: row.work_date,
    scannedAt: row.scanned_at,
    ...(row.check_in_at ? { checkInAt: row.check_in_at } : {}),
    ...(row.check_out_at ? { checkOutAt: row.check_out_at } : {}),
    ...(typeof row.work_duration_minutes === "number"
      ? { workDurationMinutes: row.work_duration_minutes }
      : {}),
    method: row.method,
    ...(row.reviewed_at ? { reviewedAt: row.reviewed_at } : {}),
  };
}

function isRecord(value: Json): value is { [key: string]: Json | undefined } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseMachineUsage(value: Json | undefined): MachineThreadUsage[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error("Payload machineUsage laporan tidak valid.");

  return value.map((item) => {
    if (!isRecord(item)) throw new Error("Baris machineUsage laporan tidak valid.");
    const {
      machine,
      variant,
      color,
      openingStock,
      added,
      used,
      remaining,
      shortage,
      surplus,
    } = item;
    const threadColor = threadColors.find((allowedColor) => allowedColor === color);
    const validVariant = isMachineUsageVariant(variant) ? variant : undefined;
    if (
      typeof machine !== "number" ||
      (variant !== undefined && !validVariant) ||
      (color !== undefined && !threadColor) ||
      typeof openingStock !== "number" ||
      typeof added !== "number" ||
      typeof used !== "number" ||
      typeof remaining !== "number" ||
      (shortage !== undefined &&
        (typeof shortage !== "number" || !Number.isInteger(shortage) || shortage < 0)) ||
      (surplus !== undefined &&
        (typeof surplus !== "number" || !Number.isInteger(surplus) || surplus < 0))
    ) {
      throw new Error("Kolom machineUsage laporan tidak valid.");
    }
    return {
      machine,
      ...(validVariant ? { variant: validVariant } : {}),
      ...(threadColor ? { color: threadColor } : {}),
      openingStock,
      added,
      used,
      remaining,
      ...(typeof shortage === "number" ? { shortage } : {}),
      ...(typeof surplus === "number" ? { surplus } : {}),
    };
  });
}

function parseBagUsage(value: Json | undefined): MachineStockUsage[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error("Payload bagUsage laporan tidak valid.");

  return value.map((item) => {
    if (!isRecord(item)) throw new Error("Baris bagUsage laporan tidak valid.");
    const {
      machine,
      variant,
      openingStock,
      added,
      used,
      remaining,
      shortage,
      surplus,
    } = item;
    const validVariant = isMachineUsageVariant(variant) ? variant : undefined;
    const validShortage =
      shortage === undefined
        ? 0
        : typeof shortage === "number" && Number.isInteger(shortage) && shortage >= 0
          ? shortage
          : null;
    const validSurplus =
      surplus === undefined
        ? 0
        : typeof surplus === "number" && Number.isInteger(surplus) && surplus >= 0
          ? surplus
          : null;
    if (
      typeof machine !== "number" ||
      (variant !== undefined && !validVariant) ||
      typeof openingStock !== "number" ||
      typeof added !== "number" ||
      typeof used !== "number" ||
      typeof remaining !== "number" ||
      validShortage === null ||
      validSurplus === null ||
      !Number.isInteger(machine) ||
      machine < 1 ||
      machine > 11 ||
      !Number.isInteger(openingStock) ||
      openingStock < 0 ||
      !Number.isInteger(added) ||
      added < 0 ||
      !Number.isInteger(used) ||
      used < 0 ||
      !Number.isInteger(remaining) ||
      remaining < 0 ||
      (used !== openingStock + added - validShortage + validSurplus - remaining &&
        remaining !== openingStock + added - used)
    ) {
      throw new Error("Kolom bagUsage laporan tidak valid.");
    }
    return {
      machine,
      ...(validVariant ? { variant: validVariant } : {}),
      openingStock,
      added,
      used,
      remaining,
      ...(typeof shortage === "number" ? { shortage } : {}),
      ...(typeof surplus === "number" ? { surplus } : {}),
    };
  });
}

function parseMaterials(value: Json | undefined): WasteMaterialItem[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error("Payload materials laporan tidak valid.");

  return value.map((item) => {
    if (!isRecord(item)) throw new Error("Baris materials laporan tidak valid.");
    const { itemName, weightKg, quantity, quantityUnit } = item;
    const materialType = wasteMaterialTypes.find((type) => type === itemName);
    if (
      !materialType ||
      (weightKg !== undefined && typeof weightKg !== "number") ||
      typeof quantity !== "number" ||
      (quantityUnit !== "kg" && quantityUnit !== "bal")
    ) {
      throw new Error("Kolom materials laporan tidak valid.");
    }
    return {
      itemName: materialType,
      ...(typeof weightKg === "number" ? { weightKg } : {}),
      quantity,
      quantityUnit,
    };
  });
}

export function mapOperationsReportRow(row: OperationsReportRow): OperationsReport {
  const payload = isRecord(row.payload) ? row.payload : {};
  const machineUsage = parseMachineUsage(payload.machineUsage);
  const bagUsage = parseBagUsage(payload.bagUsage);
  const productionHandover = parseProductionHandover(payload.productionHandover);
  const kanjiReworkHandover = parseKanjiReworkHandover(payload.kanjiReworkHandover);
  const maizenaProduction = parseMaizenaProduction(payload.maizenaProduction);
  const saguProduction = parseSaguProduction(payload.saguProduction);
  const cinnamonProduction = parseCinnamonProduction(payload.cinnamonProduction);
  const tapiocaProduction = parseTapiocaProduction(payload.tapiocaProduction);
  const productionMaterialUsage = parseProductionMaterialUsage(
    payload.productionMaterialUsage,
  );
  const productionWeighing = parseProductionWeighing(
    payload.productionWeighing,
  );
  const siftingReport = parseSiftingReport(payload.siftingReport);
  if (payload.productionHandover !== undefined && !productionHandover) {
    throw new Error("Payload productionHandover laporan tidak valid.");
  }
  if (payload.kanjiReworkHandover !== undefined && !kanjiReworkHandover) {
    throw new Error("Payload kanjiReworkHandover laporan tidak valid.");
  }
  if (payload.maizenaProduction !== undefined && !maizenaProduction) {
    throw new Error("Payload maizenaProduction laporan tidak valid.");
  }
  if (payload.saguProduction !== undefined && !saguProduction) {
    throw new Error("Payload saguProduction laporan tidak valid.");
  }
  if (payload.cinnamonProduction !== undefined && !cinnamonProduction) {
    throw new Error("Payload cinnamonProduction laporan tidak valid.");
  }
  if (payload.tapiocaProduction !== undefined && !tapiocaProduction) {
    throw new Error("Payload tapiocaProduction laporan tidak valid.");
  }
  if (
    payload.productionMaterialUsage !== undefined &&
    !productionMaterialUsage
  ) {
    throw new Error("Payload productionMaterialUsage laporan tidak valid.");
  }
  if (payload.productionWeighing !== undefined && !productionWeighing) {
    throw new Error("Payload productionWeighing laporan tidak valid.");
  }
  if (payload.siftingReport !== undefined && !siftingReport) {
    throw new Error("Payload siftingReport laporan tidak valid.");
  }
  const materials = parseMaterials(payload.materials);
  const approvals = parseReportApprovals(payload.approvals);

  return {
    id: row.id,
    reportNumber: row.report_number,
    reportName: row.report_name,
    department: row.department,
    divisionId: row.division_id,
    ...(row.report_type_slug ? { reportTypeSlug: row.report_type_slug } : {}),
    ...(row.production_type_id
      ? { productionTypeId: row.production_type_id }
      : {}),
    reportDate: row.report_date,
    submittedBy: row.submitted_by,
    status: row.status as OperationsReport["status"],
    createdAt: row.created_at,
    ...(row.notes ? { notes: row.notes } : {}),
    ...(approvals ? { approvals } : {}),
    ...(machineUsage ? { machineUsage } : {}),
    ...(bagUsage ? { bagUsage } : {}),
    ...(productionHandover ? { productionHandover } : {}),
    ...(kanjiReworkHandover ? { kanjiReworkHandover } : {}),
    ...(maizenaProduction ? { maizenaProduction } : {}),
    ...(saguProduction ? { saguProduction } : {}),
    ...(cinnamonProduction ? { cinnamonProduction } : {}),
    ...(tapiocaProduction ? { tapiocaProduction } : {}),
    ...(productionMaterialUsage ? { productionMaterialUsage } : {}),
    ...(productionWeighing ? { productionWeighing } : {}),
    ...(siftingReport ? { siftingReport } : {}),
    ...(materials ? { materials } : {}),
  };
}

export function mapWasteMaterialItemRow(row: WasteMaterialItemRow): WasteMaterialItem {
  const itemName = wasteMaterialTypes.find((type) => type === row.item_name);
  if (!itemName) {
    throw new Error(`Jenis barang bekas pada detail laporan tidak dikenal: ${row.item_name}`);
  }

  return {
    itemName,
    quantity: row.quantity,
    quantityUnit: row.quantity_unit,
    ...(row.weight_kg === null ? {} : { weightKg: row.weight_kg }),
  };
}

export function mapLegacyWasteReportRow(
  row: LegacyReportRow,
  items: WasteMaterialItemRow[],
): OperationsReport {
  const { notes, approvals } = extractLegacyApprovalsFromNotes(row.notes);
  return {
    id: `legacy-waste-${row.id}`,
    reportNumber: row.report_number,
    reportName: row.report_name,
    department: row.department,
    divisionId: "operations",
    reportTypeSlug: "laporan-plastik-kardus-bekas",
    reportDate: row.report_date,
    submittedBy: row.submitted_by,
    status: row.status,
    createdAt: row.created_at,
    ...(notes ? { notes } : {}),
    ...(approvals ? { approvals } : {}),
    materials: items.map(mapWasteMaterialItemRow),
  };
}

export function reportPayload(report: Partial<OperationsReport>): Json {
  const payload: { [key: string]: Json | undefined } = {};
  if (report.machineUsage) {
    payload.machineUsage = report.machineUsage.map((usage) => ({
      machine: usage.machine,
      ...(usage.variant ? { variant: usage.variant } : {}),
      ...(usage.color ? { color: usage.color } : {}),
      openingStock: usage.openingStock,
      added: usage.added,
      used: usage.used,
      remaining: usage.remaining,
      ...(usage.shortage !== undefined ? { shortage: usage.shortage } : {}),
      ...(usage.surplus !== undefined ? { surplus: usage.surplus } : {}),
    }));
  }
  if (report.bagUsage) {
    payload.bagUsage = report.bagUsage.map((usage) => ({
      machine: usage.machine,
      ...(usage.variant ? { variant: usage.variant } : {}),
      openingStock: usage.openingStock,
      added: usage.added,
      used: usage.used,
      remaining: usage.remaining,
      ...(usage.shortage !== undefined ? { shortage: usage.shortage } : {}),
      ...(usage.surplus !== undefined ? { surplus: usage.surplus } : {}),
    }));
  }
  if (report.productionHandover) {
    payload.productionHandover = {
      giver: report.productionHandover.giver,
      receiver: report.productionHandover.receiver,
      quantityColumnCount: report.productionHandover.quantityColumnCount,
      ...(report.productionHandover.recordings
        ? {
            recordings: report.productionHandover.recordings.map((recording) => ({
              time: recording.time,
              giver: recording.giver,
              receiver: recording.receiver,
            })),
          }
        : {}),
      items: report.productionHandover.items.map((item) => ({
        productType: item.productType,
        quantities: item.quantities,
        notes: item.notes,
      })),
    };
  }
  if (report.maizenaProduction) {
    payload.maizenaProduction = {
      ...(report.maizenaProduction.selectedProductTypes !== undefined
        ? { selectedProductTypes: report.maizenaProduction.selectedProductTypes }
        : {}),
      operatorName: report.maizenaProduction.operatorName,
      technicianName: report.maizenaProduction.technicianName,
      machineCounters: report.maizenaProduction.machineCounters.map((row) => ({
        machineNumber: row.machineNumber,
        counter: row.counter,
        ...(row.isError ? { isError: true } : {}),
      })),
      productionStaffNames: report.maizenaProduction.productionStaffNames,
      maizenaRoll: report.maizenaProduction.maizenaRoll,
      ...(report.maizenaProduction.maizenaRollKilograms !== undefined
        ? { maizenaRollKilograms: report.maizenaProduction.maizenaRollKilograms }
        : {}),
      ...(report.maizenaProduction.rollEntries !== undefined
        ? {
            rollEntries: report.maizenaProduction.rollEntries.map((row) => ({
              ...(row.variant ? { variant: row.variant } : {}),
              rollCount: row.rollCount,
              kilograms: row.kilograms,
            })),
          }
        : {}),
      products: report.maizenaProduction.products.map((product) => ({
        productType: product.productType,
        kilograms: product.kilograms,
        dus: product.dus,
      })),
      rawMaterials: report.maizenaProduction.rawMaterials.map((material) => ({
        materialType: material.materialType,
        kilograms: material.kilograms,
        sacks: material.sacks,
      })),
    };
  }
  if (report.saguProduction) {
    payload.saguProduction = {
      operatorNames: report.saguProduction.operatorNames,
      technicianNames: report.saguProduction.technicianNames,
      machineCounters: report.saguProduction.machineCounters.map((row) => ({
        machineNumber: row.machineNumber,
        counter: row.counter,
        ...(row.isError ? { isError: true } : {}),
      })),
      productionStaffNames: report.saguProduction.productionStaffNames,
      rollCounts: report.saguProduction.rollCounts,
      ...(report.saguProduction.rollWeightsKg !== undefined
        ? { rollWeightsKg: report.saguProduction.rollWeightsKg }
        : {}),
      ...(report.saguProduction.rollEntries !== undefined
        ? {
            rollEntries: report.saguProduction.rollEntries.map((row) => ({
              ...(row.variant ? { variant: row.variant } : {}),
              rollCount: row.rollCount,
              kilograms: row.kilograms,
            })),
          }
        : {}),
      responsibleName: report.saguProduction.responsibleName,
      products: report.saguProduction.products.map((product) => ({
        productType: product.productType,
        dus: product.dus,
      })),
      rawMaterials: report.saguProduction.rawMaterials.map((material) => ({
        materialType: material.materialType,
        kilograms: material.kilograms,
        sacks: material.sacks,
      })),
    };
  }
  if (report.cinnamonProduction) {
    payload.cinnamonProduction = {
      operatorNames: report.cinnamonProduction.operatorNames,
      technicianNames: report.cinnamonProduction.technicianNames,
      machineCounters: report.cinnamonProduction.machineCounters.map((row) => ({
        machineNumber: row.machineNumber,
        counter: row.counter,
        ...(row.isError ? { isError: true } : {}),
      })),
      productionStaffNames: report.cinnamonProduction.productionStaffNames,
      rollCounts: report.cinnamonProduction.rollCounts,
      ...(report.cinnamonProduction.rollWeightsKg !== undefined
        ? { rollWeightsKg: report.cinnamonProduction.rollWeightsKg }
        : {}),
      responsibleName: report.cinnamonProduction.responsibleName,
      products: report.cinnamonProduction.products.map((product) => ({
        productType: product.productType,
        dus: product.dus,
      })),
      rawMaterials: report.cinnamonProduction.rawMaterials.map((material) => ({
        materialType: material.materialType,
        kilograms: material.kilograms,
      })),
    };
  }
  if (report.tapiocaProduction) {
    payload.tapiocaProduction = {
      selectedProductTypes: report.tapiocaProduction.selectedProductTypes,
      operatorNames: report.tapiocaProduction.operatorNames,
      technicianNames: report.tapiocaProduction.technicianNames,
      machineCounters: report.tapiocaProduction.machineCounters.map((row) => ({
        productType: row.productType,
        machineNumber: row.machineNumber,
        counter: row.counter,
        ...(row.isError ? { isError: true } : {}),
      })),
      staffAssignments: report.tapiocaProduction.staffAssignments.map((row) => ({
        name: row.name,
        task: row.task,
        machineNumber: row.machineNumber,
        sewingMachineNumber: row.sewingMachineNumber,
        color: row.color,
      })),
      conveyorCounter: report.tapiocaProduction.conveyorCounter,
      counterDifference: report.tapiocaProduction.counterDifference,
      ...(report.tapiocaProduction.conveyorCounterEntries !== undefined
        ? {
            conveyorCounterEntries:
              report.tapiocaProduction.conveyorCounterEntries.map((row) => ({
                counter: row.counter,
                difference: row.difference,
              })),
          }
        : {}),
      ...(report.tapiocaProduction.plasticRollCount !== undefined
        ? { plasticRollCount: report.tapiocaProduction.plasticRollCount }
        : {}),
      plasticRollKilograms: report.tapiocaProduction.plasticRollKilograms,
      ...(report.tapiocaProduction.plasticRollEntries !== undefined
        ? {
            plasticRollEntries: report.tapiocaProduction.plasticRollEntries.map(
              (row) => ({
                ...(row.rollType ? { rollType: row.rollType } : {}),
                ...(row.variant ? { variant: row.variant } : {}),
                rollCount: row.rollCount,
                kilograms: row.kilograms,
              }),
            ),
          }
        : {}),
      wasteTotals: {
        rejectSheets: report.tapiocaProduction.wasteTotals.rejectSheets,
        wastePeKg: report.tapiocaProduction.wasteTotals.wastePeKg,
        wasteCoverRollKg: report.tapiocaProduction.wasteTotals.wasteCoverRollKg,
        wasteCardboardRollKg:
          report.tapiocaProduction.wasteTotals.wasteCardboardRollKg,
      },
      wasteRecords: report.tapiocaProduction.wasteRecords.map((row) => ({
        machineNumber: row.machineNumber,
        usedLeavesKg: row.usedLeavesKg,
        peSheets: row.peSheets,
      })),
      products: report.tapiocaProduction.products.map((row) => ({
        productType: row.productType,
        sacks: row.sacks,
      })),
      ...(report.tapiocaProduction.kanjiReworkProducts !== undefined
        ? {
            kanjiReworkProducts: report.tapiocaProduction.kanjiReworkProducts.map(
              (row) => ({
                productType: row.productType,
                totalResult: row.totalResult,
              }),
            ),
          }
        : {}),
      rawMaterials: report.tapiocaProduction.rawMaterials.map((row) => ({
        materialType: row.materialType,
        kilograms: row.kilograms,
        sacks: row.sacks,
      })),
      ...(report.tapiocaProduction.rawMaterialsByVariant !== undefined
        ? {
            rawMaterialsByVariant:
              report.tapiocaProduction.rawMaterialsByVariant.map((entry) => ({
                productType: entry.productType,
                materials: entry.materials.map((row) => ({
                  materialType: row.materialType,
                  kilograms: row.kilograms,
                  sacks: row.sacks,
                })),
              })),
          }
        : {}),
    };
  }
  if (report.productionMaterialUsage) {
    payload.productionMaterialUsage = {
      materials: report.productionMaterialUsage.materials.map((material) => ({
        materialType: material.materialType,
        machines: material.machines.map((machine) => ({
          machineNumber: machine.machineNumber,
          ...(machine.productVariant
            ? { productVariant: machine.productVariant }
            : {}),
          openingStock: machine.openingStock,
          palletQuantities: machine.palletQuantities,
          used: machine.used,
          remaining: machine.remaining,
        })),
      })),
      ...(report.productionMaterialUsage.variantEntries !== undefined
        ? {
            variantEntries: report.productionMaterialUsage.variantEntries.map(
              (entry) => ({
                variant: entry.variant,
                materials: entry.materials.map((material) => ({
                  materialType: material.materialType,
                  machines: material.machines.map((machine) => ({
                    machineNumber: machine.machineNumber,
                    openingStock: machine.openingStock,
                    palletQuantities: machine.palletQuantities,
                    used: machine.used,
                    remaining: machine.remaining,
                  })),
                })),
              }),
            ),
          }
        : {}),
    };
  }
  if (report.productionWeighing) {
    payload.productionWeighing = {
      products: report.productionWeighing.products.map((product) => ({
        productType: product.productType,
        palletRecords: product.palletRecords.map((record) => ({
          palletLabel: record.palletLabel,
          quantityZak: record.quantityZak,
        })),
      })),
    };
  }
  if (report.kanjiReworkHandover) {
    payload.kanjiReworkHandover = {
      giver: report.kanjiReworkHandover.giver,
      receiver: report.kanjiReworkHandover.receiver,
      receiverConfirmed: report.kanjiReworkHandover.receiverConfirmed,
      items: report.kanjiReworkHandover.items.map((item) => ({
        itemName: item.itemName,
        quantity: item.quantity,
        quantityUnit: item.quantityUnit,
        notes: item.notes,
      })),
      notes: report.kanjiReworkHandover.notes,
    };
  }
  if (report.siftingReport) {
    payload.siftingReport = {
      staffNames: report.siftingReport.staffNames,
      items: report.siftingReport.items.map((item) => ({
        brand: item.brand,
        kanjiSacks: item.kanjiSacks,
        outputBrand: item.outputBrand,
        siftedOutput: item.siftedOutput,
        outputUnit: item.outputUnit,
        notes: item.notes,
      })),
      notes: report.siftingReport.notes,
    };
  }
  if (report.materials) {
    payload.materials = report.materials.map((material) => ({
      itemName: material.itemName,
      ...(material.weightKg !== undefined ? { weightKg: material.weightKg } : {}),
      quantity: material.quantity,
      quantityUnit: material.quantityUnit,
    }));
  }
  const serializedApprovals = serializeReportApprovals(report.approvals);
  if (serializedApprovals) {
    payload.approvals = serializedApprovals;
  }
  return payload;
}
