import { describe, expect, it } from "vitest";
import {
  isValidDate,
  parseCinnamonProduction,
  parseKanjiReworkHandover,
  parseMaizenaProduction,
  parseProductionHandover,
  parseProductionMaterialUsage,
  parseProductionWeighing,
  parseReportSubmission,
  parseSaguProduction,
  parseSiftingReport,
  parseTapiocaProduction,
  parseWasteMaterialSubmission,
  validateReportSubmission,
  validateWasteMaterialSubmission,
} from "@/lib/operationsValidation";
import { handoverProductTypes } from "@/types/productionHandover";
import { productionMaterialTypes } from "@/types/productionMaterialUsage";
import { productionWeighingProductTypes } from "@/types/productionWeighing";
import { machineUsageSlots } from "@/types/threadUsage";

function makeMaterialUsagePayload() {
  return {
    materials: productionMaterialTypes.map((materialType) => ({
      materialType,
      machines: Array.from({ length: 12 }, (_, index) => ({
        machineNumber: index + 1,
        openingStock: 10,
        palletQuantities: Array.from({ length: 20 }, (_, palletIndex) =>
          palletIndex === 0 ? 5 : 0,
        ),
        used: 3,
        remaining: 12,
      })),
    })),
  };
}

function makeWeighingPayload(withPallet = true) {
  return {
    products: productionWeighingProductTypes.map((productType, index) => ({
      productType,
      palletRecords:
        withPallet && index === 0
          ? [{ palletLabel: "Palet 1", quantityZak: 40 }]
          : [],
    })),
  };
}

describe("operationsValidation", () => {
  it("validates real calendar dates formatted as YYYY-MM-DD", () => {
    expect(isValidDate("2026-11-29")).toBe(true);
    expect(isValidDate("2024-02-29")).toBe(true);
    expect(isValidDate("2026-02-29")).toBe(false);
    expect(isValidDate("2026-13-01")).toBe(false);
    expect(isValidDate("29-11-2026")).toBe(false);
    expect(isValidDate(null)).toBe(false);
  });

  it("validates waste material submissions and rejects duplicates or invalid decimals", () => {
    const valid = parseWasteMaterialSubmission({
      reportDate: "2026-11-29",
      submittedBy: "EMP-001",
      department: "Operasional",
      status: "submitted",
      notes: "  Kardus kering  ",
      materials: [
        { itemName: "Kardus bekas", quantity: 12.5, quantityUnit: "kg" },
        { itemName: "Plastik PE bekas", quantity: 3, quantityUnit: "bal" },
        { itemName: "Reject PE", quantity: 4.25, quantityUnit: "kg" },
        { itemName: "Kanji Ayakan", quantity: 2, quantityUnit: "bal" },
      ],
    });
    expect(valid).not.toBeNull();
    expect(valid?.materials).toHaveLength(4);
    expect(valid?.notes).toBe("Kardus kering");

    const duplicate = parseWasteMaterialSubmission({
      reportDate: "2026-11-29",
      submittedBy: "EMP-001",
      department: "Operasional",
      status: "draft",
      materials: [
        { itemName: "Kardus bekas", quantity: 5, quantityUnit: "kg" },
        { itemName: "Kardus bekas", quantity: 2, quantityUnit: "kg" },
      ],
    });
    expect(duplicate).toBeNull();

    const tooManyDecimals = parseWasteMaterialSubmission({
      reportDate: "2026-11-29",
      submittedBy: "EMP-001",
      department: "Operasional",
      status: "draft",
      materials: [
        { itemName: "Kardus bekas", quantity: 5.123, quantityUnit: "kg" },
      ],
    });
    expect(tooManyDecimals).toBeNull();
  });

  it("validates production material usage matrix, allows manual remaining stock & productVariant, and rejects invalid values", () => {
    const valid = makeMaterialUsagePayload();
    expect(parseProductionMaterialUsage(valid)).not.toBeNull();

    const withVariant = makeMaterialUsagePayload();
    (withVariant.materials[0].machines[0] as { productVariant?: string }).productVariant =
      "MRK 200 gr";
    const parsedWithVariant = parseProductionMaterialUsage(withVariant);
    expect(parsedWithVariant).not.toBeNull();
    expect(parsedWithVariant?.materials[0].machines[0].productVariant).toBe(
      "MRK 200 gr",
    );

    const invalidVariant = makeMaterialUsagePayload();
    (invalidVariant.materials[0].machines[0] as { productVariant?: string }).productVariant =
      "Varian Tidak Valid";
    expect(parseProductionMaterialUsage(invalidVariant)).toBeNull();

    const manualRemaining = makeMaterialUsagePayload();
    manualRemaining.materials[0].machines[0].remaining = 999;
    expect(parseProductionMaterialUsage(manualRemaining)).not.toBeNull();

    const withVariantEntries = {
      ...makeMaterialUsagePayload(),
      variantEntries: [
        { variant: "1 kg", materials: makeMaterialUsagePayload().materials },
        { variant: "MRK 1 kg", materials: makeMaterialUsagePayload().materials },
      ],
    };
    const parsedEntries = parseProductionMaterialUsage(withVariantEntries);
    expect(parsedEntries).not.toBeNull();
    expect(parsedEntries?.variantEntries).toHaveLength(2);
    expect(parsedEntries?.variantEntries?.[1].variant).toBe("MRK 1 kg");

    const negativeRemaining = makeMaterialUsagePayload();
    negativeRemaining.materials[0].machines[0].remaining = -1;
    expect(parseProductionMaterialUsage(negativeRemaining)).toBeNull();
  });

  it("validates production weighing and rejects duplicate pallet labels case-insensitively", () => {
    expect(parseProductionWeighing(makeWeighingPayload(true))).not.toBeNull();

    const duplicateLabel = makeWeighingPayload(false);
    duplicateLabel.products[0].palletRecords = [
      { palletLabel: "Palet A", quantityZak: 10 },
      { palletLabel: "palet a", quantityZak: 20 },
    ];
    expect(parseProductionWeighing(duplicateLabel)).toBeNull();
  });

  it("enforces submission rules in parseReportSubmission", () => {
    const emptyWeighingDraft = parseReportSubmission({
      reportName: "Timbangan Hasil Produksi",
      department: "Produksi",
      divisionId: "production",
      reportTypeSlug: "timbangan-hasil-produksi",
      reportDate: "2026-11-29",
      submittedBy: "Siti Rahmawati",
      status: "draft",
      productionWeighing: makeWeighingPayload(false),
    });
    expect(emptyWeighingDraft).not.toBeNull();

    const emptyWeighingSubmitted = parseReportSubmission({
      reportName: "Timbangan Hasil Produksi",
      department: "Produksi",
      divisionId: "production",
      reportTypeSlug: "timbangan-hasil-produksi",
      reportDate: "2026-11-29",
      submittedBy: "Siti Rahmawati",
      status: "submitted",
      productionWeighing: makeWeighingPayload(false),
    });
    expect(emptyWeighingSubmitted).toBeNull();

    const validThreadUsage = parseReportSubmission({
      reportName: "Pemakaian Benang",
      department: "Gudang",
      divisionId: "warehouse",
      reportTypeSlug: "pemakaian-benang",
      reportDate: "2026-11-29",
      submittedBy: "Rina Marlina",
      status: "submitted",
      machineUsage: Array.from({ length: 11 }, (_, index) => ({
        machine: index + 1,
        color: "Putih",
        openingStock: 10,
        added: 2,
        used: 3,
        remaining: 9,
      })),
    });
    expect(validThreadUsage).not.toBeNull();
  });

  it("normalizes legacy production handover label and validates kanji rework confirmation", () => {
    const handover = parseProductionHandover({
      giver: "Budi",
      receiver: "Rina",
      quantityColumnCount: 1,
      items: handoverProductTypes.map((productType, index) => ({
        productType:
          productType === "Jelek / Tertolak" ? "Barang hasil jelek" : productType,
        quantities: [index === 0 ? 50 : null],
        notes: "",
      })),
    });
    expect(handover).not.toBeNull();
    expect(
      handover?.items.some((item) => item.productType === "Jelek / Tertolak"),
    ).toBe(true);

    const kanji = parseKanjiReworkHandover({
      giver: "Budi",
      receiver: "Rina",
      receiverConfirmed: false,
      items: [{ itemName: "Kanji 1 kg", quantity: 10, quantityUnit: "karung", notes: "" }],
      notes: "",
    });
    expect(kanji).not.toBeNull();

    const unconfirmedSubmission = parseReportSubmission({
      reportName: "Serah Terima Kanji Perbaikan ke Gudang Barang Jadi",
      department: "Gudang",
      divisionId: "warehouse",
      reportTypeSlug: "perbaikan-kanji",
      reportDate: "2026-11-29",
      submittedBy: "Budi",
      status: "submitted",
      kanjiReworkHandover: kanji,
    });
    expect(unconfirmedSubmission).toBeNull();
  });

  it("keeps legacy Sagu and weighing payloads compatible when Sagu Merpati 88 is renamed to Sagu Merpati 88 500 gr", () => {
    const legacySagu = parseSaguProduction({
      operatorNames: ["Budi"],
      technicianNames: ["Andi"],
      machineCounters: [{ machineNumber: 1, counter: 120 }],
      productionStaffNames: ["Siti"],
      rollCounts: [4],
      responsibleName: "Supervisor",
      products: [
        { productType: "Sagu Merpati 88", dus: 15 },
        { productType: "Sagu Merpati 200 gr", dus: 10 },
        { productType: "Sagu Merpati 500 gr", dus: 20 },
        { productType: "Sagu Merpati 1 kg", dus: null },
      ],
      rawMaterials: [{ materialType: "Tepung Sagu", kilograms: 250, sacks: 10 }],
    });
    expect(legacySagu).not.toBeNull();
    expect(legacySagu?.products).toEqual([
      { productType: "Sagu Merpati 88 500 gr", dus: 15 },
      { productType: "Sagu Merpati 200 gr", dus: 10 },
      { productType: "Sagu Merpati 500 gr", dus: 20 },
      { productType: "Sagu Merpati 1 kg", dus: null },
    ]);

    const legacyWeighing = parseProductionWeighing({
      products: productionWeighingProductTypes.map((productType) => ({
        productType:
          productType === "Sagu Merpati 88 500 gr"
            ? "Sagu Merpati 88"
            : productType,
        palletRecords:
          productType === "Sagu Merpati 88 500 gr"
            ? [{ palletLabel: "Palet 1", quantityZak: 25 }]
            : [],
      })),
    });
    expect(legacyWeighing).not.toBeNull();
    expect(legacyWeighing?.products.length).toBe(
      productionWeighingProductTypes.length,
    );
    expect(
      legacyWeighing?.products.find(
        (item) => item.productType === "Sagu Merpati 88 500 gr",
      ),
    ).toEqual({
      productType: "Sagu Merpati 88 500 gr",
      palletRecords: [{ palletLabel: "Palet 1", quantityZak: 25 }],
    });
  });

  it("normalizes legacy subsets for Maizena and Material Usage while rejecting unknown types", () => {
    const legacyMaterialUsage = makeMaterialUsagePayload();
    legacyMaterialUsage.materials = legacyMaterialUsage.materials.slice(0, 3);
    const parsedMaterials = parseProductionMaterialUsage(legacyMaterialUsage);
    expect(parsedMaterials).not.toBeNull();
    expect(parsedMaterials?.materials.length).toBe(
      productionMaterialTypes.length,
    );
    // Legacy 12-machine payload is safely normalized/padded to 13 machines (M1–M13)
    expect(parsedMaterials?.materials[0].machines.length).toBe(13);
    expect(parsedMaterials?.materials[4].machines.length).toBe(13);

    const legacyMaizena = parseMaizenaProduction({
      operatorName: "Budi",
      technicianName: "Andi",
      machineCounters: [{ machineNumber: 1, counter: 50 }],
      productionStaffNames: ["Siti"],
      maizenaRoll: 3,
      products: [
        { productType: "Maizena Rumah Kelinci 1 kg", kilograms: 100, dus: 10 },
        { productType: "Maizena Rumah Kelinci 500 gr", kilograms: 0, dus: 0 },
      ],
      rawMaterials: [{ materialType: "Mekar Mas", kilograms: 120, sacks: 5 }],
    });
    expect(legacyMaizena).not.toBeNull();
    expect(legacyMaizena?.products.map((p) => p.productType)).toEqual([
      "Maizena Rumah Kelinci 1 kg",
      "Maizena Rumah Kelinci 200 gr",
    ]);
    expect(
      legacyMaizena?.products.find(
        (p) => p.productType === "Maizena Rumah Kelinci 1 kg",
      ),
    ).toEqual({
      productType: "Maizena Rumah Kelinci 1 kg",
      kilograms: 100,
      dus: 10,
    });
    expect(legacyMaizena?.rawMaterials).toEqual([
      { materialType: "Mekar Mas", kilograms: 120, sacks: 5 },
      { materialType: "Tereos", kilograms: null, sacks: null },
    ]);

    const unknownProductMaizena = parseMaizenaProduction({
      operatorName: "Budi",
      technicianName: "Andi",
      machineCounters: [{ machineNumber: 1, counter: 50 }],
      productionStaffNames: ["Siti"],
      maizenaRoll: 3,
      products: [{ productType: "Produk Tidak Dikenal", kilograms: 10, dus: 1 }],
      rawMaterials: [{ materialType: "Mekar Mas", kilograms: 120, sacks: 5 }],
    });
    expect(unknownProductMaizena).toBeNull();
  });

  it("validates sifting report (laporan-ayakan) payloads and rejects invalid entries", () => {
    const validSifting = parseSiftingReport({
      staffNames: ["Andi", "Budi", "andi"],
      items: [
        {
          brand: "SPM",
          kanjiSacks: 25,
          outputBrand: "Kanji 1 kg",
          siftedOutput: 24.5,
          outputUnit: "zak",
          notes: "Halus",
        },
        {
          brand: "Mekar Mas",
          kanjiSacks: 10,
          outputBrand: "Maizena RK",
          siftedOutput: 8,
          outputUnit: "dus",
          notes: "",
        },
      ],
      notes: "Selesai sesuai target",
    });
    expect(validSifting).not.toBeNull();
    expect(validSifting?.staffNames).toEqual(["Andi", "Budi"]);
    expect(validSifting?.items[1].outputBrand).toBe("Maizena RK");
    expect(validSifting?.items[1].outputUnit).toBe("dus");

    const submittedReport = parseReportSubmission({
      reportName: "Laporan Ayakan",
      department: "Produksi",
      divisionId: "production",
      reportTypeSlug: "laporan-ayakan",
      reportDate: "2026-12-12",
      submittedBy: "SPV Produksi",
      status: "submitted",
      siftingReport: validSifting,
    });
    expect(submittedReport).not.toBeNull();
    expect(submittedReport?.siftingReport?.items[0].brand).toBe("SPM");
    expect(submittedReport?.siftingReport?.items[0].outputBrand).toBe(
      "Kanji 1 kg",
    );

    // Empty staff list, missing outputBrand, or non-positive kanjiSacks must fail
    expect(
      parseSiftingReport({
        staffNames: [],
        items: [
          {
            brand: "SPM",
            kanjiSacks: 10,
            outputBrand: "Kanji 200 gr",
            siftedOutput: 9,
            outputUnit: "zak",
            notes: "",
          },
        ],
        notes: "",
      }),
    ).toBeNull();
    expect(
      parseSiftingReport({
        staffNames: ["Andi"],
        items: [
          {
            brand: "SPM",
            kanjiSacks: 10,
            outputBrand: "",
            siftedOutput: 9,
            outputUnit: "dus",
            notes: "",
          },
        ],
        notes: "",
      }),
    ).toBeNull();
    expect(
      parseSiftingReport({
        staffNames: ["Andi"],
        items: [
          {
            brand: "SPM",
            kanjiSacks: -1,
            outputBrand: "Food",
            siftedOutput: 9,
            outputUnit: "zak",
            notes: "",
          },
        ],
        notes: "",
      }),
    ).toBeNull();

    // New simplified format (Food / Non Food without brand or kanjiSacks)
    const simplifiedSifting = parseSiftingReport({
      staffNames: ["Andi"],
      items: [
        {
          brand: "",
          kanjiSacks: 0,
          outputBrand: "Food",
          siftedOutput: 12,
          outputUnit: "zak",
          notes: "Bagus",
        },
        {
          outputBrand: "Non Food",
          siftedOutput: 3.5,
          outputUnit: "dus",
          notes: "",
        },
      ],
      notes: "",
    });
    expect(simplifiedSifting).not.toBeNull();
    expect(simplifiedSifting?.items).toEqual([
      {
        brand: "",
        kanjiSacks: 0,
        outputBrand: "Food",
        siftedOutput: 12,
        outputUnit: "zak",
        notes: "Bagus",
      },
      {
        brand: "",
        kanjiSacks: 0,
        outputBrand: "Non Food",
        siftedOutput: 3.5,
        outputUnit: "dus",
        notes: "",
      },
    ]);
  });

  it("validates Kayu Manis production report payload (2 dus products, 4 kg raw materials, roll qty & weight)", () => {
    const validCinnamon = parseCinnamonProduction({
      operatorNames: ["Andi"],
      technicianNames: [],
      machineCounters: [{ machineNumber: 1, counter: 850 }],
      productionStaffNames: ["Budi", "Candra"],
      rollCounts: [2, 1],
      rollWeightsKg: [12.5, 6.25],
      responsibleName: "",
      products: [
        { productType: "Kayu Manis Jangkar", dus: 12 },
        { productType: "Bumbu Spekuk Cap Jangkar", dus: 8 },
      ],
      rawMaterials: [
        { materialType: "Kayu Manis", kilograms: 30.5 },
        { materialType: "Cengkeh", kilograms: 8.25 },
        { materialType: "Pala", kilograms: 6 },
        { materialType: "Kapulaga", kilograms: 4.5 },
      ],
    });
    expect(validCinnamon).not.toBeNull();
    expect(validCinnamon?.products).toHaveLength(2);
    expect(validCinnamon?.rawMaterials).toHaveLength(4);
    expect(validCinnamon?.rollWeightsKg).toEqual([12.5, 6.25]);

    const submittedReport = parseReportSubmission({
      reportName: "Laporan Harian Kayu Manis",
      department: "Produksi",
      divisionId: "production",
      productionTypeId: "kayu-manis",
      reportTypeSlug: "kayu-manis",
      reportDate: "2026-12-26",
      submittedBy: "SPV Produksi",
      status: "submitted",
      cinnamonProduction: validCinnamon,
    });
    expect(submittedReport).not.toBeNull();
    expect(submittedReport?.cinnamonProduction?.products[0]).toEqual({
      productType: "Kayu Manis Jangkar",
      dus: 12,
    });

    // Reject unknown product type
    expect(
      parseCinnamonProduction({
        operatorNames: ["Andi"],
        technicianNames: [],
        machineCounters: [{ machineNumber: 1, counter: 10 }],
        productionStaffNames: [],
        rollCounts: [1],
        products: [{ productType: "Merk Lain", dus: 5 }],
        rawMaterials: [{ materialType: "Kayu Manis", kilograms: 10 }],
      }),
    ).toBeNull();
  });

  it("validates Tapioca rawMaterialsByVariant across multiple variants while keeping legacy payloads valid", () => {
    const parsedWithVariants = parseTapiocaProduction({
      selectedProductTypes: ["Tepung Tapioka 1 kg", "Tepung Tapioka 500 gr"],
      operatorNames: ["Andi"],
      technicianNames: ["Budi"],
      machineCounters: [
        { productType: "Tepung Tapioka 1 kg", machineNumber: 13, counter: 500 },
      ],
      staffAssignments: [
        {
          name: "Siti",
          task: "packing",
          machineNumber: null,
          sewingMachineNumber: 13,
          color: "hijau",
        },
      ],
      conveyorCounter: null,
      counterDifference: null,
      plasticRollCount: 4,
      plasticRollKilograms: 32.5,
      plasticRollEntries: [
        { rollType: "Single", variant: "2 kg", rollCount: 2, kilograms: 18 },
        { rollType: "Multi", variant: "500 gr", rollCount: 2, kilograms: 14.5 },
      ],
      wasteTotals: {
        rejectSheets: 0,
        wastePeKg: 0,
        wasteCoverRollKg: 0,
        wasteCardboardRollKg: 0,
      },
      wasteRecords: [{ machineNumber: 13, usedLeavesKg: 1.5, peSheets: 2 }],
      products: [
        { productType: "Tepung Tapioka 1 kg", sacks: 100 },
        { productType: "Tepung Tapioka 500 gr", sacks: 60 },
      ],
      rawMaterials: [
        { materialType: "Tapioka", kilograms: 350, sacks: 14 },
      ],
      rawMaterialsByVariant: [
        {
          productType: "Tepung Tapioka 1 kg",
          materials: [{ materialType: "Tapioka", kilograms: 200, sacks: 8 }],
        },
        {
          productType: "Tepung Tapioka 500 gr",
          materials: [{ materialType: "Tapioka", kilograms: 150, sacks: 6 }],
        },
      ],
    });
    expect(parsedWithVariants).not.toBeNull();
    expect(parsedWithVariants?.conveyorCounter).toBeNull();
    expect(parsedWithVariants?.plasticRollEntries).toEqual([
      { rollType: "Single", variant: "2 kg", rollCount: 2, kilograms: 18 },
      { rollType: "Multi", variant: "500 gr", rollCount: 2, kilograms: 14.5 },
    ]);
    expect(parsedWithVariants?.rawMaterials).toEqual([
      { materialType: "Tapioka", kilograms: 350, sacks: 14 },
    ]);
    expect(parsedWithVariants?.rawMaterialsByVariant).toHaveLength(2);
    expect(parsedWithVariants?.rawMaterialsByVariant?.[0].productType).toBe(
      "Tepung Tapioka 1 kg",
    );
    expect(parsedWithVariants?.rawMaterialsByVariant?.[1].materials[0].sacks).toBe(
      6,
    );

    // Legacy 2-item ["Tapioka", "Tereos"] payload remains backward-compatible
    const parsedLegacy = parseTapiocaProduction({
      selectedProductTypes: ["Tepung Tapioka 1 kg"],
      operatorNames: ["Andi"],
      technicianNames: [],
      machineCounters: [
        { productType: "Tepung Tapioka 1 kg", machineNumber: 1, counter: 100 },
      ],
      staffAssignments: [
        {
          name: "Siti",
          task: "packing",
          machineNumber: null,
          sewingMachineNumber: 1,
          color: "hijau",
        },
      ],
      conveyorCounter: 100,
      counterDifference: null,
      plasticRollKilograms: 10,
      wasteTotals: {
        rejectSheets: 0,
        wastePeKg: 0,
        wasteCoverRollKg: 0,
        wasteCardboardRollKg: 0,
      },
      wasteRecords: [],
      products: [{ productType: "Tepung Tapioka 1 kg", sacks: 50 }],
      rawMaterials: [
        { materialType: "Tapioka", kilograms: 200, sacks: 8 },
        { materialType: "Tereos", kilograms: 0, sacks: 0 },
      ],
    });
    expect(parsedLegacy).not.toBeNull();
    expect(parsedLegacy?.rawMaterials).toEqual([
      { materialType: "Tapioka", kilograms: 200, sacks: 8 },
    ]);

    // Supports up to 35 plastic roll entries per variant (and more across variants)
    const entries35 = Array.from({ length: 35 }, (_, idx) => ({
      rollType: "Single" as const,
      variant: "2 kg" as const,
      rollCount: null,
      kilograms: idx + 1,
    }));
    const parsed35 = parseTapiocaProduction({
      selectedProductTypes: ["Tepung Tapioka 2 kg"],
      operatorNames: ["Andi"],
      technicianNames: [],
      machineCounters: [
        { productType: "Tepung Tapioka 2 kg", machineNumber: 1, counter: 100 },
      ],
      staffAssignments: [
        {
          name: "Siti",
          task: "packing",
          machineNumber: null,
          sewingMachineNumber: 1,
          color: "hijau",
        },
      ],
      conveyorCounter: null,
      counterDifference: null,
      plasticRollKilograms: 630,
      plasticRollEntries: entries35,
      wasteTotals: {
        rejectSheets: 0,
        wastePeKg: 0,
        wasteCoverRollKg: 0,
        wasteCardboardRollKg: 0,
      },
      wasteRecords: [],
      products: [{ productType: "Tepung Tapioka 2 kg", sacks: 50 }],
      rawMaterials: [{ materialType: "Tapioka", kilograms: 400, sacks: 8 }],
    });
    expect(parsed35).not.toBeNull();
    expect(parsed35?.plasticRollEntries).toHaveLength(35);
  });

  it("supports Terong, Mayora, and BMN raw materials and grouped benang/karung machine slots (1kg M1-7, 500gr M3/8/11, 2kg M7)", () => {
    const makeEmptyMachines = () =>
      Array.from({ length: 13 }, (_, idx) => ({
        machineNumber: idx + 1,
        openingStock: 0,
        palletQuantities: Array.from({ length: 20 }, () => 0),
        used: 0,
        remaining: 0,
      }));

    const parsedMaterials = parseProductionMaterialUsage({
      materials: [
        { materialType: "Terong", machines: makeEmptyMachines() },
        { materialType: "Mayora", machines: makeEmptyMachines() },
        { materialType: "BMN", machines: makeEmptyMachines() },
      ],
    });
    expect(parsedMaterials).not.toBeNull();
    expect(parsedMaterials?.materials.map((m) => m.materialType)).toEqual([
      "SPM",
      "CAM",
      "Mekar Mas",
      "Sagu",
      "Tereos",
      "Terong",
      "Mayora",
      "BMN",
    ]);

    const groupedThreadRows = machineUsageSlots.map((slot, idx) => ({
      machine: slot.machine,
      variant: slot.variant,
      ...(idx === 0 || idx === 7 || idx === 10 ? { color: "Hijau" as const } : {}),
      openingStock: idx === 0 || idx === 7 || idx === 10 ? 5 : 0,
      added: 0,
      used: idx === 0 || idx === 7 || idx === 10 ? 2 : 0,
      remaining: idx === 0 || idx === 7 || idx === 10 ? 3 : 0,
    }));

    const threadReport = parseReportSubmission({
      reportName: "Pemakaian Benang",
      department: "Produksi",
      divisionId: "production",
      reportTypeSlug: "pemakaian-benang",
      reportDate: "2026-12-28",
      submittedBy: "SPV Produksi",
      status: "submitted",
      machineUsage: groupedThreadRows,
    });
    expect(threadReport).not.toBeNull();
    expect(threadReport?.machineUsage).toHaveLength(11);
    expect(threadReport?.machineUsage?.[7]).toMatchObject({
      machine: 3,
      variant: "500 gr",
    });
    expect(threadReport?.machineUsage?.[10]).toMatchObject({
      machine: 7,
      variant: "2 kg",
    });

    const groupedBagRows = machineUsageSlots.map((slot) => ({
      machine: slot.machine,
      variant: slot.variant,
      openingStock: 10,
      added: 5,
      used: 4,
      remaining: 11,
    }));
    const bagReport = parseReportSubmission({
      reportName: "Pemakaian Karung",
      department: "Produksi",
      divisionId: "production",
      reportTypeSlug: "pemakaian-karung",
      reportDate: "2026-12-28",
      submittedBy: "SPV Produksi",
      status: "submitted",
      bagUsage: groupedBagRows,
    });
    expect(bagReport).not.toBeNull();
    expect(bagReport?.bagUsage).toHaveLength(11);
  });

  it("validates Maizena selectedProductTypes (1 kg & 200 gr), Tapioka kanjiReworkProducts, and Benang/Karung shortage & surplus", () => {
    const parsedMaizena = parseMaizenaProduction({
      selectedProductTypes: ["Maizena Rumah Kelinci 1 kg"],
      operatorName: "Budi",
      technicianName: "",
      machineCounters: [{ machineNumber: 1, counter: 120 }],
      productionStaffNames: ["Andi"],
      maizenaRoll: 2,
      maizenaRollKilograms: 23.5,
      rollEntries: [
        { variant: "1 kg", rollCount: 1, kilograms: 12.0 },
        { variant: "200 gr", rollCount: 1, kilograms: 11.5 },
      ],
      products: [
        { productType: "Maizena Rumah Kelinci 1 kg", kilograms: null, dus: 45 },
        { productType: "Maizena Rumah Kelinci 200 gr", kilograms: null, dus: null },
      ],
      rawMaterials: [
        { materialType: "Mekar Mas", kilograms: 250, sacks: 10 },
        { materialType: "Tereos", kilograms: null, sacks: null },
      ],
    });
    expect(parsedMaizena).not.toBeNull();
    expect(parsedMaizena?.selectedProductTypes).toEqual([
      "Maizena Rumah Kelinci 1 kg",
    ]);
    expect(parsedMaizena?.rollEntries).toHaveLength(2);

    const parsedSaguWithRolls = parseSaguProduction({
      operatorNames: ["Budi"],
      technicianNames: [],
      machineCounters: [{ machineNumber: 2, counter: 80 }],
      productionStaffNames: ["Andi"],
      rollCounts: [2],
      rollWeightsKg: [21.25],
      rollEntries: [
        { variant: "Sagu Merpati 1 kg", rollCount: 1, kilograms: 11.0 },
        { variant: "Sagu Merpati 500 gr", rollCount: 1, kilograms: 10.25 },
      ],
      responsibleName: "SPV",
      products: [{ productType: "Sagu Merpati 1 kg", dus: 20 }],
      rawMaterials: [{ materialType: "Tepung Sagu", kilograms: 400, sacks: 10 }],
    });
    expect(parsedSaguWithRolls).not.toBeNull();
    expect(parsedSaguWithRolls?.rollEntries).toHaveLength(2);

    const invalidMaizenaVariant = parseMaizenaProduction({
      selectedProductTypes: ["Maizena Rumah Kelinci 500 gr"],
      operatorName: "Budi",
      technicianName: "",
      machineCounters: [],
      productionStaffNames: [],
      maizenaRoll: 1,
      products: [
        { productType: "Maizena Rumah Kelinci 1 kg", kilograms: null, dus: 10 },
      ],
      rawMaterials: [{ materialType: "Mekar Mas", kilograms: 25, sacks: 1 }],
    });
    expect(invalidMaizenaVariant).toBeNull();

    const parsedTapioca = parseTapiocaProduction({
      selectedProductTypes: ["Tepung Tapioka 1 kg", "Tepung Tapioka 500 gr"],
      operatorNames: ["Budi"],
      technicianNames: [],
      machineCounters: [
        { productType: "Tepung Tapioka 1 kg", machineNumber: 1, counter: 100 },
      ],
      staffAssignments: [],
      conveyorCounter: null,
      counterDifference: null,
      plasticRollKilograms: 10,
      wasteTotals: {
        rejectSheets: null,
        wastePeKg: null,
        wasteCoverRollKg: null,
        wasteCardboardRollKg: null,
      },
      wasteRecords: [],
      products: [
        { productType: "Tepung Tapioka 1 kg", sacks: 50 },
        { productType: "Tepung Tapioka 500 gr", sacks: 30 },
      ],
      kanjiReworkProducts: [
        { productType: "Tepung Tapioka 1 kg", totalResult: 4 },
        { productType: "Tepung Tapioka 500 gr", totalResult: 2.5 },
      ],
      rawMaterials: [{ materialType: "Tapioka", kilograms: 500, sacks: 10 }],
    });
    expect(parsedTapioca).not.toBeNull();
    expect(parsedTapioca?.kanjiReworkProducts).toEqual([
      { productType: "Tepung Tapioka 1 kg", totalResult: 4 },
      { productType: "Tepung Tapioka 500 gr", totalResult: 2.5 },
    ]);

    // Reject kanjiReworkProducts containing a variant not in selectedProductTypes
    const invalidTapiocaRework = parseTapiocaProduction({
      selectedProductTypes: ["Tepung Tapioka 1 kg"],
      operatorNames: ["Budi"],
      technicianNames: [],
      machineCounters: [],
      staffAssignments: [],
      conveyorCounter: null,
      counterDifference: null,
      plasticRollKilograms: 10,
      wasteTotals: {
        rejectSheets: null,
        wastePeKg: null,
        wasteCoverRollKg: null,
        wasteCardboardRollKg: null,
      },
      wasteRecords: [],
      products: [{ productType: "Tepung Tapioka 1 kg", sacks: 50 }],
      kanjiReworkProducts: [
        { productType: "Tepung Tapioka 2 kg", totalResult: 3 },
      ],
      rawMaterials: [{ materialType: "Tapioka", kilograms: 500, sacks: 10 }],
    });
    expect(invalidTapiocaRework).toBeNull();

    // Validate shortage (Kurang = added - shortage) & surplus (Lebih = added + surplus)
    // Formula: used = openingStock + added - shortage + surplus - remaining
    const bagWithDiff = machineUsageSlots.map((slot, idx) => {
      const shortage = idx === 0 ? 2 : 0;
      const surplus = idx === 1 ? 3 : 0;
      const openingStock = 10;
      const added = 5;
      const remaining = 9;
      return {
        machine: slot.machine,
        variant: slot.variant,
        openingStock,
        added,
        remaining,
        used: openingStock + added - shortage + surplus - remaining,
        shortage,
        surplus,
      };
    });
    const validBag = parseReportSubmission({
      reportName: "Pemakaian Karung",
      department: "Produksi",
      divisionId: "production",
      reportTypeSlug: "pemakaian-karung",
      reportDate: "2026-12-29",
      submittedBy: "SPV Produksi",
      status: "submitted",
      bagUsage: bagWithDiff,
    });
    expect(validBag).not.toBeNull();
    expect(validBag?.bagUsage?.[0]).toMatchObject({
      openingStock: 10,
      added: 5,
      remaining: 9,
      used: 4,
      shortage: 2,
      surplus: 0,
    });
    expect(validBag?.bagUsage?.[1]).toMatchObject({
      openingStock: 10,
      added: 5,
      remaining: 9,
      used: 9,
      shortage: 0,
      surplus: 3,
    });

    const invalidBagShortage = parseReportSubmission({
      reportName: "Pemakaian Karung",
      department: "Produksi",
      divisionId: "production",
      reportTypeSlug: "pemakaian-karung",
      reportDate: "2026-12-29",
      submittedBy: "SPV Produksi",
      status: "submitted",
      bagUsage: bagWithDiff.map((row, idx) =>
        idx === 0 ? { ...row, shortage: -1 } : row,
      ),
    });
    expect(invalidBagShortage).toBeNull();
  });

  it("allows counter machine isError flag (with optional null counter) on submitted production reports across all 4 lines", () => {
    const submittedMaizena = parseReportSubmission({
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
        operatorName: "Budi",
        technicianName: "",
        machineCounters: [{ machineNumber: 3, counter: null, isError: true }],
        productionStaffNames: ["Andi"],
        maizenaRoll: 1,
        maizenaRollKilograms: 10,
        products: [
          { productType: "Maizena Rumah Kelinci 1 kg", kilograms: null, dus: 20 },
        ],
        rawMaterials: [{ materialType: "Mekar Mas", kilograms: 50, sacks: 2 }],
      },
    });
    expect(submittedMaizena).not.toBeNull();
    expect(submittedMaizena?.maizenaProduction?.machineCounters[0]).toEqual({
      machineNumber: 3,
      counter: null,
      isError: true,
    });

    const submittedTapioca = parseReportSubmission({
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
          {
            productType: "Tepung Tapioka 1 kg",
            machineNumber: 4,
            counter: null,
            isError: true,
          },
        ],
        staffAssignments: [
          {
            name: "Sari",
            task: "packing",
            machineNumber: null,
            sewingMachineNumber: 2,
            color: "Hijau",
          },
        ],
        conveyorCounter: null,
        counterDifference: null,
        plasticRollCount: 1,
        plasticRollKilograms: 12,
        wasteTotals: {
          rejectSheets: null,
          wastePeKg: null,
          wasteCoverRollKg: null,
          wasteCardboardRollKg: null,
        },
        wasteRecords: [],
        products: [{ productType: "Tepung Tapioka 1 kg", sacks: 40 }],
        rawMaterials: [{ materialType: "Tapioka", kilograms: 500, sacks: 10 }],
      },
    });
    expect(submittedTapioca).not.toBeNull();
    expect(submittedTapioca?.tapiocaProduction?.machineCounters[0]).toEqual({
      productType: "Tepung Tapioka 1 kg",
      machineNumber: 4,
      counter: null,
      isError: true,
    });
  });

  it("supports Total Kanji Perbaikan in ProductionHandover and preserves backward compatibility with legacy 7-item reports", () => {
    const legacySevenItems = handoverProductTypes
      .filter((t) => t !== "Total Kanji Perbaikan")
      .map((productType, idx) => ({
        productType,
        quantities: [idx === 0 ? 15 : null],
        notes: "",
      }));

    const parsedLegacy = parseProductionHandover({
      giver: "SPV",
      receiver: "Admin Gudang",
      quantityColumnCount: 1,
      items: legacySevenItems,
    });
    expect(parsedLegacy).not.toBeNull();
    expect(parsedLegacy?.items).toHaveLength(handoverProductTypes.length);
    expect(
      parsedLegacy?.items.find((i) => i.productType === "Total Kanji Perbaikan"),
    ).toEqual({
      productType: "Total Kanji Perbaikan",
      quantities: [null],
      notes: "",
    });

    const parsedWithRework = parseProductionHandover({
      giver: "SPV",
      receiver: "Admin Gudang",
      quantityColumnCount: 1,
      items: handoverProductTypes.map((productType) => ({
        productType,
        quantities: [productType === "Total Kanji Perbaikan" ? 8 : null],
        notes: productType === "Total Kanji Perbaikan" ? "Hasil repack" : "",
      })),
    });
    expect(parsedWithRework).not.toBeNull();
    expect(
      parsedWithRework?.items.find(
        (i) => i.productType === "Total Kanji Perbaikan",
      ),
    ).toEqual({
      productType: "Total Kanji Perbaikan",
      quantities: [8],
      notes: "Hasil repack",
    });
  });

  it("returns itemized Indonesian issues from validateReportSubmission and validateWasteMaterialSubmission", () => {
    const tapiocaFail = validateReportSubmission({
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
        operatorNames: [],
        technicianNames: [],
        machineCounters: [
          {
            productType: "Tepung Tapioka 1 kg",
            machineNumber: 2,
            counter: null,
          },
        ],
        staffAssignments: [
          {
            name: "Budi",
            task: "packing",
            machineNumber: null,
            sewingMachineNumber: null,
            color: null,
          },
        ],
        conveyorCounter: null,
        counterDifference: null,
        plasticRollKilograms: null,
        wasteRecords: [],
        products: [{ productType: "Tepung Tapioka 1 kg", sacks: null }],
        rawMaterials: [{ materialType: "Tapioka", kilograms: null, sacks: null }],
      },
    });
    expect(tapiocaFail.ok).toBe(false);
    if (!tapiocaFail.ok) {
      expect(tapiocaFail.issues.some((i) => i.includes("Operator mesin"))).toBe(true);
      expect(tapiocaFail.issues.some((i) => i.includes("M2"))).toBe(true);
      expect(tapiocaFail.issues.some((i) => i.includes("Tugas Packing (Budi)"))).toBe(true);
      expect(tapiocaFail.issues.some((i) => i.includes("Plastik roll"))).toBe(true);
      expect(tapiocaFail.issues.some((i) => i.includes("Hasil produksi"))).toBe(true);
      expect(tapiocaFail.issues.some((i) => i.includes("Bahan baku terpakai"))).toBe(true);
    }

    const handoverFail = validateReportSubmission({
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
        recordings: [{ time: "", giver: "SPV", receiver: "" }],
        items: handoverProductTypes.map((productType, idx) => ({
          productType,
          quantities: [idx === 0 ? 10 : null],
          notes: "",
        })),
      },
    });
    expect(handoverFail.ok).toBe(false);
    if (!handoverFail.ok) {
      expect(
        handoverFail.issues.some(
          (i) => i.includes("Pencatatan 1") && i.includes("jam pencatatan") && i.includes("penerima"),
        ),
      ).toBe(true);
    }

    const wasteFail = validateWasteMaterialSubmission({
      reportDate: "invalid",
      department: "Produksi",
      status: "submitted",
      materials: [],
    });
    expect(wasteFail.ok).toBe(false);
    if (!wasteFail.ok) {
      expect(wasteFail.issues.some((i) => i.includes("Tanggal laporan"))).toBe(true);
      expect(wasteFail.issues.some((i) => i.includes("Daftar barang bekas"))).toBe(true);
    }
  });
});
