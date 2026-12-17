import { normalizeCardUid } from "@/lib/nfc/adapter";
import { NfcDomainError } from "@/lib/nfc/apiAccess";
import type {
  NfcCardCategory,
  NfcCardEventType,
  NfcCardStatus,
  NfcReaderProtocol,
} from "@/lib/nfc/types";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_CATEGORIES: readonly NfcCardCategory[] = [
  "employee_attendance",
  "supervisor",
  "visitor",
  "maintenance",
  "test_card",
];

const ALLOWED_STATUSES: readonly NfcCardStatus[] = [
  "active",
  "inactive",
  "lost",
  "damaged",
  "revoked",
];

const ALLOWED_EVENT_TYPES: readonly NfcCardEventType[] = [
  "scan",
  "register",
  "associate_employee",
  "status_change",
  "design_update",
  "reader_connect",
  "reader_disconnect",
  "memory_read_sim",
  "memory_write_sim",
  "error",
];

const ALLOWED_PROTOCOLS: readonly NfcReaderProtocol[] = [
  "simulator",
  "webusb",
  "webhid",
  "keyboard_wedge",
  "unknown",
];

export function assertNfcUuid(value: unknown, label = "ID"): string {
  if (typeof value !== "string" || !UUID_RE.test(value.trim())) {
    throw new NfcDomainError(`${label} tidak valid.`, 400);
  }
  return value.trim();
}

function assertText(value: unknown, label: string, maxLen = 160): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new NfcDomainError(`${label} wajib diisi.`, 400);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLen) {
    throw new NfcDomainError(`${label} maksimal ${maxLen} karakter.`, 400);
  }
  return trimmed;
}

function parseOptionalText(value: unknown, maxLen = 500): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new NfcDomainError("Input teks tidak valid.", 400);
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLen) {
    throw new NfcDomainError(`Teks maksimal ${maxLen} karakter.`, 400);
  }
  return trimmed;
}

export interface RegisterNfcCardPayload {
  cardUid: string;
  employeeId: string | null;
  displayName: string;
  cardCategory: NfcCardCategory;
  cardType: string;
  memoryBytes: number | null;
  memoryVerified: boolean;
  status: NfcCardStatus;
  description: string | null;
  sourceMode: "simulation" | "hardware";
}

export function validateRegisterNfcCardPayload(
  body: unknown,
): RegisterNfcCardPayload {
  if (!body || typeof body !== "object") {
    throw new NfcDomainError("Body permintaan tidak valid.", 400);
  }
  const data = body as Record<string, unknown>;

  if (typeof data.cardUid !== "string") {
    throw new NfcDomainError("UID kartu NFC wajib diisi.", 400);
  }
  const cardUid = normalizeCardUid(data.cardUid);
  if (!cardUid) {
    throw new NfcDomainError(
      "Format UID kartu tidak valid. Gunakan 8–20 karakter heksadesimal genap (mis. 04A1B2C3).",
      400,
    );
  }

  const displayName = assertText(data.displayName, "Nama tampilan kartu", 120);
  const cardCategory = data.cardCategory as NfcCardCategory;
  if (!ALLOWED_CATEGORIES.includes(cardCategory)) {
    throw new NfcDomainError("Kategori kartu tidak valid.", 400);
  }

  const status = (data.status ?? "active") as NfcCardStatus;
  if (!ALLOWED_STATUSES.includes(status)) {
    throw new NfcDomainError("Status kartu tidak valid.", 400);
  }

  const employeeId = parseOptionalText(data.employeeId, 64);
  const cardType = parseOptionalText(data.cardType, 80) ?? "unverified";
  const description = parseOptionalText(data.description, 500);

  let memoryBytes: number | null = null;
  if (data.memoryBytes !== null && data.memoryBytes !== undefined && data.memoryBytes !== "") {
    const parsed = Number(data.memoryBytes);
    if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65536) {
      throw new NfcDomainError("Ukuran memori kartu tidak valid.", 400);
    }
    memoryBytes = parsed;
  }

  // Never trust unverified hardware memory claims during simulation
  const sourceMode = data.sourceMode === "hardware" ? "hardware" : "simulation";
  const memoryVerified =
    sourceMode === "hardware" && data.memoryVerified === true && memoryBytes !== null;

  return {
    cardUid,
    employeeId,
    displayName,
    cardCategory,
    cardType,
    memoryBytes: memoryVerified ? memoryBytes : null,
    memoryVerified,
    status,
    description,
    sourceMode,
  };
}

export interface UpdateNfcCardPayload {
  displayName?: string;
  employeeId?: string | null;
  cardCategory?: NfcCardCategory;
  status?: NfcCardStatus;
  description?: string | null;
  reason: string;
}

export function validateUpdateNfcCardPayload(
  body: unknown,
): UpdateNfcCardPayload {
  if (!body || typeof body !== "object") {
    throw new NfcDomainError("Body permintaan tidak valid.", 400);
  }
  const data = body as Record<string, unknown>;
  const reason = assertText(
    data.reason || "Pembaruan konfigurasi kartu",
    "Alasan perubahan",
    300,
  );

  const result: UpdateNfcCardPayload = { reason };

  if (data.displayName !== undefined) {
    result.displayName = assertText(data.displayName, "Nama tampilan kartu", 120);
  }
  if (data.employeeId !== undefined) {
    result.employeeId = parseOptionalText(data.employeeId, 64);
  }
  if (data.cardCategory !== undefined) {
    const cat = data.cardCategory as NfcCardCategory;
    if (!ALLOWED_CATEGORIES.includes(cat)) {
      throw new NfcDomainError("Kategori kartu tidak valid.", 400);
    }
    result.cardCategory = cat;
  }
  if (data.status !== undefined) {
    const st = data.status as NfcCardStatus;
    if (!ALLOWED_STATUSES.includes(st)) {
      throw new NfcDomainError("Status kartu tidak valid.", 400);
    }
    result.status = st;
  }
  if (data.description !== undefined) {
    result.description = parseOptionalText(data.description, 500);
  }

  return result;
}

export interface RecordNfcEventPayload {
  cardId: string | null;
  cardUid: string | null;
  employeeId: string | null;
  readerDeviceId: string | null;
  eventType: NfcCardEventType;
  sourceMode: "simulation" | "hardware";
  summary: string;
  metadata: Record<string, unknown>;
}

export function validateRecordNfcEventPayload(
  body: unknown,
): RecordNfcEventPayload {
  if (!body || typeof body !== "object") {
    throw new NfcDomainError("Body event tidak valid.", 400);
  }
  const data = body as Record<string, unknown>;
  const eventType = data.eventType as NfcCardEventType;
  if (!ALLOWED_EVENT_TYPES.includes(eventType)) {
    throw new NfcDomainError("Jenis event NFC tidak valid.", 400);
  }

  const summary = assertText(data.summary, "Ringkasan aktivitas", 300);
  const sourceMode = data.sourceMode === "hardware" ? "hardware" : "simulation";

  const cardId = data.cardId ? assertNfcUuid(data.cardId, "ID kartu") : null;
  const readerDeviceId = data.readerDeviceId
    ? assertNfcUuid(data.readerDeviceId, "ID perangkat reader")
    : null;
  const employeeId = parseOptionalText(data.employeeId, 64);

  let cardUid: string | null = null;
  if (typeof data.cardUid === "string" && data.cardUid.trim()) {
    cardUid = normalizeCardUid(data.cardUid) ?? data.cardUid.trim().slice(0, 40);
  }

  const metadata =
    data.metadata && typeof data.metadata === "object" && !Array.isArray(data.metadata)
      ? (data.metadata as Record<string, unknown>)
      : {};

  // Guard: never allow plaintext card auth keys in event metadata
  const sanitizedMetadata: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (/key|secret|password|token/i.test(key)) continue;
    sanitizedMetadata[key] = value;
  }

  return {
    cardId,
    cardUid,
    employeeId,
    readerDeviceId,
    eventType,
    sourceMode,
    summary,
    metadata: sanitizedMetadata,
  };
}

export interface UpsertNfcReaderPayload {
  deviceFingerprint: string;
  deviceName: string;
  vendorId: string | null;
  productId: string | null;
  protocol: NfcReaderProtocol;
  notes: string | null;
}

export function validateUpsertNfcReaderPayload(
  body: unknown,
): UpsertNfcReaderPayload {
  if (!body || typeof body !== "object") {
    throw new NfcDomainError("Body perangkat reader tidak valid.", 400);
  }
  const data = body as Record<string, unknown>;
  const deviceFingerprint = assertText(
    data.deviceFingerprint,
    "Fingerprint perangkat",
    160,
  );
  const deviceName = assertText(data.deviceName, "Nama perangkat reader", 160);
  const protocol = (data.protocol ?? "unknown") as NfcReaderProtocol;
  if (!ALLOWED_PROTOCOLS.includes(protocol)) {
    throw new NfcDomainError("Protokol reader tidak valid.", 400);
  }
  const vendorId = parseOptionalText(data.vendorId, 20);
  const productId = parseOptionalText(data.productId, 20);
  const notes = parseOptionalText(data.notes, 400);

  return {
    deviceFingerprint,
    deviceName,
    vendorId,
    productId,
    protocol,
    notes,
  };
}
