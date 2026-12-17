import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  canRoleAccessPath,
  NFC_STUDIO_ACCESS_ROLES,
} from "@/lib/authRoles";
import {
  createOperationsSessionToken,
  operationsSessionCookie,
} from "@/lib/operationsAuth";
import {
  createNfcAdapter,
  formatCardUidColon,
  normalizeCardUid,
} from "@/lib/nfc/adapter";
import { guardNfcApiRequest } from "@/lib/nfc/apiAccess";
import {
  describeUsbInterfaceClass,
  formatUsbHexId,
} from "@/lib/nfc/capabilities";
import {
  SIMULATED_CARD_PRESETS,
  SimulatorNfcAdapter,
} from "@/lib/nfc/simulator-adapter";
import {
  validateRecordNfcEventPayload,
  validateRegisterNfcCardPayload,
  validateUpdateNfcCardPayload,
  validateUpsertNfcReaderPayload,
} from "@/lib/nfc/validation";
import { WebUsbNfcAdapter } from "@/lib/nfc/webusb-adapter";

describe("NFC UID formatting, capability helpers & Simulator Adapter", () => {
  it("normalizes and formats valid ISO 14443A UIDs and rejects invalid formats", () => {
    expect(normalizeCardUid("04:a1:b2:c3")).toBe("04A1B2C3");
    expect(normalizeCardUid("04-e8-91-7a-2b-4c-80")).toBe("04E8917A2B4C80");
    expect(formatCardUidColon("04A1B2C3")).toBe("04:A1:B2:C3");

    // Odd length, too short, or non-hex must return null
    expect(normalizeCardUid("1234")).toBeNull();
    expect(normalizeCardUid("04A1B2C")).toBeNull();
    expect(normalizeCardUid("ZZZZZZZZ")).toBeNull();

    expect(formatUsbHexId(0x072f)).toBe("0x072F");
    expect(describeUsbInterfaceClass(0x03)).toContain("HID");
    expect(describeUsbInterfaceClass(0x0b)).toContain("CCID");
    expect(describeUsbInterfaceClass(0xff)).toContain("Vendor-Specific");
  });

  it("connects, scans preset/custom/unsupported cards, and clearly labels Simulator Adapter", async () => {
    const adapter = new SimulatorNfcAdapter();
    expect(adapter.isSimulated).toBe(true);
    expect(adapter.getConnectionState()).toBe("disconnected");

    // Scanning while disconnected returns error gracefully
    const beforeConnect = await adapter.scanCard();
    expect(beforeConnect.supported).toBe(false);

    const info = await adapter.connect();
    expect(info.isSimulated).toBe(true);
    expect(info.protocol).toBe("simulator");
    expect(info.supportsPhysicalMemoryReadWrite).toBe(false);
    expect(adapter.getConnectionState()).toBe("connected");

    // Preset ISO 14443A card
    const scan1 = await adapter.scanCard({ presetId: SIMULATED_CARD_PRESETS[0].id });
    expect(scan1.supported).toBe(true);
    expect(scan1.isSimulated).toBe(true);
    expect(scan1.cardUid).toBe("04A1B2C3");
    expect(scan1.memoryVerified).toBe(false);

    // Unsupported card preset handled gracefully
    const unsupported = await adapter.scanCard({ presetId: "sim-unsupported" });
    expect(unsupported.supported).toBe(false);
    expect(unsupported.cardUid).toBeNull();
    expect(unsupported.errorMessage).toBeTruthy();

    // Custom UID scan
    const custom = await adapter.scanCard({ customUid: "04:de:ad:be" });
    expect(custom.supported).toBe(true);
    expect(custom.cardUid).toBe("04DEADBE");

    let disconnectNotified = false;
    adapter.onDisconnect(() => {
      disconnectNotified = true;
    });
    await adapter.disconnect();
    expect(disconnectNotified).toBe(true);
    expect(adapter.getConnectionState()).toBe("disconnected");
  });

  it("protects Manufacturer Block (S0 B0) and Sector Trailer (B3) in simulated Memory Inspector", async () => {
    const adapter = createNfcAdapter("simulator");
    await adapter.connect();

    const readRes = await adapter.readSector(1);
    expect(readRes.ok).toBe(true);
    expect(readRes.isSimulated).toBe(true);
    expect(readRes.blocks).toHaveLength(4);

    // Block 0 of Sector 0 (manufacturer block) must be refused
    const mfgWrite = await adapter.writeBlock(
      0,
      0,
      "00112233445566778899AABBCCDDEEFF",
    );
    expect(mfgWrite.ok).toBe(false);

    // Block 3 (sector trailer) must be refused
    const trailerWrite = await adapter.writeBlock(
      1,
      3,
      "00112233445566778899AABBCCDDEEFF",
    );
    expect(trailerWrite.ok).toBe(false);

    // Valid data block write succeeds on virtual buffer only
    const validWrite = await adapter.writeBlock(
      1,
      1,
      "5047412D544553542D30303031202020",
    );
    expect(validWrite.ok).toBe(true);
    expect(validWrite.isSimulated).toBe(true);
    expect(validWrite.blocks?.[1].hexData).toBe(
      "5047412D544553542D30303031202020",
    );
  });

  it("refuses undocumented physical memory write commands on WebUSB adapter before Phase 5", async () => {
    const webusb = new WebUsbNfcAdapter();
    expect(webusb.isSimulated).toBe(false);
    const writeRes = await webusb.writeBlock(
      1,
      0,
      "00112233445566778899AABBCCDDEEFF",
    );
    expect(writeRes.ok).toBe(false);
    expect(writeRes.message).toContain("DIBLOKIR");
  });
});

describe("NFC Studio RBAC & Server-Side Input Validation", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.OPERATIONS_AUTH_SECRET =
      "0123456789abcdef0123456789abcdef0123456789abcdef";
    process.env.OPERATIONS_PASSWORD_DEV = "dev-pass-2026";
    process.env.OPERATIONS_PASSWORD_MANAGER = "mgr-pass-2026";
    process.env.OPERATIONS_PASSWORD_HRD = "hrd-pass-2026";
    process.env.OPERATIONS_PASSWORD_IT = "it-pass-2026";
    process.env.OPERATIONS_PASSWORD_ADMIN = "adm-pass-2026";
    process.env.OPERATIONS_PASSWORD_SPV = "spv-pass-2026";
    process.env.OPERATIONS_API_ALLOW_PROTECTED_PRODUCTION = "true";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("restricts /nfc-studio and /api/nfc/** strictly to authorized administrators (dev, manager, hrd, it)", () => {
    expect(NFC_STUDIO_ACCESS_ROLES).toEqual(["developer", "manager", "hrd", "it"]);

    expect(canRoleAccessPath("developer", "/nfc-studio")).toBe(true);
    expect(canRoleAccessPath("manager", "/nfc-studio")).toBe(true);
    expect(canRoleAccessPath("hrd", "/nfc-studio")).toBe(true);
    expect(canRoleAccessPath("it", "/nfc-studio")).toBe(true);

    expect(canRoleAccessPath("admin_staff", "/nfc-studio")).toBe(false);
    expect(canRoleAccessPath("production_spv", "/nfc-studio")).toBe(false);
    expect(canRoleAccessPath(null, "/nfc-studio")).toBe(false);

    // Unauthenticated API -> 401
    const unauthReq = new Request("http://localhost:3001/api/nfc/cards", {
      method: "GET",
    });
    expect(guardNfcApiRequest(unauthReq).error?.status).toBe(401);

    // SPV -> 403
    const spvToken = createOperationsSessionToken("production_spv")!;
    const spvReq = new Request("http://localhost:3001/api/nfc/cards", {
      method: "GET",
      headers: { cookie: `${operationsSessionCookie}=${spvToken}` },
    });
    expect(guardNfcApiRequest(spvReq).error?.status).toBe(403);

    // HRD -> allowed
    const hrdToken = createOperationsSessionToken("hrd")!;
    const hrdReq = new Request("http://localhost:3001/api/nfc/cards", {
      method: "GET",
      headers: { cookie: `${operationsSessionCookie}=${hrdToken}` },
    });
    const guard = guardNfcApiRequest(hrdReq);
    expect(guard.error).toBeNull();
    expect(guard.actor?.role).toBe("hrd");
  });

  it("validates card registration, strips secret keys from event metadata, and never trusts simulated memoryVerified", () => {
    const validCard = validateRegisterNfcCardPayload({
      cardUid: "04:a1:b2:c3",
      displayName: "Kartu Budi",
      employeeId: "EMP-001",
      cardCategory: "employee_attendance",
      memoryBytes: 1024,
      memoryVerified: true,
      sourceMode: "simulation",
    });
    expect(validCard.cardUid).toBe("04A1B2C3");
    // Simulation mode must force memoryVerified = false and memoryBytes = null
    expect(validCard.memoryVerified).toBe(false);
    expect(validCard.memoryBytes).toBeNull();

    expect(() =>
      validateRegisterNfcCardPayload({
        cardUid: "BAD-UID",
        displayName: "Invalid",
        cardCategory: "employee_attendance",
      }),
    ).toThrow("Format UID kartu tidak valid");

    const updated = validateUpdateNfcCardPayload({
      status: "lost",
      reason: "Kartu hilang di area gudang",
    });
    expect(updated.status).toBe("lost");

    const sanitizedEvent = validateRecordNfcEventPayload({
      eventType: "scan",
      sourceMode: "simulation",
      summary: "Test scan",
      metadata: {
        technology: "ISO14443A",
        authKeyA: "FFFFFFFFFFFF", // must be stripped!
        secretToken: "nope", // must be stripped!
      },
    });
    expect(sanitizedEvent.metadata).toEqual({ technology: "ISO14443A" });

    const reader = validateUpsertNfcReaderPayload({
      deviceFingerprint: "webusb:0x072F:0x2200:BioFinger",
      deviceName: "BioFinger NFC",
      vendorId: "0x072F",
      productId: "0x2200",
      protocol: "webusb",
    });
    expect(reader.vendorId).toBe("0x072F");
  });
});
