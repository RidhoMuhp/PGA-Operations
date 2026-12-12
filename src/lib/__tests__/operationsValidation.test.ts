import { describe, expect, it } from "vitest";
import {
  isValidDate,
  parseKanjiReworkHandover,
  parseMaizenaProduction,
  parseProductionHandover,
  parseProductionMaterialUsage,
  parseProductionWeighing,
  parseReportSubmission,
  parseSaguProduction,
  parseSiftingReport,
  parseWasteMaterialSubmission,
} from "@/lib/operationsValidation";
import { handoverProductTypes } from "@/types/productionHandover";
import { productionMaterialTypes } from "@/types/productionMaterialUsage";
import { productionWeighingProductTypes } from "@/types/productionWeighing";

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
      ],
    });
    expect(valid).not.toBeNull();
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

  it("validates production material usage matrix and rejects imbalanced remaining stock", () => {
    const valid = makeMaterialUsagePayload();
    expect(parseProductionMaterialUsage(valid)).not.toBeNull();

    const imbalanced = makeMaterialUsagePayload();
    imbalanced.materials[0].machines[0].remaining = 999;
    expect(parseProductionMaterialUsage(imbalanced)).toBeNull();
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
    expect(parsedMaterials?.materials[4].machines.length).toBe(12);

    const legacyMaizena = parseMaizenaProduction({
      operatorName: "Budi",
      technicianName: "Andi",
      machineCounters: [{ machineNumber: 1, counter: 50 }],
      productionStaffNames: ["Siti"],
      maizenaRoll: 3,
      products: [
        { productType: "Maizena Rumah Kelinci 1 kg", kilograms: 100, dus: 10 },
      ],
      rawMaterials: [{ materialType: "Mekar Mas", kilograms: 120, sacks: 5 }],
    });
    expect(legacyMaizena).not.toBeNull();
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
            kanjiSacks: 0,
            outputBrand: "Sagu Merpati",
            siftedOutput: 9,
            outputUnit: "zak",
            notes: "",
          },
        ],
        notes: "",
      }),
    ).toBeNull();
  });
});
