import { describe, expect, it } from "vitest";
import {
  isValidDate,
  parseKanjiReworkHandover,
  parseProductionHandover,
  parseProductionMaterialUsage,
  parseProductionWeighing,
  parseReportSubmission,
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
});
