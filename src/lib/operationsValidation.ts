/**
 * Parses untrusted API bodies and JSONB report payloads into validated domain data.
 * Parsers return `null` for invalid input and normalize supported legacy shapes.
 */
import type { DivisionId, OperationsReport, ProductionTypeId } from "@/types/operations";
import type { Report } from "@/types/report";
import {
  wasteMaterialTypes,
  type WasteMaterialSubmission,
} from "@/types/wasteMaterial";
import {
  isMachineUsageVariant,
  machineUsageSlots,
  threadColors,
  type MachineStockUsage,
} from "@/types/threadUsage";
import {
  handoverProductTypes,
  type ProductionHandover,
} from "@/types/productionHandover";
import type { KanjiReworkHandover } from "@/types/kanjiReworkHandover";
import {
  MAIZENA_MAX_ROLL_ENTRIES_TOTAL,
  legacyMaizenaProductTypes,
  maizenaProductTypes,
  maizenaRawMaterialTypes,
  maizenaRollVariants,
  type MaizenaProduction,
  type MaizenaRollVariant,
} from "@/types/maizenaProduction";
import {
  SAGU_MAX_ROLL_ENTRIES_TOTAL,
  saguProductTypes,
  saguRawMaterialTypes,
  saguRollVariants,
  type SaguProductType,
  type SaguProduction,
  type SaguRollVariant,
} from "@/types/saguProduction";
import {
  cinnamonProductTypes,
  cinnamonRawMaterialTypes,
  type CinnamonProductType,
  type CinnamonProduction,
  type CinnamonRawMaterialType,
} from "@/types/cinnamonProduction";
import {
  TAPIOCA_MAX_PLASTIC_ROLL_ENTRIES_TOTAL,
  tapiocaCounterProductTypes,
  tapiocaPlasticRollTypes,
  tapiocaPlasticRollVariants,
  tapiocaProductTypes,
  tapiocaRawMaterialTypes,
  tapiocaStaffTaskOptions,
  type TapiocaPlasticRollType,
  type TapiocaPlasticRollVariant,
  type TapiocaProduction,
  type TapiocaWasteTotals,
} from "@/types/tapiocaProduction";
import {
  productionMaterialTypes,
  productionMaterialVariants,
  type ProductionMaterialType,
  type ProductionMaterialUsage,
  type ProductionMaterialVariant,
} from "@/types/productionMaterialUsage";
import {
  productionWeighingProductTypes,
  type ProductionWeighing,
  type ProductionWeighingProductType,
} from "@/types/productionWeighing";
import {
  siftingOutputUnitOptions,
  type SiftingOutputUnit,
  type SiftingReport,
  type SiftingReportItem,
} from "@/types/siftingReport";

const divisionIds: DivisionId[] = ["production", "warehouse", "operations", "cleaning"];
const productionTypeIds: ProductionTypeId[] = [
  "sagu",
  "tapioka-1kg",
  "tapioka-200gr",
  "tapioka-500gr",
  "tapioka-2kg",
  "maizena",
  "maizena-rk",
  "kayu-manis",
];
const departments: Report["department"][] = [
  "Produksi",
  "Gudang",
  "Operasional",
  "Kebersihan",
  "Absensi",
];

/** Narrows JSON input to a plain object before its properties are inspected. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type ProductionMachineCounter = {
  machineNumber: number | null;
  counter: number | null;
  isError?: boolean;
};

function isMachineStockUsage(value: unknown): value is MachineStockUsage[] {
  return (
    Array.isArray(value) &&
    value.every(
      (row) =>
        isRecord(row) &&
        Number.isInteger(row.machine) &&
        (row.variant === undefined || isMachineUsageVariant(row.variant)) &&
        Number.isInteger(row.openingStock) &&
        Number.isInteger(row.added) &&
        Number.isInteger(row.used) &&
        Number.isInteger(row.remaining) &&
        (row.shortage === undefined ||
          (Number.isInteger(row.shortage) && Number(row.shortage) >= 0)) &&
        (row.surplus === undefined ||
          (Number.isInteger(row.surplus) && Number(row.surplus) >= 0)) &&
        Number(row.machine) >= 1 &&
        Number(row.machine) <= 11 &&
        Number(row.openingStock) >= 0 &&
        Number(row.added) >= 0 &&
        Number(row.used) >= 0 &&
        Number(row.remaining) >= 0 &&
        Number(row.used) ===
          Number(row.openingStock) +
            Number(row.added) -
            Number(row.shortage ?? 0) +
            Number(row.surplus ?? 0) -
            Number(row.remaining),
    )
  );
}

function matchesExpectedMachineSlots(rows: readonly MachineStockUsage[]): boolean {
  const matchesGrouped =
    rows.length === machineUsageSlots.length &&
    rows.every(
      (row, index) =>
        row.machine === machineUsageSlots[index].machine &&
        (row.variant === undefined ||
          row.variant === machineUsageSlots[index].variant),
    );
  if (matchesGrouped) return true;

  // Backward compatibility for legacy flat M1–M11 reports
  return (
    rows.length === 11 &&
    rows.every((row, index) => row.machine === index + 1)
  );
}

function isMachineUsage(value: unknown): value is NonNullable<OperationsReport["machineUsage"]> {
  return (
    isMachineStockUsage(value) &&
    value.every(
      (row) =>
        isRecord(row) &&
        (row.color === undefined ||
          threadColors.some((color) => color === row.color)),
    )
  );
}

function isCompleteThreadUsage(
  value: unknown,
): value is NonNullable<OperationsReport["machineUsage"]> {
  return (
    isMachineUsage(value) &&
    matchesExpectedMachineSlots(value) &&
    value.every((row) => {
      const hasStock =
        row.openingStock > 0 ||
        row.added > 0 ||
        row.used > 0 ||
        row.remaining > 0 ||
        (row.shortage ?? 0) > 0 ||
        (row.surplus ?? 0) > 0;
      return !hasStock || threadColors.some((color) => color === row.color);
    })
  );
}

function isCompleteBagUsage(value: unknown): value is MachineStockUsage[] {
  return isMachineStockUsage(value) && matchesExpectedMachineSlots(value);
}

function isMaterials(value: unknown): value is NonNullable<OperationsReport["materials"]> {
  return (
    Array.isArray(value) &&
    value.every(
      (row) =>
        isRecord(row) &&
        typeof row.itemName === "string" &&
        row.itemName.trim().length > 0 &&
        typeof row.weightKg === "number" &&
        Number.isFinite(row.weightKg) &&
        row.weightKg > 0 &&
        typeof row.quantity === "number" &&
        Number.isFinite(row.quantity) &&
        row.quantity > 0 &&
        (row.quantityUnit === "kg" || row.quantityUnit === "bal"),
    )
  );
}

/**
 * Returns `null` for an omitted amount and `undefined` for invalid input.
 * The distinction lets draft payloads keep optional values without accepting malformed numbers.
 */
function parseNonNegativeAmount(
  value: unknown,
  mustBeInteger: boolean,
): number | null | undefined {
  if (value === null) return null;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    (mustBeInteger && !Number.isSafeInteger(value))
  ) {
    return undefined;
  }
  return value;
}

/** Parses a signed finite amount for counter differences. */
function parseSignedAmount(
  value: unknown,
  mustBeInteger: boolean,
): number | null | undefined {
  if (value === null) return null;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    (mustBeInteger && !Number.isSafeInteger(value))
  ) {
    return undefined;
  }
  return value;
}

/**
 * Validates the material matrices, including each machine's pallet balance.
 * Matches by materialType so saved reports remain readable if new materials are added.
 */
function parseProductionMaterialList(
  rawMaterials: unknown,
): ProductionMaterialUsage["materials"] | null {
  if (
    !Array.isArray(rawMaterials) ||
    rawMaterials.length === 0 ||
    rawMaterials.length > productionMaterialTypes.length
  ) {
    return null;
  }

  const machinesByMaterial = new Map<
    ProductionMaterialType,
    ProductionMaterialUsage["materials"][number]["machines"]
  >();

  for (const material of rawMaterials) {
    if (
      !isRecord(material) ||
      !Array.isArray(material.machines) ||
      (material.machines.length !== 12 && material.machines.length !== 13)
    ) {
      return null;
    }

    const matchedType = productionMaterialTypes.find(
      (allowedType) => allowedType === material.materialType,
    );
    if (!matchedType || machinesByMaterial.has(matchedType)) {
      return null;
    }

    const parsedMachines: ProductionMaterialUsage["materials"][number]["machines"] =
      [];
    for (const [machineIndex, machine] of material.machines.entries()) {
      if (!isRecord(machine) || machine.machineNumber !== machineIndex + 1) {
        return null;
      }

      const openingStock = parseNonNegativeAmount(machine.openingStock, true);
      const used = parseNonNegativeAmount(machine.used, true);
      const remaining = parseNonNegativeAmount(machine.remaining, true);
      if (
        openingStock === null ||
        openingStock === undefined ||
        used === null ||
        used === undefined ||
        remaining === null ||
        remaining === undefined ||
        !Array.isArray(machine.palletQuantities) ||
        machine.palletQuantities.length !== 20
      ) {
        return null;
      }

      const palletQuantities: number[] = [];
      for (const palletQuantity of machine.palletQuantities) {
        const quantity = parseNonNegativeAmount(palletQuantity, true);
        if (quantity === null || quantity === undefined) return null;
        palletQuantities.push(quantity);
      }

      const availableStock =
        openingStock + palletQuantities.reduce((total, quantity) => total + quantity, 0);
      if (!Number.isSafeInteger(availableStock)) {
        return null;
      }

      const rawVariant = machine.productVariant;
      let parsedVariant: ProductionMaterialVariant | undefined;
      if (rawVariant !== undefined && rawVariant !== null && rawVariant !== "") {
        if (typeof rawVariant !== "string") return null;
        const matchedVariant = productionMaterialVariants.find(
          (allowed) => allowed === rawVariant,
        );
        if (!matchedVariant) return null;
        parsedVariant = matchedVariant;
      }

      parsedMachines.push({
        machineNumber: machineIndex + 1,
        ...(parsedVariant ? { productVariant: parsedVariant } : {}),
        openingStock,
        palletQuantities,
        used,
        remaining,
      });
    }

    // Pad legacy 12-machine reports to 13 machines (M1–M13) with empty M13
    while (parsedMachines.length < 13) {
      parsedMachines.push({
        machineNumber: parsedMachines.length + 1,
        openingStock: 0,
        palletQuantities: Array.from({ length: 20 }, () => 0),
        used: 0,
        remaining: 0,
      });
    }

    machinesByMaterial.set(matchedType, parsedMachines);
  }

  return productionMaterialTypes.map((materialType) => ({
    materialType,
    machines:
      machinesByMaterial.get(materialType) ??
      Array.from({ length: 13 }, (_, machineIndex) => ({
        machineNumber: machineIndex + 1,
        openingStock: 0,
        palletQuantities: Array.from({ length: 20 }, () => 0),
        used: 0,
        remaining: 0,
      })),
  }));
}

export function parseProductionMaterialUsage(
  value: unknown,
): ProductionMaterialUsage | null {
  if (!isRecord(value)) return null;

  const parsedMaterials = parseProductionMaterialList(value.materials);
  if (!parsedMaterials) return null;

  let parsedVariantEntries: ProductionMaterialUsage["variantEntries"];
  if (value.variantEntries !== undefined) {
    if (
      !Array.isArray(value.variantEntries) ||
      value.variantEntries.length > productionMaterialVariants.length
    ) {
      return null;
    }
    const seenVariants = new Set<string>();
    parsedVariantEntries = [];
    for (const entry of value.variantEntries) {
      if (!isRecord(entry) || typeof entry.variant !== "string") return null;
      const matchedVariant = productionMaterialVariants.find(
        (allowed) => allowed === entry.variant,
      );
      if (!matchedVariant || seenVariants.has(matchedVariant)) return null;
      const variantMaterials = parseProductionMaterialList(entry.materials);
      if (!variantMaterials) return null;
      seenVariants.add(matchedVariant);
      parsedVariantEntries.push({
        variant: matchedVariant,
        materials: variantMaterials,
      });
    }
  }

  return {
    materials: parsedMaterials,
    ...(parsedVariantEntries !== undefined
      ? { variantEntries: parsedVariantEntries }
      : {}),
  };
}

const legacySaguProductTypeMap: Record<string, SaguProductType> = {
  "Sagu Merpati 88": "Sagu Merpati 88 500 gr",
};

function normalizeSaguProductType(value: unknown): SaguProductType | null {
  if (typeof value !== "string") return null;
  const canonical = legacySaguProductTypeMap[value] ?? value;
  return (
    saguProductTypes.find((allowedType) => allowedType === canonical) ?? null
  );
}

/**
 * Validates the daily weighing entries and unique pallet labels for each product.
 * Matches by productType so previously saved reports remain valid when new product variants are added.
 */
export function parseProductionWeighing(
  value: unknown,
): ProductionWeighing | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.products) ||
    value.products.length === 0 ||
    value.products.length >
      productionWeighingProductTypes.length + legacyMaizenaProductTypes.length
  ) {
    return null;
  }

  const palletsByProductType = new Map<
    ProductionWeighingProductType,
    ProductionWeighing["products"][number]["palletRecords"]
  >();
  const seenLegacyWeighingTypes = new Set<string>();
  for (const product of value.products) {
    if (
      !isRecord(product) ||
      !Array.isArray(product.palletRecords) ||
      product.palletRecords.length > 200
    ) {
      return null;
    }

    const canonicalProductType =
      typeof product.productType === "string"
        ? (legacySaguProductTypeMap[product.productType] ?? product.productType)
        : product.productType;
    const isLegacyMaizenaType =
      typeof canonicalProductType === "string" &&
      (legacyMaizenaProductTypes as readonly string[]).includes(
        canonicalProductType,
      );
    const matchedType = productionWeighingProductTypes.find(
      (allowedType) => allowedType === canonicalProductType,
    );
    if (isLegacyMaizenaType) {
      if (seenLegacyWeighingTypes.has(canonicalProductType)) {
        return null;
      }
      seenLegacyWeighingTypes.add(canonicalProductType);
      continue;
    }
    if (!matchedType || palletsByProductType.has(matchedType)) {
      return null;
    }

    const palletLabels = new Set<string>();
    const palletRecords: ProductionWeighing["products"][number]["palletRecords"] =
      [];
    for (const palletRecord of product.palletRecords) {
      if (!isRecord(palletRecord)) return null;
      const palletLabel = palletRecord.palletLabel;
      const quantityZak = palletRecord.quantityZak;
      if (
        typeof palletLabel !== "string" ||
        !palletLabel.trim() ||
        palletLabel.trim().length > 80 ||
        typeof quantityZak !== "number" ||
        !Number.isSafeInteger(quantityZak) ||
        quantityZak < 1 ||
        quantityZak > 9_999_999
      ) {
        return null;
      }

      const normalizedLabel = palletLabel.trim().toLocaleLowerCase();
      if (palletLabels.has(normalizedLabel)) return null;
      palletLabels.add(normalizedLabel);
      palletRecords.push({ palletLabel: palletLabel.trim(), quantityZak });
    }

    palletsByProductType.set(matchedType, palletRecords);
  }

  const parsedProducts: ProductionWeighing["products"] =
    productionWeighingProductTypes.map((productType) => ({
      productType,
      palletRecords: palletsByProductType.get(productType) ?? [],
    }));

  return { products: parsedProducts };
}

/** Validates M1–M13 readings and rejects repeated machine selections. */
function parseProductionMachineCounters(
  value: unknown,
): ProductionMachineCounter[] | null {
  if (!Array.isArray(value) || value.length > 13) return null;

  const parsed: ProductionMachineCounter[] = [];
  for (const row of value) {
    if (!isRecord(row)) return null;
    const { machineNumber, counter, isError } = row;
    if (
      machineNumber !== null &&
      (!Number.isSafeInteger(machineNumber) ||
        Number(machineNumber) < 1 ||
        Number(machineNumber) > 13)
    ) {
      return null;
    }
    if (isError !== undefined && typeof isError !== "boolean") {
      return null;
    }
    const parsedCounter = parseNonNegativeAmount(counter, true);
    if (parsedCounter === undefined) return null;
    parsed.push({
      machineNumber: machineNumber === null ? null : Number(machineNumber),
      counter: parsedCounter,
      ...(isError ? { isError: true } : {}),
    });
  }

  const selectedMachines = parsed
    .map((row) => row.machineNumber)
    .filter((machineNumber): machineNumber is number => machineNumber !== null);
  return new Set(selectedMachines).size === selectedMachines.length ? parsed : null;
}

/**
 * Validates and normalizes Maizena RK report data, including older staff and counter fields.
 */
export function parseMaizenaProduction(value: unknown): MaizenaProduction | null {
  if (!isRecord(value)) return null;
  const {
    selectedProductTypes,
    operatorName,
    technicianName,
    machineCounter,
    machineCounters,
    productionStaffName,
    productionStaffNames,
    maizenaRoll,
    maizenaRollKilograms,
    rollEntries,
    products,
    rawMaterials,
  } = value;

  let parsedSelectedProductTypes: MaizenaProduction["selectedProductTypes"];
  if (selectedProductTypes !== undefined) {
    if (
      !Array.isArray(selectedProductTypes) ||
      selectedProductTypes.length > maizenaProductTypes.length
    ) {
      return null;
    }
    const matched = selectedProductTypes.flatMap((candidate) => {
      const allowed = maizenaProductTypes.find((item) => item === candidate);
      return allowed ? [allowed] : [];
    });
    if (
      matched.length !== selectedProductTypes.length ||
      new Set(matched).size !== matched.length
    ) {
      return null;
    }
    parsedSelectedProductTypes = matched;
  }

  if (
    typeof operatorName !== "string" ||
    operatorName.length > 120 ||
    typeof technicianName !== "string" ||
    technicianName.length > 120 ||
    !Array.isArray(products) ||
    products.length === 0 ||
    products.length >
      maizenaProductTypes.length + legacyMaizenaProductTypes.length ||
    !Array.isArray(rawMaterials) ||
    rawMaterials.length === 0 ||
    rawMaterials.length > maizenaRawMaterialTypes.length
  ) {
    return null;
  }

  let parsedMachineCounters: MaizenaProduction["machineCounters"];
  if (Array.isArray(machineCounters)) {
    const parsedCounters = parseProductionMachineCounters(machineCounters);
    if (!parsedCounters) return null;
    parsedMachineCounters = parsedCounters;
  } else if ("machineCounter" in value) {
    const parsedLegacyCounter = parseNonNegativeAmount(machineCounter, true);
    if (parsedLegacyCounter === undefined) return null;
    parsedMachineCounters =
      parsedLegacyCounter === null
        ? []
        : [{ machineNumber: null, counter: parsedLegacyCounter }];
  } else {
    return null;
  }

  let parsedProductionStaffNames: string[];
  if (Array.isArray(productionStaffNames)) {
    if (
      !productionStaffNames.every(
        (name) => typeof name === "string" && name.length <= 120,
      )
    ) {
      return null;
    }
    parsedProductionStaffNames = productionStaffNames
      .map((name) => String(name).trim())
      .filter(Boolean);
  } else if (typeof productionStaffName === "string" && productionStaffName.length <= 120) {
    parsedProductionStaffNames = productionStaffName.trim()
      ? [productionStaffName.trim()]
      : [];
  } else {
    return null;
  }

  const parsedMaizenaRoll = parseNonNegativeAmount(maizenaRoll, true);
  if (parsedMaizenaRoll === undefined) return null;
  const parsedMaizenaRollKilograms =
    maizenaRollKilograms === undefined
      ? null
      : parseNonNegativeAmount(maizenaRollKilograms, false);
  if (parsedMaizenaRollKilograms === undefined) return null;

  let parsedMaizenaRollEntries: MaizenaProduction["rollEntries"];
  if (rollEntries !== undefined) {
    if (
      !Array.isArray(rollEntries) ||
      rollEntries.length > MAIZENA_MAX_ROLL_ENTRIES_TOTAL
    ) {
      return null;
    }
    parsedMaizenaRollEntries = [];
    for (const entry of rollEntries) {
      if (!isRecord(entry)) return null;
      const rollCount = parseNonNegativeAmount(entry.rollCount, true);
      const kilograms = parseNonNegativeAmount(entry.kilograms, false);
      if (rollCount === undefined || kilograms === undefined) return null;
      let variant: MaizenaRollVariant | undefined;
      if (
        entry.variant !== undefined &&
        entry.variant !== null &&
        entry.variant !== ""
      ) {
        const matched = maizenaRollVariants.find(
          (candidate) => candidate === entry.variant,
        );
        if (!matched) return null;
        variant = matched;
      }
      parsedMaizenaRollEntries.push({
        ...(variant ? { variant } : {}),
        rollCount,
        kilograms,
      });
    }
  }

  const productsByType = new Map<
    (typeof maizenaProductTypes)[number],
    { kilograms: number | null; dus: number | null }
  >();
  const seenLegacyProductTypes = new Set<string>();
  for (const product of products) {
    if (!isRecord(product)) return null;
    const isLegacyType =
      typeof product.productType === "string" &&
      (legacyMaizenaProductTypes as readonly string[]).includes(
        product.productType,
      );
    const matchedType = maizenaProductTypes.find(
      (allowedType) => allowedType === product.productType,
    );
    if (isLegacyType) {
      if (seenLegacyProductTypes.has(product.productType as string)) {
        return null;
      }
      const legacyKg = parseNonNegativeAmount(product.kilograms, false);
      const legacyDus = parseNonNegativeAmount(product.dus, true);
      if (legacyKg === undefined || legacyDus === undefined) return null;
      seenLegacyProductTypes.add(product.productType as string);
      continue;
    }
    if (!matchedType || productsByType.has(matchedType)) {
      return null;
    }

    const kilograms = parseNonNegativeAmount(product.kilograms, false);
    const dus = parseNonNegativeAmount(product.dus, true);
    if (kilograms === undefined || dus === undefined) return null;
    productsByType.set(matchedType, { kilograms, dus });
  }

  const parsedProducts: MaizenaProduction["products"] = maizenaProductTypes.map(
    (productType) => ({
      productType,
      kilograms: productsByType.get(productType)?.kilograms ?? null,
      dus: productsByType.get(productType)?.dus ?? null,
    }),
  );

  const rawMaterialsByType = new Map<
    (typeof maizenaRawMaterialTypes)[number],
    { kilograms: number | null; sacks: number | null }
  >();
  for (const material of rawMaterials) {
    if (!isRecord(material)) return null;
    const matchedType = maizenaRawMaterialTypes.find(
      (allowedType) => allowedType === material.materialType,
    );
    if (!matchedType || rawMaterialsByType.has(matchedType)) {
      return null;
    }

    const kilograms = parseNonNegativeAmount(material.kilograms, false);
    const sacks = parseNonNegativeAmount(material.sacks, true);
    if (kilograms === undefined || sacks === undefined) return null;
    rawMaterialsByType.set(matchedType, { kilograms, sacks });
  }

  const parsedRawMaterials: MaizenaProduction["rawMaterials"] =
    maizenaRawMaterialTypes.map((materialType) => ({
      materialType,
      kilograms: rawMaterialsByType.get(materialType)?.kilograms ?? null,
      sacks: rawMaterialsByType.get(materialType)?.sacks ?? null,
    }));

  return {
    ...(parsedSelectedProductTypes !== undefined
      ? { selectedProductTypes: parsedSelectedProductTypes }
      : {}),
    operatorName: operatorName.trim(),
    technicianName: technicianName.trim(),
    machineCounters: parsedMachineCounters,
    productionStaffNames: parsedProductionStaffNames,
    maizenaRoll: parsedMaizenaRoll,
    ...(parsedMaizenaRollKilograms !== null
      ? { maizenaRollKilograms: parsedMaizenaRollKilograms }
      : {}),
    ...(parsedMaizenaRollEntries !== undefined
      ? { rollEntries: parsedMaizenaRollEntries }
      : {}),
    products: parsedProducts,
    rawMaterials: parsedRawMaterials,
  };
}

/**
 * Validates Sagu report data. Supports up to five roll entries and legacy `rollCount` payloads.
 */
export function parseSaguProduction(value: unknown): SaguProduction | null {
  if (!isRecord(value)) return null;
  const {
    operatorNames,
    technicianNames,
    machineCounters,
    productionStaffNames,
    rollCounts,
    rollWeightsKg,
    rollEntries,
    rollCount,
    responsibleName,
    products,
    rawMaterials,
  } = value;
  const parseNames = (names: unknown): string[] | null => {
    if (
      !Array.isArray(names) ||
      !names.every((name) => typeof name === "string" && name.length <= 120)
    ) {
      return null;
    }
    return names.map((name) => name.trim()).filter(Boolean);
  };
  const parsedOperatorNames = parseNames(operatorNames);
  const parsedTechnicianNames = parseNames(technicianNames);
  const parsedStaffNames = parseNames(productionStaffNames);
  const parsedMachineCounters = parseProductionMachineCounters(machineCounters);
  let parsedRollCounts: number[];
  if (Array.isArray(rollCounts)) {
    if (rollCounts.length > 5) return null;
    const parsedValues = rollCounts.map((count) =>
      parseNonNegativeAmount(count, true),
    );
    parsedRollCounts = parsedValues.filter(
      (count): count is number => count !== undefined && count !== null,
    );
    if (parsedRollCounts.length !== parsedValues.length) {
      return null;
    }
  } else {
    const parsedLegacyRollCount = parseNonNegativeAmount(rollCount, true);
    if (parsedLegacyRollCount === undefined) return null;
    parsedRollCounts =
      parsedLegacyRollCount === null ? [] : [parsedLegacyRollCount];
  }
  let parsedRollWeightsKg: (number | null)[] | undefined;
  if (rollWeightsKg !== undefined) {
    if (!Array.isArray(rollWeightsKg) || rollWeightsKg.length > 5) return null;
    const parsedWeights = rollWeightsKg.map((weight) =>
      parseNonNegativeAmount(weight, false),
    );
    if (parsedWeights.some((weight) => weight === undefined)) return null;
    parsedRollWeightsKg = parsedWeights.map((weight) => weight ?? null);
  }

  let parsedSaguRollEntries: SaguProduction["rollEntries"];
  if (rollEntries !== undefined) {
    if (
      !Array.isArray(rollEntries) ||
      rollEntries.length > SAGU_MAX_ROLL_ENTRIES_TOTAL
    ) {
      return null;
    }
    parsedSaguRollEntries = [];
    for (const entry of rollEntries) {
      if (!isRecord(entry)) return null;
      const entryRollCount = parseNonNegativeAmount(entry.rollCount, true);
      const kilograms = parseNonNegativeAmount(entry.kilograms, false);
      if (entryRollCount === undefined || kilograms === undefined) return null;
      let variant: SaguRollVariant | undefined;
      if (
        entry.variant !== undefined &&
        entry.variant !== null &&
        entry.variant !== ""
      ) {
        const matched = saguRollVariants.find(
          (candidate) => candidate === entry.variant,
        );
        if (!matched) return null;
        variant = matched;
      }
      parsedSaguRollEntries.push({
        ...(variant ? { variant } : {}),
        rollCount: entryRollCount,
        kilograms,
      });
    }
  }

  const totalRollCount = parsedRollCounts.reduce(
    (total, count) => total + count,
    0,
  );
  if (!Number.isSafeInteger(totalRollCount)) {
    return null;
  }

  if (
    !parsedOperatorNames ||
    !parsedTechnicianNames ||
    !parsedStaffNames ||
    !parsedMachineCounters ||
    typeof responsibleName !== "string" ||
    responsibleName.length > 120 ||
    !Array.isArray(products) ||
    products.length === 0 ||
    products.length > saguProductTypes.length ||
    !Array.isArray(rawMaterials) ||
    rawMaterials.length === 0 ||
    rawMaterials.length > saguRawMaterialTypes.length
  ) {
    return null;
  }

  const productDusByType = new Map<SaguProductType, number | null>();
  for (const product of products) {
    if (!isRecord(product)) return null;
    const matchedType = normalizeSaguProductType(product.productType);
    if (!matchedType || productDusByType.has(matchedType)) {
      return null;
    }
    const dus = parseNonNegativeAmount(product.dus, true);
    if (dus === undefined) return null;
    productDusByType.set(matchedType, dus);
  }

  const parsedProducts: SaguProduction["products"] = saguProductTypes.map(
    (productType) => ({
      productType,
      dus: productDusByType.get(productType) ?? null,
    }),
  );

  const rawMaterialsByType = new Map<
    (typeof saguRawMaterialTypes)[number],
    { kilograms: number | null; sacks: number | null }
  >();
  for (const material of rawMaterials) {
    if (!isRecord(material)) return null;
    const matchedType = saguRawMaterialTypes.find(
      (allowedType) => allowedType === material.materialType,
    );
    if (!matchedType || rawMaterialsByType.has(matchedType)) {
      return null;
    }
    const kilograms = parseNonNegativeAmount(material.kilograms, false);
    const sacks = parseNonNegativeAmount(material.sacks, true);
    if (kilograms === undefined || sacks === undefined) return null;
    rawMaterialsByType.set(matchedType, { kilograms, sacks });
  }

  const parsedRawMaterials: SaguProduction["rawMaterials"] =
    saguRawMaterialTypes.map((materialType) => ({
      materialType,
      kilograms: rawMaterialsByType.get(materialType)?.kilograms ?? null,
      sacks: rawMaterialsByType.get(materialType)?.sacks ?? null,
    }));

  return {
    operatorNames: parsedOperatorNames,
    technicianNames: parsedTechnicianNames,
    machineCounters: parsedMachineCounters,
    productionStaffNames: parsedStaffNames,
    rollCounts: parsedRollCounts,
    ...(parsedRollWeightsKg !== undefined
      ? { rollWeightsKg: parsedRollWeightsKg }
      : {}),
    ...(parsedSaguRollEntries !== undefined
      ? { rollEntries: parsedSaguRollEntries }
      : {}),
    responsibleName: responsibleName.trim(),
    products: parsedProducts,
    rawMaterials: parsedRawMaterials,
  };
}

/** Validates Kayu Manis production report payload (2 dus products, 4 kg raw materials, multi-row rolls & counters). */
export function parseCinnamonProduction(
  value: unknown,
): CinnamonProduction | null {
  if (!isRecord(value)) return null;
  const {
    operatorNames,
    technicianNames,
    machineCounters,
    productionStaffNames,
    rollCounts,
    rollWeightsKg,
    responsibleName,
    products,
    rawMaterials,
  } = value;
  const parseNames = (names: unknown): string[] | null => {
    if (
      !Array.isArray(names) ||
      names.length > 100 ||
      !names.every((name) => typeof name === "string" && name.length <= 120)
    ) {
      return null;
    }
    return names.map((name) => name.trim()).filter(Boolean);
  };
  const parsedOperatorNames = parseNames(operatorNames);
  const parsedTechnicianNames = parseNames(technicianNames);
  const parsedStaffNames = parseNames(productionStaffNames);
  const parsedMachineCounters = parseProductionMachineCounters(machineCounters);

  if (!Array.isArray(rollCounts) || rollCounts.length > 10) return null;
  const parsedRollValues = rollCounts.map((count) =>
    parseNonNegativeAmount(count, true),
  );
  const parsedRollCounts = parsedRollValues.filter(
    (count): count is number => count !== undefined && count !== null,
  );
  if (parsedRollCounts.length !== parsedRollValues.length) return null;

  let parsedRollWeightsKg: (number | null)[] | undefined;
  if (rollWeightsKg !== undefined) {
    if (!Array.isArray(rollWeightsKg) || rollWeightsKg.length > 10) return null;
    const parsedWeights = rollWeightsKg.map((weight) =>
      parseNonNegativeAmount(weight, false),
    );
    if (parsedWeights.some((weight) => weight === undefined)) return null;
    parsedRollWeightsKg = parsedWeights.map((weight) => weight ?? null);
  }

  const parsedResponsible =
    responsibleName === undefined ? "" : responsibleName;
  if (
    !parsedOperatorNames ||
    !parsedTechnicianNames ||
    !parsedStaffNames ||
    !parsedMachineCounters ||
    typeof parsedResponsible !== "string" ||
    parsedResponsible.length > 120 ||
    !Array.isArray(products) ||
    products.length === 0 ||
    products.length > cinnamonProductTypes.length ||
    !Array.isArray(rawMaterials) ||
    rawMaterials.length === 0 ||
    rawMaterials.length > cinnamonRawMaterialTypes.length
  ) {
    return null;
  }

  const productDusByType = new Map<CinnamonProductType, number | null>();
  for (const product of products) {
    if (!isRecord(product)) return null;
    const matchedType = cinnamonProductTypes.find(
      (allowedType) => allowedType === product.productType,
    );
    if (!matchedType || productDusByType.has(matchedType)) return null;
    const dus = parseNonNegativeAmount(product.dus, true);
    if (dus === undefined) return null;
    productDusByType.set(matchedType, dus);
  }

  const parsedProducts: CinnamonProduction["products"] = cinnamonProductTypes.map(
    (productType) => ({
      productType,
      dus: productDusByType.get(productType) ?? null,
    }),
  );

  const rawMaterialsByType = new Map<CinnamonRawMaterialType, number | null>();
  for (const material of rawMaterials) {
    if (!isRecord(material)) return null;
    const matchedType = cinnamonRawMaterialTypes.find(
      (allowedType) => allowedType === material.materialType,
    );
    if (!matchedType || rawMaterialsByType.has(matchedType)) return null;
    const kilograms = parseNonNegativeAmount(material.kilograms, false);
    if (kilograms === undefined) return null;
    rawMaterialsByType.set(matchedType, kilograms);
  }

  const parsedRawMaterials: CinnamonProduction["rawMaterials"] =
    cinnamonRawMaterialTypes.map((materialType) => ({
      materialType,
      kilograms: rawMaterialsByType.get(materialType) ?? null,
    }));

  return {
    operatorNames: parsedOperatorNames,
    technicianNames: parsedTechnicianNames,
    machineCounters: parsedMachineCounters,
    productionStaffNames: parsedStaffNames,
    rollCounts: parsedRollCounts,
    ...(parsedRollWeightsKg !== undefined
      ? { rollWeightsKg: parsedRollWeightsKg }
      : {}),
    responsibleName: parsedResponsible.trim(),
    products: parsedProducts,
    rawMaterials: parsedRawMaterials,
  };
}

/** Validates Tapioka production data, including task-specific equipment and waste units. */
export function parseTapiocaProduction(
  value: unknown,
): TapiocaProduction | null {
  if (!isRecord(value)) return null;
  const {
    selectedProductTypes,
    operatorNames,
    technicianNames,
    machineCounters,
    staffAssignments,
    conveyorCounter,
    counterDifference,
    conveyorCounterEntries,
    plasticRollCount,
    plasticRollKilograms,
    plasticRollEntries,
    wasteTotals,
    wasteRecords,
    products,
    kanjiReworkProducts,
    rawMaterials,
    rawMaterialsByVariant,
  } = value;
  const parseNames = (names: unknown): string[] | null => {
    if (
      !Array.isArray(names) ||
      names.length > 100 ||
      !names.every((name) => typeof name === "string" && name.length <= 120)
    ) {
      return null;
    }
    return names.map((name) => name.trim()).filter(Boolean);
  };
  const parsedOperatorNames = parseNames(operatorNames);
  const parsedTechnicianNames = parseNames(technicianNames);
  const parsedSelectedProductTypes: TapiocaProduction["selectedProductTypes"] =
    selectedProductTypes === undefined
      ? [...tapiocaProductTypes]
      : Array.isArray(selectedProductTypes)
        ? selectedProductTypes.flatMap((productType) => {
            const allowedType = tapiocaProductTypes.find(
              (candidate) => candidate === productType,
            );
            return allowedType ? [allowedType] : [];
          })
        : [];
  const parsedConveyorCounter =
    conveyorCounter === undefined
      ? null
      : parseNonNegativeAmount(conveyorCounter, true);
  const parsedCounterDifference =
    counterDifference === undefined
      ? null
      : parseSignedAmount(counterDifference, true);
  const parsedPlasticRollCount =
    plasticRollCount === undefined
      ? null
      : parseNonNegativeAmount(plasticRollCount, true);
  const parsedPlasticRollKilograms = parseNonNegativeAmount(
    plasticRollKilograms,
    false,
  );

  let parsedConveyorEntries: TapiocaProduction["conveyorCounterEntries"];
  if (conveyorCounterEntries !== undefined) {
    if (
      !Array.isArray(conveyorCounterEntries) ||
      conveyorCounterEntries.length > 20
    ) {
      return null;
    }
    parsedConveyorEntries = [];
    for (const entry of conveyorCounterEntries) {
      if (!isRecord(entry)) return null;
      const counter = parseNonNegativeAmount(entry.counter, true);
      const difference = parseSignedAmount(entry.difference, true);
      if (counter === undefined || difference === undefined) return null;
      parsedConveyorEntries.push({ counter, difference });
    }
  }

  let parsedPlasticRollEntries: TapiocaProduction["plasticRollEntries"];
  if (plasticRollEntries !== undefined) {
    if (
      !Array.isArray(plasticRollEntries) ||
      plasticRollEntries.length > TAPIOCA_MAX_PLASTIC_ROLL_ENTRIES_TOTAL
    ) {
      return null;
    }
    parsedPlasticRollEntries = [];
    for (const entry of plasticRollEntries) {
      if (!isRecord(entry)) return null;
      const rollCount = parseNonNegativeAmount(entry.rollCount, true);
      const kilograms = parseNonNegativeAmount(entry.kilograms, false);
      if (rollCount === undefined || kilograms === undefined) return null;
      let rollType: TapiocaPlasticRollType | undefined;
      if (
        entry.rollType !== undefined &&
        entry.rollType !== null &&
        entry.rollType !== ""
      ) {
        const matchedType = tapiocaPlasticRollTypes.find(
          (candidate) => candidate === entry.rollType,
        );
        if (!matchedType) return null;
        rollType = matchedType;
      }
      let variant: TapiocaPlasticRollVariant | undefined;
      if (
        entry.variant !== undefined &&
        entry.variant !== null &&
        entry.variant !== ""
      ) {
        const matched = tapiocaPlasticRollVariants.find(
          (candidate) => candidate === entry.variant,
        );
        if (!matched) return null;
        variant = matched;
      }
      parsedPlasticRollEntries.push({
        ...(rollType ? { rollType } : {}),
        ...(variant ? { variant } : {}),
        rollCount,
        kilograms,
      });
    }
  }

  if (
    !parsedOperatorNames ||
    !parsedTechnicianNames ||
    parsedSelectedProductTypes.length === 0 ||
    !Array.isArray(selectedProductTypes) &&
      selectedProductTypes !== undefined ||
    (Array.isArray(selectedProductTypes) &&
      parsedSelectedProductTypes.length !== selectedProductTypes.length) ||
    new Set(parsedSelectedProductTypes).size !== parsedSelectedProductTypes.length ||
    parsedConveyorCounter === undefined ||
    parsedCounterDifference === undefined ||
    parsedPlasticRollCount === undefined ||
    parsedPlasticRollKilograms === undefined ||
    !Array.isArray(machineCounters) ||
    machineCounters.length > parsedSelectedProductTypes.length * 13 ||
    !Array.isArray(staffAssignments) ||
    staffAssignments.length > 100 ||
    !Array.isArray(wasteRecords) ||
    wasteRecords.length > 13 ||
    !Array.isArray(products) ||
    products.length !== parsedSelectedProductTypes.length ||
    !Array.isArray(rawMaterials) ||
    (rawMaterials.length !== tapiocaRawMaterialTypes.length &&
      rawMaterials.length !== 2)
  ) {
    return null;
  }

  const parsedMachineCounters: TapiocaProduction["machineCounters"] = [];
  for (const row of machineCounters) {
    if (!isRecord(row)) return null;
    const productType = tapiocaCounterProductTypes.find(
      (allowedType) => allowedType === row.productType,
    );
    const machineNumber = row.machineNumber;
    const counter = parseNonNegativeAmount(row.counter, true);
    const isError = row.isError;
    if (
      !productType ||
      !parsedSelectedProductTypes.includes(productType) ||
      (machineNumber !== null &&
        (!Number.isSafeInteger(machineNumber) ||
          Number(machineNumber) < 1 ||
          Number(machineNumber) > 13)) ||
      (isError !== undefined && typeof isError !== "boolean") ||
      counter === undefined
    ) {
      return null;
    }
    parsedMachineCounters.push({
      productType,
      machineNumber:
        machineNumber === null ? null : Number(machineNumber),
      counter,
      ...(isError ? { isError: true } : {}),
    });
  }
  const counterKeys = parsedMachineCounters
    .filter((row) => row.machineNumber !== null)
    .map((row) => `${row.productType}:${row.machineNumber}`);
  if (new Set(counterKeys).size !== counterKeys.length) return null;

  const parsedStaffAssignments: TapiocaProduction["staffAssignments"] = [];
  for (const row of staffAssignments) {
    if (!isRecord(row)) return null;
    const task = tapiocaStaffTaskOptions.find(
      (option) => option.value === row.task,
    )?.value;
    const machineNumber = row.machineNumber;
    const sewingMachineNumber = row.sewingMachineNumber;
    const color = row.color;
    if (
      typeof row.name !== "string" ||
      row.name.length > 120 ||
      !task ||
      (machineNumber !== null &&
        (!Number.isSafeInteger(machineNumber) ||
          Number(machineNumber) < 1 ||
          Number(machineNumber) > 13)) ||
      (sewingMachineNumber !== null &&
        (!Number.isSafeInteger(sewingMachineNumber) ||
          Number(sewingMachineNumber) < 1 ||
          Number(sewingMachineNumber) > 13)) ||
      (color !== null && (typeof color !== "string" || color.length > 80)) ||
      (task !== "tumpah" && machineNumber !== null) ||
      (task !== "packing" &&
        (sewingMachineNumber !== null || color !== null))
    ) {
      return null;
    }
    parsedStaffAssignments.push({
      name: row.name.trim(),
      task,
      machineNumber: machineNumber === null ? null : Number(machineNumber),
      sewingMachineNumber:
        sewingMachineNumber === null ? null : Number(sewingMachineNumber),
      color: typeof color === "string" && color.trim() ? color.trim() : null,
    });
  }

  const legacyWasteFields = new Set<keyof TapiocaWasteTotals>();
  const legacyWasteTotals: Record<keyof TapiocaWasteTotals, number> = {
    rejectSheets: 0,
    wastePeKg: 0,
    wasteCoverRollKg: 0,
    wasteCardboardRollKg: 0,
  };
  const parseLegacyWasteAmount = (
    row: Record<string, unknown>,
    field: keyof TapiocaWasteTotals,
    mustBeInteger: boolean,
  ): number | null | undefined => {
    if (!(field in row)) return null;
    const amount = parseNonNegativeAmount(row[field], mustBeInteger);
    if (amount === undefined) return undefined;
    if (amount !== null) {
      legacyWasteFields.add(field);
    }
    if (wasteTotals === undefined && amount !== null) {
      legacyWasteTotals[field] += amount;
      if (
        !Number.isFinite(legacyWasteTotals[field]) ||
        (field === "rejectSheets" &&
          !Number.isSafeInteger(legacyWasteTotals[field]))
      ) {
        return undefined;
      }
    }
    return amount;
  };

  const parsedWasteRecords: TapiocaProduction["wasteRecords"] = [];
  for (const row of wasteRecords) {
    if (!isRecord(row)) return null;
    const machineNumber = row.machineNumber;
    const usedLeavesKg = parseNonNegativeAmount(row.usedLeavesKg, false);
    const peSheets = parseNonNegativeAmount(row.peSheets, true);
    const legacyRejectSheets = parseLegacyWasteAmount(
      row,
      "rejectSheets",
      true,
    );
    const legacyWastePeKg = parseLegacyWasteAmount(row, "wastePeKg", false);
    const legacyWasteCoverRollKg = parseLegacyWasteAmount(
      row,
      "wasteCoverRollKg",
      false,
    );
    const legacyWasteCardboardRollKg = parseLegacyWasteAmount(
      row,
      "wasteCardboardRollKg",
      false,
    );
    if (
      (machineNumber !== null &&
        (!Number.isSafeInteger(machineNumber) ||
          Number(machineNumber) < 1 ||
          Number(machineNumber) > 13)) ||
      usedLeavesKg === undefined ||
      peSheets === undefined ||
      legacyRejectSheets === undefined ||
      legacyWastePeKg === undefined ||
      legacyWasteCoverRollKg === undefined ||
      legacyWasteCardboardRollKg === undefined
    ) {
      return null;
    }
    parsedWasteRecords.push({
      machineNumber: machineNumber === null ? null : Number(machineNumber),
      usedLeavesKg,
      peSheets,
    });
  }
  const selectedWasteMachines = parsedWasteRecords
    .map((row) => row.machineNumber)
    .filter((machineNumber): machineNumber is number => machineNumber !== null);
  if (new Set(selectedWasteMachines).size !== selectedWasteMachines.length) {
    return null;
  }

  let parsedWasteTotals: TapiocaWasteTotals;
  if (wasteTotals === undefined) {
    parsedWasteTotals = {
      rejectSheets: legacyWasteFields.has("rejectSheets")
        ? legacyWasteTotals.rejectSheets
        : null,
      wastePeKg: legacyWasteFields.has("wastePeKg")
        ? legacyWasteTotals.wastePeKg
        : null,
      wasteCoverRollKg: legacyWasteFields.has("wasteCoverRollKg")
        ? legacyWasteTotals.wasteCoverRollKg
        : null,
      wasteCardboardRollKg: legacyWasteFields.has("wasteCardboardRollKg")
        ? legacyWasteTotals.wasteCardboardRollKg
        : null,
    };
  } else {
    if (!isRecord(wasteTotals)) return null;
    const rejectSheets = parseNonNegativeAmount(wasteTotals.rejectSheets, true);
    const wastePeKg = parseNonNegativeAmount(wasteTotals.wastePeKg, false);
    const wasteCoverRollKg = parseNonNegativeAmount(
      wasteTotals.wasteCoverRollKg,
      false,
    );
    const wasteCardboardRollKg = parseNonNegativeAmount(
      wasteTotals.wasteCardboardRollKg,
      false,
    );
    if (
      rejectSheets === undefined ||
      wastePeKg === undefined ||
      wasteCoverRollKg === undefined ||
      wasteCardboardRollKg === undefined
    ) {
      return null;
    }
    parsedWasteTotals = {
      rejectSheets,
      wastePeKg,
      wasteCoverRollKg,
      wasteCardboardRollKg,
    };
  }

  const parsedProducts: TapiocaProduction["products"] = [];
  for (const [index, product] of products.entries()) {
    const productType = parsedSelectedProductTypes[index];
    if (!isRecord(product) || product.productType !== productType) {
      return null;
    }
    const sacks = parseNonNegativeAmount(product.sacks, true);
    if (sacks === undefined) return null;
    parsedProducts.push({ productType, sacks });
  }

  let parsedKanjiReworkProducts: TapiocaProduction["kanjiReworkProducts"];
  if (kanjiReworkProducts !== undefined) {
    if (
      !Array.isArray(kanjiReworkProducts) ||
      kanjiReworkProducts.length > parsedSelectedProductTypes.length
    ) {
      return null;
    }
    const seenReworkTypes = new Set<string>();
    parsedKanjiReworkProducts = [];
    for (const row of kanjiReworkProducts) {
      if (!isRecord(row)) return null;
      const productType = parsedSelectedProductTypes.find(
        (allowedType) => allowedType === row.productType,
      );
      if (!productType || seenReworkTypes.has(productType)) {
        return null;
      }
      const totalResult = parseNonNegativeAmount(row.totalResult, false);
      if (totalResult === undefined) return null;
      seenReworkTypes.add(productType);
      parsedKanjiReworkProducts.push({ productType, totalResult });
    }
  }

  // Accepts both current 1-item ["Tapioka"] and legacy 2-item ["Tapioka", "Tereos"] payloads
  const parseTapiocaRawMaterialRows = (
    rows: unknown,
  ): TapiocaProduction["rawMaterials"] | null => {
    if (
      !Array.isArray(rows) ||
      (rows.length !== tapiocaRawMaterialTypes.length && rows.length !== 2)
    ) {
      return null;
    }
    const allowedLegacyOrder = ["Tapioka", "Tereos"] as const;
    let tapiokaRow: TapiocaProduction["rawMaterials"][number] | null = null;
    for (const [index, material] of rows.entries()) {
      if (
        !isRecord(material) ||
        material.materialType !== allowedLegacyOrder[index]
      ) {
        return null;
      }
      const kilograms = parseNonNegativeAmount(material.kilograms, false);
      const sacks = parseNonNegativeAmount(material.sacks, true);
      if (kilograms === undefined || sacks === undefined) return null;
      if (material.materialType === "Tapioka") {
        tapiokaRow = { materialType: "Tapioka", kilograms, sacks };
      }
    }
    return tapiokaRow ? [tapiokaRow] : null;
  };

  const parsedRawMaterials = parseTapiocaRawMaterialRows(rawMaterials);
  if (!parsedRawMaterials) return null;

  let parsedRawMaterialsByVariant: TapiocaProduction["rawMaterialsByVariant"];
  if (rawMaterialsByVariant !== undefined) {
    if (
      !Array.isArray(rawMaterialsByVariant) ||
      rawMaterialsByVariant.length > tapiocaProductTypes.length
    ) {
      return null;
    }
    const seenVariants = new Set<string>();
    parsedRawMaterialsByVariant = [];
    for (const entry of rawMaterialsByVariant) {
      if (!isRecord(entry)) return null;
      const productType = tapiocaProductTypes.find(
        (candidate) => candidate === entry.productType,
      );
      if (!productType || seenVariants.has(productType)) {
        return null;
      }
      const variantMaterials = parseTapiocaRawMaterialRows(entry.materials);
      if (!variantMaterials) return null;
      seenVariants.add(productType);
      parsedRawMaterialsByVariant.push({
        productType,
        materials: variantMaterials,
      });
    }
  }

  return {
    selectedProductTypes: parsedSelectedProductTypes,
    operatorNames: parsedOperatorNames,
    technicianNames: parsedTechnicianNames,
    machineCounters: parsedMachineCounters,
    staffAssignments: parsedStaffAssignments,
    conveyorCounter: parsedConveyorCounter,
    counterDifference: parsedCounterDifference,
    ...(parsedConveyorEntries !== undefined
      ? { conveyorCounterEntries: parsedConveyorEntries }
      : {}),
    ...(parsedPlasticRollCount !== null
      ? { plasticRollCount: parsedPlasticRollCount }
      : {}),
    plasticRollKilograms: parsedPlasticRollKilograms,
    ...(parsedPlasticRollEntries !== undefined
      ? { plasticRollEntries: parsedPlasticRollEntries }
      : {}),
    wasteTotals: parsedWasteTotals,
    wasteRecords: parsedWasteRecords,
    products: parsedProducts,
    ...(parsedKanjiReworkProducts !== undefined
      ? { kanjiReworkProducts: parsedKanjiReworkProducts }
      : {}),
    rawMaterials: parsedRawMaterials,
    ...(parsedRawMaterialsByVariant !== undefined
      ? { rawMaterialsByVariant: parsedRawMaterialsByVariant }
      : {}),
  };
}

function isCompleteMaizenaProduction(
  value: MaizenaProduction | null,
): value is MaizenaProduction {
  return Boolean(
    value &&
      value.operatorName &&
      value.machineCounters.length > 0 &&
      value.machineCounters.every(
        (row) =>
          row.machineNumber !== null &&
          (row.counter !== null || row.isError === true),
      ) &&
      value.maizenaRoll !== null &&
      value.products.some(
        (product) =>
          (product.kilograms ?? 0) > 0 || (product.dus ?? 0) > 0,
      ) &&
      value.rawMaterials.some(
        (material) =>
          (material.kilograms ?? 0) > 0 || (material.sacks ?? 0) > 0,
      ),
  );
}

function isCompleteSaguProduction(
  value: SaguProduction | null,
): value is SaguProduction {
  return Boolean(
    value &&
      value.operatorNames.length > 0 &&
      value.machineCounters.length > 0 &&
      value.machineCounters.every(
        (row) =>
          row.machineNumber !== null &&
          (row.counter !== null || row.isError === true),
      ) &&
      value.rollCounts.length > 0 &&
      value.responsibleName &&
      value.products.some((product) => (product.dus ?? 0) > 0) &&
      value.rawMaterials.some(
        (material) =>
          (material.kilograms ?? 0) > 0 || (material.sacks ?? 0) > 0,
      ),
  );
}

function isCompleteCinnamonProduction(
  value: CinnamonProduction | null,
): value is CinnamonProduction {
  return Boolean(
    value &&
      value.operatorNames.length > 0 &&
      value.machineCounters.length > 0 &&
      value.machineCounters.every(
        (row) =>
          row.machineNumber !== null &&
          (row.counter !== null || row.isError === true),
      ) &&
      value.rollCounts.length > 0 &&
      value.products.some((product) => (product.dus ?? 0) > 0) &&
      value.rawMaterials.some((material) => (material.kilograms ?? 0) > 0),
  );
}

function isCompleteTapiocaProduction(
  value: TapiocaProduction | null,
): value is TapiocaProduction {
  return Boolean(
    value &&
      value.operatorNames.length > 0 &&
      value.machineCounters.length > 0 &&
      value.machineCounters.every(
        (row) =>
          row.machineNumber !== null &&
          (row.counter !== null || row.isError === true),
      ) &&
      value.staffAssignments.length > 0 &&
      value.staffAssignments.every(
        (row) =>
          row.name &&
          (row.task !== "packing" ||
            (row.sewingMachineNumber !== null && row.color)) &&
          (row.task !== "tumpah" || row.machineNumber !== null),
      ) &&
      value.plasticRollKilograms !== null &&
      value.wasteRecords.every((row) => {
        const hasWaste = [row.usedLeavesKg, row.peSheets].some(
          (amount) => amount !== null,
        );
        return !hasWaste || row.machineNumber !== null;
      }) &&
      value.products.some((product) => (product.sacks ?? 0) > 0) &&
      value.rawMaterials.some(
        (material) =>
          (material.kilograms ?? 0) > 0 || (material.sacks ?? 0) > 0,
      ),
  );
}

/** Accepts only real calendar dates formatted as `YYYY-MM-DD`. */
export function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * Validates production handover entries and normalizes the legacy rejected-goods label.
 * Recording metadata remains optional for older payloads.
 */
export function parseProductionHandover(value: unknown): ProductionHandover | null {
  if (!isRecord(value)) return null;

  const { giver, receiver, quantityColumnCount, items, recordings } = value;
  if (
    typeof giver !== "string" ||
    !giver.trim() ||
    typeof receiver !== "string" ||
    !receiver.trim() ||
    !Number.isInteger(quantityColumnCount) ||
    Number(quantityColumnCount) < 1 ||
    !Array.isArray(items) ||
    items.length < handoverProductTypes.length - 1 ||
    items.length > handoverProductTypes.length
  ) {
    return null;
  }

  const itemsByType = new Map<
    ProductionHandover["items"][number]["productType"],
    ProductionHandover["items"][number]
  >();
  let hasQuantity = false;
  for (const item of items) {
    if (!isRecord(item)) return null;
    const rawProductType = item.productType;
    const productType =
      rawProductType === "Barang hasil jelek"
        ? "Jelek / Tertolak"
        : rawProductType;
    const { quantities, notes } = item;
    if (
      typeof productType !== "string" ||
      !handoverProductTypes.includes(
        productType as (typeof handoverProductTypes)[number],
      ) ||
      itemsByType.has(productType as ProductionHandover["items"][number]["productType"]) ||
      !Array.isArray(quantities) ||
      quantities.length !== quantityColumnCount ||
      typeof notes !== "string" ||
      notes.length > 2000
    ) {
      return null;
    }

    const parsedQuantities: (number | null)[] = [];
    for (const quantity of quantities) {
      if (quantity === null) {
        parsedQuantities.push(null);
        continue;
      }
      if (
        typeof quantity !== "number" ||
        !Number.isSafeInteger(quantity) ||
        quantity < 0
      ) {
        return null;
      }
      if (quantity > 0) hasQuantity = true;
      parsedQuantities.push(quantity);
    }

    itemsByType.set(productType as ProductionHandover["items"][number]["productType"], {
      productType: productType as ProductionHandover["items"][number]["productType"],
      quantities: parsedQuantities,
      notes: notes.trim(),
    });
  }

  // Backward compatibility: older saved reports had 7 items before "Total Kanji Perbaikan" was added.
  const requiredLegacyCount = handoverProductTypes.length - 1;
  const missingOnlyKanjiRework =
    itemsByType.size === requiredLegacyCount &&
    !itemsByType.has("Total Kanji Perbaikan");
  if (
    !hasQuantity ||
    (itemsByType.size !== handoverProductTypes.length && !missingOnlyKanjiRework)
  ) {
    return null;
  }

  const parsedItems = handoverProductTypes.map(
    (productType) =>
      itemsByType.get(productType) ?? {
        productType,
        quantities: Array.from({ length: Number(quantityColumnCount) }, () => null),
        notes: "",
      },
  );
  let parsedRecordings: ProductionHandover["recordings"];
  if (recordings !== undefined) {
    if (!Array.isArray(recordings) || recordings.length !== quantityColumnCount) {
      return null;
    }

    parsedRecordings = [];
    for (const [index, recording] of recordings.entries()) {
      if (!isRecord(recording)) return null;
      const { time, giver: recordingGiver, receiver: recordingReceiver } = recording;
      if (
        typeof time !== "string" ||
        typeof recordingGiver !== "string" ||
        typeof recordingReceiver !== "string" ||
        time.length > 5 ||
        recordingGiver.length > 120 ||
        recordingReceiver.length > 120
      ) {
        return null;
      }

      const normalizedTime = time.trim();
      const normalizedGiver = recordingGiver.trim();
      const normalizedReceiver = recordingReceiver.trim();
      const recordingHasQuantity = parsedItems.some(
        (item) => (item.quantities[index] ?? 0) > 0,
      );
      const recordingHasMetadata =
        normalizedTime !== "" ||
        normalizedGiver !== "" ||
        normalizedReceiver !== "";
      const recordingIsComplete =
        /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(normalizedTime) &&
        normalizedGiver !== "" &&
        normalizedReceiver !== "";

      if (
        (recordingHasQuantity && !recordingIsComplete) ||
        (recordingHasMetadata && !recordingIsComplete)
      ) {
        return null;
      }

      parsedRecordings.push({
        time: normalizedTime,
        giver: normalizedGiver,
        receiver: normalizedReceiver,
      });
    }
  }

  return {
    giver: giver.trim(),
    receiver: receiver.trim(),
    quantityColumnCount: Number(quantityColumnCount),
    items: parsedItems,
    ...(parsedRecordings ? { recordings: parsedRecordings } : {}),
  };
}

/** Validates the giver, receiver, confirmation state, item quantities, and notes. */
export function parseKanjiReworkHandover(value: unknown): KanjiReworkHandover | null {
  if (!isRecord(value)) return null;

  const { giver, receiver, receiverConfirmed, items, notes } = value;
  if (
    typeof giver !== "string" ||
    !giver.trim() ||
    giver.length > 120 ||
    typeof receiver !== "string" ||
    !receiver.trim() ||
    receiver.length > 120 ||
    typeof receiverConfirmed !== "boolean" ||
    !Array.isArray(items) ||
    items.length < 1 ||
    items.length > 50 ||
    typeof notes !== "string" ||
    notes.length > 2000
  ) {
    return null;
  }

  const parsedItems: KanjiReworkHandover["items"] = [];
  for (const item of items) {
    if (!isRecord(item)) return null;
    const { itemName, quantity, quantityUnit, notes: itemNotes } = item;
    if (
      typeof itemName !== "string" ||
      !itemName.trim() ||
      itemName.length > 100 ||
      typeof quantity !== "number" ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      quantity > 9_999_999_999.99 ||
      Number(quantity.toFixed(2)) !== quantity ||
      typeof quantityUnit !== "string" ||
      !quantityUnit.trim() ||
      quantityUnit.length > 30 ||
      typeof itemNotes !== "string" ||
      itemNotes.length > 2000
    ) {
      return null;
    }
    parsedItems.push({
      itemName: itemName.trim(),
      quantity,
      quantityUnit: quantityUnit.trim(),
      notes: itemNotes.trim(),
    });
  }

  return {
    giver: giver.trim(),
    receiver: receiver.trim(),
    receiverConfirmed,
    items: parsedItems,
    notes: notes.trim(),
  };
}

/** Validates a waste-material form submission before the atomic database operation. */
export function parseWasteMaterialSubmission(
  value: unknown,
): WasteMaterialSubmission | null {
  if (!isRecord(value)) return null;

  const { reportDate, submittedBy, department, status, notes, materials } = value;
  const validDepartments = ["Produksi", "Gudang", "Operasional"];

  if (
    !isValidDate(reportDate) ||
    (submittedBy !== undefined &&
      (typeof submittedBy !== "string" || !submittedBy.trim())) ||
    typeof department !== "string" ||
    !validDepartments.includes(department) ||
    (status !== "draft" && status !== "submitted") ||
    (notes !== undefined && (typeof notes !== "string" || notes.length > 2000)) ||
    !Array.isArray(materials) ||
    materials.length === 0 ||
    materials.length > wasteMaterialTypes.length
  ) {
    return null;
  }

  const itemNames = new Set<string>();
  const parsedMaterials: WasteMaterialSubmission["materials"] = [];

  for (const item of materials) {
    if (!isRecord(item)) return null;
    const { itemName, quantity, quantityUnit } = item;
    const materialType = wasteMaterialTypes.find((type) => type === itemName);

    if (
      typeof itemName !== "string" ||
      !materialType ||
      itemNames.has(itemName) ||
      typeof quantity !== "number" ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      quantity > 9_999_999_999.99 ||
      Number(quantity.toFixed(2)) !== quantity ||
      (quantityUnit !== "kg" && quantityUnit !== "bal")
    ) {
      return null;
    }

    itemNames.add(itemName);
    parsedMaterials.push({ itemName: materialType, quantity, quantityUnit });
  }

  return {
    reportDate,
    ...(typeof submittedBy === "string" ? { submittedBy: submittedBy.trim() } : {}),
    department: department as WasteMaterialSubmission["department"],
    status,
    notes: typeof notes === "string" ? notes.trim() : "",
    materials: parsedMaterials,
  };
}

export function parseSiftingReport(value: unknown): SiftingReport | null {
  if (!isRecord(value)) return null;
  const { staffNames, items, notes } = value;
  if (
    !Array.isArray(staffNames) ||
    staffNames.length === 0 ||
    staffNames.length > 50 ||
    !Array.isArray(items) ||
    items.length === 0 ||
    items.length > 50 ||
    (notes !== undefined && typeof notes !== "string")
  ) {
    return null;
  }

  const parsedStaffNames: string[] = [];
  const seenStaff = new Set<string>();
  for (const staff of staffNames) {
    if (typeof staff !== "string") return null;
    const trimmed = staff.trim();
    if (!trimmed || trimmed.length > 120) return null;
    const normalized = trimmed.toLocaleLowerCase();
    if (seenStaff.has(normalized)) continue;
    seenStaff.add(normalized);
    parsedStaffNames.push(trimmed);
  }
  if (parsedStaffNames.length === 0) return null;

  const validUnits = new Set<string>(
    siftingOutputUnitOptions.map((option) => option.value),
  );
  const parsedItems: SiftingReportItem[] = [];
  for (const item of items) {
    if (!isRecord(item)) return null;
    const {
      brand,
      kanjiSacks,
      outputBrand,
      siftedOutput,
      outputUnit,
      notes: itemNotes,
    } = item;
    const normalizedBrand =
      brand === undefined || brand === null
        ? ""
        : typeof brand === "string"
          ? brand.trim()
          : null;
    const normalizedKanjiSacks =
      kanjiSacks === undefined || kanjiSacks === null
        ? 0
        : typeof kanjiSacks === "number"
          ? kanjiSacks
          : Number.NaN;
    if (
      normalizedBrand === null ||
      normalizedBrand.length > 100 ||
      !Number.isFinite(normalizedKanjiSacks) ||
      normalizedKanjiSacks < 0 ||
      normalizedKanjiSacks > 9_999_999_999.99 ||
      Number(normalizedKanjiSacks.toFixed(2)) !== normalizedKanjiSacks ||
      typeof outputBrand !== "string" ||
      !outputBrand.trim() ||
      outputBrand.trim().length > 100 ||
      typeof siftedOutput !== "number" ||
      !Number.isFinite(siftedOutput) ||
      siftedOutput < 0 ||
      siftedOutput > 9_999_999_999.99 ||
      Number(siftedOutput.toFixed(2)) !== siftedOutput ||
      typeof outputUnit !== "string" ||
      !validUnits.has(outputUnit) ||
      (itemNotes !== undefined &&
        (typeof itemNotes !== "string" || itemNotes.trim().length > 500))
    ) {
      return null;
    }

    parsedItems.push({
      brand: normalizedBrand,
      kanjiSacks: normalizedKanjiSacks,
      outputBrand: outputBrand.trim(),
      siftedOutput,
      outputUnit: outputUnit as SiftingOutputUnit,
      notes: typeof itemNotes === "string" ? itemNotes.trim() : "",
    });
  }

  const trimmedNotes = typeof notes === "string" ? notes.trim() : "";
  if (trimmedNotes.length > 2000) return null;

  return {
    staffNames: parsedStaffNames,
    items: parsedItems,
    notes: trimmedNotes,
  };
}

/**
 * Validates the report envelope and its type-specific payload.
 * Submitted production reports must include all required production data.
 */
export function parseReportSubmission(
  value: unknown,
): Omit<OperationsReport, "id" | "reportNumber" | "createdAt"> | null {
  if (!isRecord(value)) return null;
  const {
    reportName,
    department,
    divisionId,
    reportTypeSlug,
    productionTypeId,
    reportDate,
    submittedBy,
    status,
    notes,
    machineUsage,
    bagUsage,
    productionHandover,
    kanjiReworkHandover,
    maizenaProduction,
    saguProduction,
    cinnamonProduction,
    tapiocaProduction,
    productionMaterialUsage,
    productionWeighing,
    siftingReport,
    materials,
  } = value;
  const parsedProductionHandover =
    productionHandover === undefined
      ? undefined
      : parseProductionHandover(productionHandover);
  const parsedKanjiReworkHandover =
    kanjiReworkHandover === undefined
      ? undefined
      : parseKanjiReworkHandover(kanjiReworkHandover);
  const parsedMaizenaProduction =
    maizenaProduction === undefined
      ? undefined
      : parseMaizenaProduction(maizenaProduction);
  const parsedSaguProduction =
    saguProduction === undefined
      ? undefined
      : parseSaguProduction(saguProduction);
  const parsedCinnamonProduction =
    cinnamonProduction === undefined
      ? undefined
      : parseCinnamonProduction(cinnamonProduction);
  const parsedTapiocaProduction =
    tapiocaProduction === undefined
      ? undefined
      : parseTapiocaProduction(tapiocaProduction);
  const parsedProductionMaterialUsage =
    productionMaterialUsage === undefined
      ? undefined
      : parseProductionMaterialUsage(productionMaterialUsage);
  const parsedProductionWeighing =
    productionWeighing === undefined
      ? undefined
      : parseProductionWeighing(productionWeighing);
  const parsedSiftingReport =
    siftingReport === undefined ? undefined : parseSiftingReport(siftingReport);

  if (
    typeof reportName !== "string" ||
    !reportName.trim() ||
    typeof department !== "string" ||
    !departments.includes(department as Report["department"]) ||
    typeof divisionId !== "string" ||
    !divisionIds.includes(divisionId as DivisionId) ||
    !isValidDate(reportDate) ||
    typeof submittedBy !== "string" ||
    !submittedBy.trim() ||
    (status !== "draft" && status !== "submitted") ||
    (reportTypeSlug !== undefined && typeof reportTypeSlug !== "string") ||
    (productionTypeId !== undefined &&
      (typeof productionTypeId !== "string" ||
        !productionTypeIds.includes(productionTypeId as ProductionTypeId))) ||
    (reportTypeSlug === "pemakaian-benang" && !isCompleteThreadUsage(machineUsage)) ||
    (reportTypeSlug === "pemakaian-karung" && !isCompleteBagUsage(bagUsage)) ||
    (reportTypeSlug === "pemakaian-bahan-baku-produksi" &&
      (divisionId !== "production" ||
        department !== "Produksi" ||
        !parsedProductionMaterialUsage)) ||
    (reportTypeSlug === "timbangan-hasil-produksi" &&
      (divisionId !== "production" ||
        department !== "Produksi" ||
        !parsedProductionWeighing ||
        (status === "submitted" &&
          !parsedProductionWeighing.products.some(
            (product) => product.palletRecords.length > 0,
          )))) ||
    (reportTypeSlug === "laporan-ayakan" &&
      (divisionId !== "production" ||
        department !== "Produksi" ||
        !parsedSiftingReport)) ||
    (reportTypeSlug === "serah-terima-hasil-produksi" &&
      !parsedProductionHandover) ||
    (reportTypeSlug === "perbaikan-kanji" &&
      (!parsedKanjiReworkHandover ||
        (status === "submitted" && !parsedKanjiReworkHandover.receiverConfirmed))) ||
    (productionTypeId === "maizena-rk" &&
      status === "submitted" &&
      !isCompleteMaizenaProduction(parsedMaizenaProduction ?? null)) ||
    (productionTypeId === "sagu" &&
      status === "submitted" &&
      !isCompleteSaguProduction(parsedSaguProduction ?? null)) ||
    (productionTypeId === "kayu-manis" &&
      status === "submitted" &&
      !isCompleteCinnamonProduction(parsedCinnamonProduction ?? null)) ||
    (typeof productionTypeId === "string" &&
      productionTypeId.startsWith("tapioka-") &&
      status === "submitted" &&
      !isCompleteTapiocaProduction(parsedTapiocaProduction ?? null)) ||
    (productionHandover !== undefined && !parsedProductionHandover) ||
    (kanjiReworkHandover !== undefined && !parsedKanjiReworkHandover) ||
    (maizenaProduction !== undefined && !parsedMaizenaProduction) ||
    (maizenaProduction !== undefined && productionTypeId !== "maizena-rk") ||
    (saguProduction !== undefined && !parsedSaguProduction) ||
    (saguProduction !== undefined && productionTypeId !== "sagu") ||
    (cinnamonProduction !== undefined && !parsedCinnamonProduction) ||
    (cinnamonProduction !== undefined && productionTypeId !== "kayu-manis") ||
    (tapiocaProduction !== undefined && !parsedTapiocaProduction) ||
    (tapiocaProduction !== undefined &&
      (typeof productionTypeId !== "string" ||
        !productionTypeId.startsWith("tapioka-"))) ||
    (productionMaterialUsage !== undefined &&
      (!parsedProductionMaterialUsage ||
        reportTypeSlug !== "pemakaian-bahan-baku-produksi")) ||
    (productionWeighing !== undefined &&
      (!parsedProductionWeighing ||
        reportTypeSlug !== "timbangan-hasil-produksi")) ||
    (siftingReport !== undefined &&
      (!parsedSiftingReport || reportTypeSlug !== "laporan-ayakan")) ||
    (notes !== undefined && typeof notes !== "string") ||
    (machineUsage !== undefined && !isMachineUsage(machineUsage)) ||
    (bagUsage !== undefined && !isMachineStockUsage(bagUsage)) ||
    (materials !== undefined && !isMaterials(materials))
  ) {
    return null;
  }

  return {
    reportName: reportName.trim(),
    department: department as Report["department"],
    divisionId: divisionId as DivisionId,
    ...(typeof reportTypeSlug === "string" ? { reportTypeSlug } : {}),
    ...(typeof productionTypeId === "string"
      ? { productionTypeId: productionTypeId as ProductionTypeId }
      : {}),
    reportDate,
    submittedBy: submittedBy.trim(),
    status,
    ...(typeof notes === "string" && notes.trim() ? { notes: notes.trim() } : {}),
    ...(Array.isArray(machineUsage) ? { machineUsage } : {}),
    ...(Array.isArray(bagUsage) ? { bagUsage } : {}),
    ...(parsedProductionHandover
      ? { productionHandover: parsedProductionHandover }
      : {}),
    ...(parsedKanjiReworkHandover
      ? { kanjiReworkHandover: parsedKanjiReworkHandover }
      : {}),
    ...(parsedMaizenaProduction
      ? { maizenaProduction: parsedMaizenaProduction }
      : {}),
    ...(parsedSaguProduction ? { saguProduction: parsedSaguProduction } : {}),
    ...(parsedCinnamonProduction
      ? { cinnamonProduction: parsedCinnamonProduction }
      : {}),
    ...(parsedTapiocaProduction
      ? { tapiocaProduction: parsedTapiocaProduction }
      : {}),
    ...(parsedProductionMaterialUsage
      ? { productionMaterialUsage: parsedProductionMaterialUsage }
      : {}),
    ...(parsedProductionWeighing
      ? { productionWeighing: parsedProductionWeighing }
      : {}),
    ...(parsedSiftingReport ? { siftingReport: parsedSiftingReport } : {}),
    ...(Array.isArray(materials) ? { materials } : {}),
  };
}

export interface ReportValidationFailure {
  ok: false;
  message: string;
  issues: string[];
}

export interface ReportValidationSuccess {
  ok: true;
  report: Omit<OperationsReport, "id" | "reportNumber" | "createdAt">;
}

export type ReportValidationResult =
  | ReportValidationSuccess
  | ReportValidationFailure;

function pushUnique(list: string[], message: string) {
  if (!list.includes(message)) list.push(message);
}

function diagnoseMachineCounterRows(
  rows: unknown,
  issues: string[],
  contextLabel = "Counter mesin",
  requireComplete = false,
) {
  if (!Array.isArray(rows)) {
    pushUnique(issues, `${contextLabel} harus berupa daftar baris mesin.`);
    return;
  }
  if (rows.length > 13) {
    pushUnique(issues, `${contextLabel} melebihi batas maksimal 13 mesin.`);
  }
  if (requireComplete && rows.length === 0) {
    pushUnique(issues, `${contextLabel} wajib diisi minimal 1 mesin.`);
    return;
  }
  const seen = new Set<number>();
  for (const [idx, row] of rows.entries()) {
    if (!isRecord(row)) {
      pushUnique(issues, `${contextLabel} baris ${idx + 1} tidak valid.`);
      continue;
    }
    const machineNumber = row.machineNumber;
    const isError = row.isError === true;
    if (
      machineNumber !== null &&
      (!Number.isSafeInteger(machineNumber) ||
        Number(machineNumber) < 1 ||
        Number(machineNumber) > 13)
    ) {
      pushUnique(
        issues,
        `${contextLabel} baris ${idx + 1}: nomor mesin harus M1–M13.`,
      );
    } else if (typeof machineNumber === "number") {
      if (seen.has(machineNumber)) {
        pushUnique(
          issues,
          `${contextLabel}: mesin M${machineNumber} tercatat lebih dari satu kali.`,
        );
      }
      seen.add(machineNumber);
    } else if (requireComplete) {
      pushUnique(
        issues,
        `${contextLabel} baris ${idx + 1}: nomor mesin belum dipilih.`,
      );
    }

    const parsedCounter = parseNonNegativeAmount(row.counter, true);
    if (parsedCounter === undefined) {
      const mLabel =
        typeof machineNumber === "number" ? `M${machineNumber}` : `baris ${idx + 1}`;
      pushUnique(
        issues,
        `${contextLabel} (${mLabel}): nilai counter harus berupa bilangan bulat 0 atau lebih.`,
      );
    } else if (requireComplete && parsedCounter === null && !isError) {
      const mLabel =
        typeof machineNumber === "number" ? `M${machineNumber}` : `baris ${idx + 1}`;
      pushUnique(
        issues,
        `${contextLabel} (${mLabel}): isi nilai counter atau tandai Error.`,
      );
    }
  }
}

function diagnoseMachineStockRows(
  value: unknown,
  itemLabel: "benang" | "karung",
  requireColor: boolean,
  issues: string[],
) {
  if (!Array.isArray(value) || value.length === 0) {
    pushUnique(issues, `Data pemakaian ${itemLabel} tidak boleh kosong.`);
    return;
  }
  const slotMismatch =
    !(
      value.length === machineUsageSlots.length &&
      value.every(
        (row, index) =>
          isRecord(row) &&
          row.machine === machineUsageSlots[index].machine &&
          (row.variant === undefined ||
            row.variant === machineUsageSlots[index].variant),
      )
    ) &&
    !(
      value.length === 11 &&
      value.every((row, index) => isRecord(row) && row.machine === index + 1)
    );
  if (slotMismatch) {
    pushUnique(
      issues,
      `Daftar slot mesin pemakaian ${itemLabel} tidak sesuai konfigurasi mesin.`,
    );
  }

  for (const [idx, row] of value.entries()) {
    if (!isRecord(row)) {
      pushUnique(issues, `Baris ${idx + 1} pemakaian ${itemLabel} tidak valid.`);
      continue;
    }
    const label =
      typeof row.machine === "number"
        ? `M${row.machine}${typeof row.variant === "string" && row.variant ? ` (${row.variant})` : ""}`
        : `baris ${idx + 1}`;
    const numsValid =
      Number.isInteger(row.openingStock) &&
      Number(row.openingStock) >= 0 &&
      Number.isInteger(row.added) &&
      Number(row.added) >= 0 &&
      Number.isInteger(row.remaining) &&
      Number(row.remaining) >= 0 &&
      Number.isInteger(row.used) &&
      (row.shortage === undefined ||
        (Number.isInteger(row.shortage) && Number(row.shortage) >= 0)) &&
      (row.surplus === undefined ||
        (Number.isInteger(row.surplus) && Number(row.surplus) >= 0));
    if (!numsValid) {
      pushUnique(
        issues,
        `Mesin ${label}: stok awal, tambahan, kurang, lebih, dan sisa harus berupa bilangan bulat 0 atau lebih.`,
      );
      continue;
    }
    const expectedUsed =
      Number(row.openingStock) +
      Number(row.added) -
      Number(row.shortage ?? 0) +
      Number(row.surplus ?? 0) -
      Number(row.remaining);
    if (Number(row.used) < 0 || expectedUsed < 0) {
      pushUnique(
        issues,
        `Mesin ${label}: sisa ${itemLabel} melebihi total stok tersedia (stok awal + tambahan − kurang + lebih).`,
      );
    } else if (Number(row.used) !== expectedUsed) {
      pushUnique(
        issues,
        `Mesin ${label}: nilai terpakai (${row.used}) tidak sesuai rumus (seharusnya ${expectedUsed}).`,
      );
    }
    if (requireColor) {
      const hasStock =
        Number(row.openingStock) > 0 ||
        Number(row.added) > 0 ||
        Number(row.used) > 0 ||
        Number(row.remaining) > 0 ||
        Number(row.shortage ?? 0) > 0 ||
        Number(row.surplus ?? 0) > 0;
      const validColor =
        row.color === undefined ||
        threadColors.some((color) => color === row.color);
      if (!validColor) {
        pushUnique(issues, `Mesin ${label}: warna benang tidak dikenali.`);
      } else if (hasStock && !row.color) {
        pushUnique(
          issues,
          `Mesin ${label}: warna benang wajib dipilih karena memiliki data stok.`,
        );
      }
    }
  }
}

function diagnoseProductionHandover(value: unknown, issues: string[]) {
  if (!isRecord(value)) {
    pushUnique(issues, "Data serah terima hasil produksi wajib diisi.");
    return;
  }
  if (typeof value.giver !== "string" || !value.giver.trim()) {
    pushUnique(issues, "Nama pemberi (SPV) pada serah terima wajib diisi.");
  }
  if (typeof value.receiver !== "string" || !value.receiver.trim()) {
    pushUnique(issues, "Nama penerima (Admin Gudang) pada serah terima wajib diisi.");
  }
  const colCount = value.quantityColumnCount;
  if (!Number.isInteger(colCount) || Number(colCount) < 1) {
    pushUnique(issues, "Jumlah kolom pencatatan serah terima tidak valid.");
    return;
  }
  if (!Array.isArray(value.items) || value.items.length === 0) {
    pushUnique(issues, "Rincian hasil produksi pada serah terima kosong.");
    return;
  }

  let hasQuantity = false;
  const columnHasQty = new Array<boolean>(Number(colCount)).fill(false);
  const seenTypes = new Set<string>();
  for (const item of value.items) {
    if (!isRecord(item)) {
      pushUnique(issues, "Terdapat baris produk serah terima yang tidak valid.");
      continue;
    }
    const rawType = item.productType;
    const productType =
      rawType === "Barang hasil jelek" ? "Jelek / Tertolak" : rawType;
    if (
      typeof productType !== "string" ||
      !handoverProductTypes.includes(
        productType as (typeof handoverProductTypes)[number],
      )
    ) {
      pushUnique(issues, `Jenis produk serah terima tidak valid (${String(rawType)}).`);
      continue;
    }
    if (seenTypes.has(productType)) {
      pushUnique(issues, `Jenis produk "${productType}" tercatat lebih dari satu kali.`);
    }
    seenTypes.add(productType);

    if (!Array.isArray(item.quantities) || item.quantities.length !== colCount) {
      pushUnique(
        issues,
        `Baris "${productType}": jumlah kolom quantity tidak sesuai (${colCount} kolom).`,
      );
    } else {
      for (const [colIdx, qty] of item.quantities.entries()) {
        if (qty === null) continue;
        if (typeof qty !== "number" || !Number.isSafeInteger(qty) || qty < 0) {
          pushUnique(
            issues,
            `Baris "${productType}" kolom ${colIdx + 1}: quantity harus berupa bilangan bulat 0 atau lebih.`,
          );
        } else if (qty > 0) {
          hasQuantity = true;
          columnHasQty[colIdx] = true;
        }
      }
    }
    if (typeof item.notes !== "string" || item.notes.length > 2000) {
      pushUnique(
        issues,
        `Baris "${productType}": keterangan tidak valid atau terlalu panjang (maks. 2000 karakter).`,
      );
    }
  }

  if (!hasQuantity) {
    pushUnique(
      issues,
      "Rincian hasil produksi: isi minimal 1 quantity lebih dari 0.",
    );
  }

  if (value.recordings !== undefined) {
    if (!Array.isArray(value.recordings) || value.recordings.length !== colCount) {
      pushUnique(
        issues,
        "Metadata jam/pemberi/penerima pencatatan tidak sesuai jumlah kolom quantity.",
      );
    } else {
      for (const [idx, rec] of value.recordings.entries()) {
        if (!isRecord(rec)) {
          pushUnique(issues, `Metadata Pencatatan ${idx + 1} tidak valid.`);
          continue;
        }
        const time = typeof rec.time === "string" ? rec.time.trim() : "";
        const giver = typeof rec.giver === "string" ? rec.giver.trim() : "";
        const receiver =
          typeof rec.receiver === "string" ? rec.receiver.trim() : "";
        const needsComplete =
          columnHasQty[idx] || Boolean(time || giver || receiver);
        if (!needsComplete) continue;

        const missingParts: string[] = [];
        if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
          missingParts.push("jam pencatatan (format HH:MM)");
        }
        if (!giver) missingParts.push("nama pemberi (SPV)");
        if (!receiver) missingParts.push("nama penerima (Admin Gudang)");
        if (missingParts.length > 0) {
          pushUnique(
            issues,
            `Pencatatan ${idx + 1}: lengkapi ${missingParts.join(", ")}.`,
          );
        }
      }
    }
  }
}

function diagnoseTapiocaProduction(
  value: unknown,
  requireComplete: boolean,
  issues: string[],
) {
  if (!isRecord(value)) {
    pushUnique(issues, "Data laporan produksi Tapioka tidak ditemukan.");
    return;
  }
  const selected = Array.isArray(value.selectedProductTypes)
    ? value.selectedProductTypes.filter((v): v is string =>
        tapiocaProductTypes.includes(v as (typeof tapiocaProductTypes)[number]),
      )
    : value.selectedProductTypes === undefined
      ? [...tapiocaProductTypes]
      : [];
  if (selected.length === 0) {
    pushUnique(
      issues,
      "Varian produksi Tapioka: pilih minimal 1 varian yang diproduksi.",
    );
  }
  const operators = Array.isArray(value.operatorNames)
    ? value.operatorNames.filter((n) => typeof n === "string" && n.trim())
    : [];
  if (requireComplete && operators.length === 0) {
    pushUnique(issues, "Operator mesin: isi minimal 1 nama operator.");
  }

  if (!Array.isArray(value.machineCounters)) {
    pushUnique(issues, "Counter mesin per varian tidak valid.");
  } else {
    if (requireComplete && value.machineCounters.length === 0) {
      pushUnique(issues, "Counter mesin per varian: isi minimal 1 baris mesin.");
    }
    const seenKeys = new Set<string>();
    for (const [idx, row] of value.machineCounters.entries()) {
      if (!isRecord(row)) {
        pushUnique(issues, `Counter mesin baris ${idx + 1} tidak valid.`);
        continue;
      }
      const pType = typeof row.productType === "string" ? row.productType : "";
      const mNum = row.machineNumber;
      const isError = row.isError === true;
      if (!selected.includes(pType)) {
        pushUnique(
          issues,
          `Counter mesin baris ${idx + 1}: varian "${pType || "-"}" tidak termasuk varian produksi yang dipilih.`,
        );
      }
      if (
        mNum !== null &&
        (!Number.isSafeInteger(mNum) || Number(mNum) < 1 || Number(mNum) > 13)
      ) {
        pushUnique(
          issues,
          `Counter mesin baris ${idx + 1}: nomor mesin harus M1–M13.`,
        );
      } else if (typeof mNum === "number") {
        const key = `${pType}:${mNum}`;
        if (seenKeys.has(key)) {
          pushUnique(
            issues,
            `Counter mesin: M${mNum} tercatat ganda pada varian ${pType}.`,
          );
        }
        seenKeys.add(key);
      } else if (requireComplete) {
        pushUnique(
          issues,
          `Counter mesin baris ${idx + 1} (${pType}): nomor mesin belum dipilih.`,
        );
      }
      const parsedCounter = parseNonNegativeAmount(row.counter, true);
      if (parsedCounter === undefined) {
        pushUnique(
          issues,
          `Counter mesin baris ${idx + 1}: angka counter harus bilangan bulat 0 atau lebih.`,
        );
      } else if (requireComplete && parsedCounter === null && !isError) {
        const mLabel = typeof mNum === "number" ? `M${mNum}` : `baris ${idx + 1}`;
        pushUnique(
          issues,
          `Counter mesin ${pType} (${mLabel}): isi nilai counter atau tandai Error.`,
        );
      }
    }
  }

  if (!Array.isArray(value.staffAssignments)) {
    pushUnique(issues, "Pembagian tugas staf tidak valid.");
  } else {
    if (requireComplete && value.staffAssignments.length === 0) {
      pushUnique(issues, "Pembagian tugas staf: isi minimal 1 petugas.");
    }
    for (const [idx, row] of value.staffAssignments.entries()) {
      if (!isRecord(row)) {
        pushUnique(issues, `Pembagian tugas staf baris ${idx + 1} tidak valid.`);
        continue;
      }
      const name = typeof row.name === "string" ? row.name.trim() : "";
      const task = typeof row.task === "string" ? row.task : "";
      const label = name || `baris ${idx + 1}`;
      if (requireComplete && !name) {
        pushUnique(issues, `Pembagian tugas staf baris ${idx + 1}: nama petugas wajib diisi.`);
      }
      if (task !== "tumpah" && row.machineNumber !== null) {
        pushUnique(
          issues,
          `Pembagian tugas staf (${label}): mesin tumpah hanya boleh diisi untuk tugas Tumpah.`,
        );
      }
      if (
        task !== "packing" &&
        (row.sewingMachineNumber !== null || row.color !== null)
      ) {
        pushUnique(
          issues,
          `Pembagian tugas staf (${label}): mesin jahit & warna benang hanya boleh diisi untuk tugas Packing.`,
        );
      }
      if (requireComplete && task === "tumpah" && row.machineNumber === null) {
        pushUnique(
          issues,
          `Tugas Tumpah (${label}): pilih nomor mesin tumpah.`,
        );
      }
      if (
        requireComplete &&
        task === "packing" &&
        (row.sewingMachineNumber === null ||
          typeof row.color !== "string" ||
          !row.color.trim())
      ) {
        const missing = [
          row.sewingMachineNumber === null ? "mesin jahit (MJ)" : null,
          typeof row.color !== "string" || !row.color.trim()
            ? "warna benang"
            : null,
        ].filter(Boolean);
        pushUnique(
          issues,
          `Tugas Packing (${label}): lengkapi ${missing.join(" & ")}.`,
        );
      }
    }
  }

  if (Array.isArray(value.plasticRollEntries)) {
    if (value.plasticRollEntries.length > TAPIOCA_MAX_PLASTIC_ROLL_ENTRIES_TOTAL) {
      pushUnique(
        issues,
        `Plastik roll melebihi batas maksimal ${TAPIOCA_MAX_PLASTIC_ROLL_ENTRIES_TOTAL} baris.`,
      );
    }
    for (const [idx, entry] of value.plasticRollEntries.entries()) {
      if (!isRecord(entry)) {
        pushUnique(issues, `Plastik roll baris ${idx + 1} tidak valid.`);
        continue;
      }
      if (
        entry.rollType !== undefined &&
        entry.rollType !== null &&
        entry.rollType !== "" &&
        !tapiocaPlasticRollTypes.includes(entry.rollType as TapiocaPlasticRollType)
      ) {
        pushUnique(
          issues,
          `Plastik roll baris ${idx + 1}: jenis roll "${String(entry.rollType)}" harus Single atau Multi.`,
        );
      }
      if (
        entry.variant !== undefined &&
        entry.variant !== null &&
        entry.variant !== "" &&
        !tapiocaPlasticRollVariants.includes(entry.variant as TapiocaPlasticRollVariant)
      ) {
        pushUnique(
          issues,
          `Plastik roll baris ${idx + 1}: varian roll "${String(entry.variant)}" tidak dikenali.`,
        );
      }
    }
  }
  const parsedRollKg = parseNonNegativeAmount(value.plasticRollKilograms, false);
  if (parsedRollKg === undefined) {
    pushUnique(issues, "Berat plastik roll (kg) harus berupa angka 0 atau lebih.");
  } else if (requireComplete && parsedRollKg === null) {
    pushUnique(issues, "Plastik roll: isi minimal 1 berat roll (kg).");
  }

  if (Array.isArray(value.wasteRecords)) {
    const seenWaste = new Set<number>();
    for (const [idx, row] of value.wasteRecords.entries()) {
      if (!isRecord(row)) continue;
      const mNum = row.machineNumber;
      const hasWaste =
        (row.usedLeavesKg !== null && row.usedLeavesKg !== undefined) ||
        (row.peSheets !== null && row.peSheets !== undefined);
      if (typeof mNum === "number") {
        if (seenWaste.has(mNum)) {
          pushUnique(issues, `Catatan waste: mesin M${mNum} tercatat lebih dari satu kali.`);
        }
        seenWaste.add(mNum);
      } else if (requireComplete && hasWaste) {
        pushUnique(
          issues,
          `Catatan waste baris ${idx + 1}: pilih nomor mesin untuk data waste yang diisi.`,
        );
      }
    }
  }

  if (!Array.isArray(value.products) || value.products.length !== selected.length) {
    pushUnique(
      issues,
      "Hasil produksi Tapioka: jumlah baris hasil tidak sesuai varian yang dipilih.",
    );
  } else if (requireComplete) {
    const hasOutput = value.products.some(
      (row) => isRecord(row) && typeof row.sacks === "number" && row.sacks > 0,
    );
    if (!hasOutput) {
      pushUnique(
        issues,
        "Hasil produksi: isi minimal 1 varian hasil produksi (zak > 0).",
      );
    }
  }

  if (Array.isArray(value.rawMaterials) && requireComplete) {
    const hasMaterial = value.rawMaterials.some(
      (row) =>
        isRecord(row) &&
        ((typeof row.kilograms === "number" && row.kilograms > 0) ||
          (typeof row.sacks === "number" && row.sacks > 0)),
    );
    if (!hasMaterial) {
      pushUnique(
        issues,
        "Bahan baku terpakai: isi minimal 1 bahan baku Tapioka (zak/kg > 0).",
      );
    }
  }
}

function diagnoseMaizenaProduction(
  value: unknown,
  requireComplete: boolean,
  issues: string[],
) {
  if (!isRecord(value)) {
    pushUnique(issues, "Data laporan produksi Maizena RK tidak ditemukan.");
    return;
  }
  if (requireComplete && (typeof value.operatorName !== "string" || !value.operatorName.trim())) {
    pushUnique(issues, "Operator mesin Maizena RK wajib diisi.");
  }
  diagnoseMachineCounterRows(
    value.machineCounters,
    issues,
    "Counter mesin Maizena RK",
    requireComplete,
  );
  if (Array.isArray(value.rollEntries)) {
    if (value.rollEntries.length > MAIZENA_MAX_ROLL_ENTRIES_TOTAL) {
      pushUnique(
        issues,
        `Roll plastik Maizena melebihi batas maksimal ${MAIZENA_MAX_ROLL_ENTRIES_TOTAL} baris.`,
      );
    }
    for (const [idx, entry] of value.rollEntries.entries()) {
      if (
        isRecord(entry) &&
        entry.variant !== undefined &&
        entry.variant !== null &&
        entry.variant !== "" &&
        !maizenaRollVariants.includes(entry.variant as MaizenaRollVariant)
      ) {
        pushUnique(
          issues,
          `Roll plastik Maizena baris ${idx + 1}: varian "${String(entry.variant)}" tidak dikenali.`,
        );
      }
    }
  }
  const roll = parseNonNegativeAmount(value.maizenaRoll, true);
  if (roll === undefined) {
    pushUnique(issues, "Jumlah roll plastik Maizena tidak valid.");
  } else if (requireComplete && (roll === null || roll <= 0)) {
    pushUnique(issues, "Roll plastik Maizena: isi minimal 1 berat roll (kg).");
  }
  if (requireComplete && Array.isArray(value.products)) {
    const hasOutput = value.products.some(
      (p) =>
        isRecord(p) &&
        ((typeof p.kilograms === "number" && p.kilograms > 0) ||
          (typeof p.dus === "number" && p.dus > 0)),
    );
    if (!hasOutput) {
      pushUnique(issues, "Hasil produksi Maizena RK: isi minimal 1 produk (dus > 0).");
    }
  }
  if (requireComplete && Array.isArray(value.rawMaterials)) {
    const hasMat = value.rawMaterials.some(
      (m) =>
        isRecord(m) &&
        ((typeof m.kilograms === "number" && m.kilograms > 0) ||
          (typeof m.sacks === "number" && m.sacks > 0)),
    );
    if (!hasMat) {
      pushUnique(issues, "Bahan baku terpakai Maizena RK: isi minimal 1 bahan (zak/kg > 0).");
    }
  }
}

function diagnoseSaguProduction(
  value: unknown,
  requireComplete: boolean,
  issues: string[],
) {
  if (!isRecord(value)) {
    pushUnique(issues, "Data laporan produksi Sagu tidak ditemukan.");
    return;
  }
  const operators = Array.isArray(value.operatorNames)
    ? value.operatorNames.filter((n) => typeof n === "string" && n.trim())
    : [];
  if (requireComplete && operators.length === 0) {
    pushUnique(issues, "Operator mesin Sagu: isi minimal 1 nama operator.");
  }
  if (
    requireComplete &&
    (typeof value.responsibleName !== "string" || !value.responsibleName.trim())
  ) {
    pushUnique(issues, "Penanggung jawab produksi Sagu wajib diisi.");
  }
  diagnoseMachineCounterRows(
    value.machineCounters,
    issues,
    "Counter mesin Sagu",
    requireComplete,
  );
  if (Array.isArray(value.rollEntries)) {
    if (value.rollEntries.length > SAGU_MAX_ROLL_ENTRIES_TOTAL) {
      pushUnique(
        issues,
        `Roll plastik Sagu melebihi batas maksimal ${SAGU_MAX_ROLL_ENTRIES_TOTAL} baris.`,
      );
    }
    for (const [idx, entry] of value.rollEntries.entries()) {
      if (
        isRecord(entry) &&
        entry.variant !== undefined &&
        entry.variant !== null &&
        entry.variant !== "" &&
        !saguRollVariants.includes(entry.variant as SaguRollVariant)
      ) {
        pushUnique(
          issues,
          `Roll plastik Sagu baris ${idx + 1}: varian "${String(entry.variant)}" tidak dikenali.`,
        );
      }
    }
  }
  const hasRoll =
    Array.isArray(value.rollCounts) && value.rollCounts.length > 0;
  if (requireComplete && !hasRoll) {
    pushUnique(issues, "Roll plastik Sagu: isi minimal 1 berat roll (kg).");
  }
  if (requireComplete && Array.isArray(value.products)) {
    const hasOutput = value.products.some(
      (p) => isRecord(p) && typeof p.dus === "number" && p.dus > 0,
    );
    if (!hasOutput) {
      pushUnique(issues, "Hasil produksi Sagu: isi minimal 1 varian (dus > 0).");
    }
  }
  if (requireComplete && Array.isArray(value.rawMaterials)) {
    const hasMat = value.rawMaterials.some(
      (m) =>
        isRecord(m) &&
        ((typeof m.kilograms === "number" && m.kilograms > 0) ||
          (typeof m.sacks === "number" && m.sacks > 0)),
    );
    if (!hasMat) {
      pushUnique(issues, "Bahan baku terpakai Sagu: isi minimal 1 bahan (zak/kg > 0).");
    }
  }
}

function diagnoseCinnamonProduction(
  value: unknown,
  requireComplete: boolean,
  issues: string[],
) {
  if (!isRecord(value)) {
    pushUnique(issues, "Data laporan produksi Kayu Manis tidak ditemukan.");
    return;
  }
  const operators = Array.isArray(value.operatorNames)
    ? value.operatorNames.filter((n) => typeof n === "string" && n.trim())
    : [];
  if (requireComplete && operators.length === 0) {
    pushUnique(issues, "Operator mesin Kayu Manis: isi minimal 1 nama operator.");
  }
  diagnoseMachineCounterRows(
    value.machineCounters,
    issues,
    "Counter mesin Kayu Manis",
    requireComplete,
  );
  if (
    requireComplete &&
    (!Array.isArray(value.rollCounts) || value.rollCounts.length === 0)
  ) {
    pushUnique(issues, "Pencatatan roll Kayu Manis: isi minimal 1 baris roll.");
  }
  if (requireComplete && Array.isArray(value.products)) {
    const hasOutput = value.products.some(
      (p) => isRecord(p) && typeof p.dus === "number" && p.dus > 0,
    );
    if (!hasOutput) {
      pushUnique(issues, "Hasil produksi Kayu Manis: isi minimal 1 merk (dus > 0).");
    }
  }
  if (requireComplete && Array.isArray(value.rawMaterials)) {
    const hasMat = value.rawMaterials.some(
      (m) => isRecord(m) && typeof m.kilograms === "number" && m.kilograms > 0,
    );
    if (!hasMat) {
      pushUnique(issues, "Bahan baku terpakai Kayu Manis: isi minimal 1 bahan (kg > 0).");
    }
  }
}

function diagnoseSiftingReport(value: unknown, issues: string[]) {
  if (!isRecord(value)) {
    pushUnique(issues, "Data laporan ayakan tidak ditemukan.");
    return;
  }
  const staff = Array.isArray(value.staffNames)
    ? value.staffNames.filter((s) => typeof s === "string" && s.trim())
    : [];
  if (staff.length === 0) {
    pushUnique(issues, "Nama staff bagian ayakan wajib diisi minimal 1 orang.");
  }
  if (!Array.isArray(value.items) || value.items.length === 0) {
    pushUnique(issues, "Daftar hasil ayakan wajib diisi minimal 1 baris.");
    return;
  }
  const validUnits = new Set<string>(siftingOutputUnitOptions.map((o) => o.value));
  for (const [idx, item] of value.items.entries()) {
    if (!isRecord(item)) {
      pushUnique(issues, `Hasil ayakan baris ${idx + 1} tidak valid.`);
      continue;
    }
    if (typeof item.outputBrand !== "string" || !item.outputBrand.trim()) {
      pushUnique(issues, `Hasil ayakan baris ${idx + 1}: jenis (Food / Non Food) wajib dipilih.`);
    }
    const out = item.siftedOutput;
    if (
      typeof out !== "number" ||
      !Number.isFinite(out) ||
      out < 0 ||
      out > 9_999_999_999.99 ||
      Number(out.toFixed(2)) !== out
    ) {
      pushUnique(
        issues,
        `Hasil ayakan baris ${idx + 1}: jumlah hasil harus berupa angka >= 0 (maks. 2 desimal).`,
      );
    }
    if (typeof item.outputUnit !== "string" || !validUnits.has(item.outputUnit)) {
      pushUnique(
        issues,
        `Hasil ayakan baris ${idx + 1}: satuan harus zak atau dus.`,
      );
    }
  }
}

function diagnoseProductionWeighing(
  value: unknown,
  requireComplete: boolean,
  issues: string[],
) {
  if (!isRecord(value) || !Array.isArray(value.products) || value.products.length === 0) {
    pushUnique(issues, "Data timbangan hasil produksi kosong atau tidak valid.");
    return;
  }
  let totalPallets = 0;
  for (const product of value.products) {
    if (!isRecord(product) || !Array.isArray(product.palletRecords)) {
      pushUnique(issues, "Format data produk timbangan tidak valid.");
      continue;
    }
    const productName =
      typeof product.productType === "string" ? product.productType : "Produk";
    const labels = new Set<string>();
    for (const [idx, rec] of product.palletRecords.entries()) {
      totalPallets += 1;
      if (!isRecord(rec)) {
        pushUnique(issues, `${productName} palet #${idx + 1} tidak valid.`);
        continue;
      }
      const label =
        typeof rec.palletLabel === "string" ? rec.palletLabel.trim() : "";
      if (!label) {
        pushUnique(issues, `${productName} palet #${idx + 1}: nomor/label palet wajib diisi.`);
      } else if (label.length > 80) {
        pushUnique(issues, `${productName} palet "${label.slice(0, 20)}...": label terlalu panjang (maks. 80 karakter).`);
      } else {
        const key = label.toLocaleLowerCase();
        if (labels.has(key)) {
          pushUnique(issues, `${productName}: nomor palet "${label}" tercatat ganda.`);
        }
        labels.add(key);
      }
      const qty = rec.quantityZak;
      if (
        typeof qty !== "number" ||
        !Number.isSafeInteger(qty) ||
        qty < 1 ||
        qty > 9_999_999
      ) {
        pushUnique(
          issues,
          `${productName}${label ? ` (${label})` : ` palet #${idx + 1}`}: quantity zak harus bilangan bulat minimal 1.`,
        );
      }
    }
  }
  if (requireComplete && totalPallets === 0) {
    pushUnique(
      issues,
      "Timbangan hasil produksi: isi minimal 1 data palet sebelum mengirim laporan.",
    );
  }
}

function diagnoseProductionMaterialUsage(value: unknown, issues: string[]) {
  if (!isRecord(value) || !Array.isArray(value.materials) || value.materials.length === 0) {
    pushUnique(issues, "Data pemakaian bahan baku produksi tidak lengkap.");
    return;
  }
  for (const material of value.materials) {
    if (!isRecord(material) || !Array.isArray(material.machines)) {
      pushUnique(issues, "Format daftar mesin pada pemakaian bahan baku tidak valid.");
      continue;
    }
    const matLabel =
      typeof material.materialType === "string"
        ? material.materialType
        : "Bahan baku";
    if (material.machines.length !== 12 && material.machines.length !== 13) {
      pushUnique(
        issues,
        `${matLabel}: jumlah mesin harus 12 atau 13 mesin.`,
      );
      continue;
    }
    for (const [mIdx, machine] of material.machines.entries()) {
      if (!isRecord(machine)) continue;
      const mLabel = `${matLabel} M${mIdx + 1}`;
      const opening = parseNonNegativeAmount(machine.openingStock, true);
      const used = parseNonNegativeAmount(machine.used, true);
      const remaining = parseNonNegativeAmount(machine.remaining, true);
      if (
        opening === null ||
        opening === undefined ||
        used === null ||
        used === undefined ||
        remaining === null ||
        remaining === undefined
      ) {
        pushUnique(
          issues,
          `${mLabel}: stok awal, terpakai, dan sisa harus berupa bilangan bulat 0 atau lebih.`,
        );
      }
      if (!Array.isArray(machine.palletQuantities) || machine.palletQuantities.length !== 20) {
        pushUnique(issues, `${mLabel}: jumlah kolom palet harus 20 kolom.`);
      } else if (
        machine.palletQuantities.some(
          (q) => parseNonNegativeAmount(q, true) === null || parseNonNegativeAmount(q, true) === undefined,
        )
      ) {
        pushUnique(
          issues,
          `${mLabel}: semua nilai palet harus berupa bilangan bulat 0 atau lebih.`,
        );
      }
    }
  }
}

/**
 * Validates a report submission and returns itemized Indonesian error details when invalid.
 */
export function validateReportSubmission(value: unknown): ReportValidationResult {
  const report = parseReportSubmission(value);
  if (report) return { ok: true, report };

  const issues: string[] = [];
  if (!isRecord(value)) {
    return {
      ok: false,
      message: "Data laporan tidak lengkap atau tidak valid.",
      issues: ["Format payload laporan harus berupa objek JSON yang valid."],
    };
  }

  const {
    reportName,
    department,
    divisionId,
    reportTypeSlug,
    productionTypeId,
    reportDate,
    submittedBy,
    status,
    machineUsage,
    bagUsage,
    productionHandover,
    kanjiReworkHandover,
    maizenaProduction,
    saguProduction,
    cinnamonProduction,
    tapiocaProduction,
    productionMaterialUsage,
    productionWeighing,
    siftingReport,
  } = value;

  if (typeof reportName !== "string" || !reportName.trim()) {
    pushUnique(issues, "Nama laporan wajib diisi.");
  }
  if (
    typeof department !== "string" ||
    !departments.includes(department as Report["department"])
  ) {
    pushUnique(issues, "Departemen / bagian laporan tidak valid.");
  }
  if (
    typeof divisionId !== "string" ||
    !divisionIds.includes(divisionId as DivisionId)
  ) {
    pushUnique(issues, "Divisi laporan tidak valid.");
  }
  if (!isValidDate(reportDate)) {
    pushUnique(issues, "Tanggal laporan wajib diisi dengan format tanggal yang valid (YYYY-MM-DD).");
  }
  if (typeof submittedBy !== "string" || !submittedBy.trim()) {
    pushUnique(issues, "Nama pelapor wajib diisi (pastikan sesi login aktif).");
  }
  if (status !== "draft" && status !== "submitted") {
    pushUnique(issues, "Status laporan harus draft atau submitted.");
  }

  const isSubmitted = status === "submitted";

  if (reportTypeSlug === "pemakaian-benang") {
    diagnoseMachineStockRows(machineUsage, "benang", true, issues);
  }
  if (reportTypeSlug === "pemakaian-karung") {
    diagnoseMachineStockRows(bagUsage, "karung", false, issues);
  }
  if (reportTypeSlug === "serah-terima-hasil-produksi" || productionHandover !== undefined) {
    diagnoseProductionHandover(productionHandover, issues);
  }
  if (reportTypeSlug === "pemakaian-bahan-baku-produksi" || productionMaterialUsage !== undefined) {
    diagnoseProductionMaterialUsage(productionMaterialUsage, issues);
  }
  if (reportTypeSlug === "timbangan-hasil-produksi" || productionWeighing !== undefined) {
    diagnoseProductionWeighing(productionWeighing, isSubmitted, issues);
  }
  if (reportTypeSlug === "laporan-ayakan" || siftingReport !== undefined) {
    diagnoseSiftingReport(siftingReport, issues);
  }
  if (reportTypeSlug === "perbaikan-kanji" || kanjiReworkHandover !== undefined) {
    const parsedKanji = parseKanjiReworkHandover(kanjiReworkHandover);
    if (!parsedKanji) {
      pushUnique(
        issues,
        "Data serah terima perbaikan kanji belum lengkap (pemberi, penerima, dan minimal 1 barang dengan jumlah > 0).",
      );
    } else if (isSubmitted && !parsedKanji.receiverConfirmed) {
      pushUnique(issues, "Konfirmasi penerima gudang wajib dicentang sebelum mengirim laporan.");
    }
  }
  if (
    (typeof productionTypeId === "string" && productionTypeId.startsWith("tapioka-")) ||
    tapiocaProduction !== undefined
  ) {
    diagnoseTapiocaProduction(tapiocaProduction, isSubmitted, issues);
  }
  if (productionTypeId === "maizena-rk" || maizenaProduction !== undefined) {
    diagnoseMaizenaProduction(maizenaProduction, isSubmitted, issues);
  }
  if (productionTypeId === "sagu" || saguProduction !== undefined) {
    diagnoseSaguProduction(saguProduction, isSubmitted, issues);
  }
  if (productionTypeId === "kayu-manis" || cinnamonProduction !== undefined) {
    diagnoseCinnamonProduction(cinnamonProduction, isSubmitted, issues);
  }

  const cappedIssues =
    issues.length > 12
      ? [...issues.slice(0, 12), `...dan ${issues.length - 12} kesalahan lainnya.`]
      : issues;

  return {
    ok: false,
    message:
      cappedIssues.length > 0
        ? "Data laporan belum lengkap atau tidak valid — periksa bagian berikut:"
        : "Data laporan tidak lengkap atau tidak valid. Periksa kembali semua kolom wajib sebelum menyimpan.",
    issues: cappedIssues,
  };
}

/**
 * Validates a waste-material report submission with itemized Indonesian error details.
 */
export function validateWasteMaterialSubmission(
  value: unknown,
):
  | { ok: true; submission: WasteMaterialSubmission }
  | { ok: false; message: string; issues: string[] } {
  const submission = parseWasteMaterialSubmission(value);
  if (submission) return { ok: true, submission };

  const issues: string[] = [];
  if (!isRecord(value)) {
    return {
      ok: false,
      message: "Data laporan barang bekas tidak valid.",
      issues: ["Format payload laporan harus berupa objek JSON yang valid."],
    };
  }
  const validDepartments = ["Produksi", "Gudang", "Operasional"];
  if (!isValidDate(value.reportDate)) {
    pushUnique(issues, "Tanggal laporan wajib diisi dengan format tanggal yang valid.");
  }
  if (typeof value.department !== "string" || !validDepartments.includes(value.department)) {
    pushUnique(issues, "Bagian / divisi harus Produksi, Gudang, atau Operasional.");
  }
  if (value.status !== "draft" && value.status !== "submitted") {
    pushUnique(issues, "Status laporan harus draft atau submitted.");
  }
  if (value.notes !== undefined && (typeof value.notes !== "string" || value.notes.length > 2000)) {
    pushUnique(issues, "Catatan terlalu panjang (maks. 2000 karakter).");
  }
  if (!Array.isArray(value.materials) || value.materials.length === 0) {
    pushUnique(issues, "Daftar barang bekas: isi minimal 1 jenis barang dengan jumlah lebih dari 0.");
  } else {
    const seen = new Set<string>();
    for (const [idx, item] of value.materials.entries()) {
      if (!isRecord(item)) {
        pushUnique(issues, `Barang bekas baris ${idx + 1} tidak valid.`);
        continue;
      }
      const name = typeof item.itemName === "string" ? item.itemName : "";
      if (!wasteMaterialTypes.includes(name as (typeof wasteMaterialTypes)[number])) {
        pushUnique(issues, `Baris ${idx + 1}: jenis barang "${name || "-"}" tidak dikenali.`);
      } else if (seen.has(name)) {
        pushUnique(issues, `Barang "${name}" tercatat lebih dari satu kali.`);
      } else {
        seen.add(name);
      }
      const qty = item.quantity;
      if (
        typeof qty !== "number" ||
        !Number.isFinite(qty) ||
        qty <= 0 ||
        qty > 9_999_999_999.99 ||
        Number(qty.toFixed(2)) !== qty
      ) {
        pushUnique(
          issues,
          `${name || `Baris ${idx + 1}`}: jumlah harus lebih dari 0 dengan maksimal 2 angka desimal.`,
        );
      }
      if (item.quantityUnit !== "kg" && item.quantityUnit !== "bal") {
        pushUnique(
          issues,
          `${name || `Baris ${idx + 1}`}: satuan harus kg atau bal.`,
        );
      }
    }
  }

  return {
    ok: false,
    message:
      issues.length > 0
        ? "Data laporan barang bekas belum lengkap atau tidak valid — periksa bagian berikut:"
        : "Tanggal, bagian, status, atau detail barang tidak valid.",
    issues,
  };
}
