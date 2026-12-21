import { SimulatorNfcAdapter } from "@/lib/nfc/simulator-adapter";
import type {
  NfcAdapterKind,
  NfcDetectedInputFormat,
  NfcInputParseMode,
  NfcReaderAdapter,
} from "@/lib/nfc/types";
import { UsbHidNfcAdapter } from "@/lib/nfc/usb-hid-adapter";
import { WebUsbNfcAdapter } from "@/lib/nfc/webusb-adapter";

/**
 * Normalizes an NFC card UID by stripping colons, hyphens, and whitespace,
 * uppercasing hex characters, and verifying valid ISO 14443A UID length (4–10 bytes = 8–20 hex chars).
 */
export function normalizeCardUid(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/^0x/i, "")
    .replace(/[\s:-]+/g, "")
    .toUpperCase();
  if (!/^[0-9A-F]{8,20}$/.test(cleaned) || cleaned.length % 2 !== 0) {
    return null;
  }
  return cleaned;
}

/** Formats a normalized hex UID into colon-separated byte pairs (e.g. 04:A1:B2:C3). */
export function formatCardUidColon(uid: string | null | undefined): string {
  if (!uid) return "—";
  const cleaned = uid.replace(/[\s:-]+/g, "").toUpperCase();
  return cleaned.match(/.{1,2}/g)?.join(":") ?? cleaned;
}

/** Reverses byte order of a normalized hex UID (e.g. 04A1B2C3 -> C3B2A104) for endianness checks. */
export function reverseUidByteOrder(uid: string | null | undefined): string | null {
  if (!uid) return null;
  const cleaned = uid.replace(/[\s:-]+/g, "").toUpperCase();
  if (!/^[0-9A-F]{8,20}$/.test(cleaned) || cleaned.length % 2 !== 0) {
    return null;
  }
  const bytes = cleaned.match(/.{2}/g);
  if (!bytes) return null;
  return bytes.reverse().join("");
}

export interface ParsedPhysicalReaderUid {
  ok: boolean;
  rawInput: string;
  normalizedUid: string | null;
  formattedUid: string | null;
  alternateByteOrderUid: string | null;
  decimalU32Value: string | null;
  detectedFormat: NfcDetectedInputFormat;
  formatLabel: string;
  hint?: string;
  errorMessage?: string;
}

const MAX_UINT32 = 0xffffffff;

function classifyHexFormat(hex: string, hadDelimiters: boolean): {
  detectedFormat: NfcDetectedInputFormat;
  formatLabel: string;
} {
  if (hadDelimiters) {
    return {
      detectedFormat: "hex_delimited",
      formatLabel: `Hex ${hex.length / 2}-Byte (dengan pemisah)`,
    };
  }
  if (hex.length === 8) {
    return {
      detectedFormat: "hex_4byte",
      formatLabel: "Hex 4-Byte (ISO 14443A standar)",
    };
  }
  if (hex.length === 14) {
    return {
      detectedFormat: "hex_7byte",
      formatLabel: "Hex 7-Byte (ISO 14443A / NTAG / DESFire)",
    };
  }
  if (hex.length === 20) {
    return {
      detectedFormat: "hex_10byte",
      formatLabel: "Hex 10-Byte (ISO 14443A Triple-Size)",
    };
  }
  return {
    detectedFormat: "hex_other",
    formatLabel: `Hex ${hex.length / 2}-Byte`,
  };
}

/**
 * Parses raw input emitted by a physical USB HID Keyboard Wedge NFC reader (such as
 * BioFinger Mobile Reader NFC Classic), supporting:
 * - Standard Hex UID (8–20 even hex chars, optional `:`, `-`, spaces, or `0x` prefix)
 * - BioFinger / 13.56 MHz 8H10D / 10-digit or 8–10 digit unsigned 32-bit Decimal UID
 *   (e.g. `3892104512` or `0012345678` -> normalized 4-byte hex UID)
 *
 * Always preserves the original raw string and computes the reversed-endianness hex
 * so operators can verify endianness against the card label on the very first tap.
 */
export function parsePhysicalReaderInput(
  raw: string,
  mode: NfcInputParseMode = "auto",
): ParsedPhysicalReaderUid {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      rawInput: "",
      normalizedUid: null,
      formattedUid: null,
      alternateByteOrderUid: null,
      decimalU32Value: null,
      detectedFormat: "invalid",
      formatLabel: "Kosong",
      errorMessage: "Input reader kosong.",
    };
  }

  const hadDelimiters = /[\s:-]/.test(trimmed) || /^0x/i.test(trimmed);
  const compact = trimmed.replace(/^0x/i, "").replace(/[\s:-]+/g, "");
  const isPureDigits = /^\d+$/.test(compact);

  // Forced decimal mode OR auto-detected 9-10 digit decimal uint32 (standard BioFinger 8H10D output)
  const shouldTreatAsDecimal =
    mode === "decimal" ||
    (mode === "auto" &&
      !hadDelimiters &&
      isPureDigits &&
      (compact.length === 9 || compact.length === 10));

  if (shouldTreatAsDecimal) {
    if (!isPureDigits || compact.length < 5 || compact.length > 10) {
      return {
        ok: false,
        rawInput: trimmed,
        normalizedUid: null,
        formattedUid: null,
        alternateByteOrderUid: null,
        decimalU32Value: null,
        detectedFormat: "invalid",
        formatLabel: "Desimal tidak valid",
        errorMessage:
          "Format desimal UID harus berupa 5–10 digit angka (0 s/d 4294967295).",
      };
    }

    const numeric = Number(compact);
    if (!Number.isSafeInteger(numeric) || numeric < 0 || numeric > MAX_UINT32) {
      // Fallback: if 10 pure digits exceed uint32 (> 4294967295), in auto mode it could be 5-byte hex
      if (mode === "auto") {
        const hexFallback = normalizeCardUid(compact);
        if (hexFallback) {
          const reversed = reverseUidByteOrder(hexFallback);
          return {
            ok: true,
            rawInput: trimmed,
            normalizedUid: hexFallback,
            formattedUid: formatCardUidColon(hexFallback),
            alternateByteOrderUid: reversed ? formatCardUidColon(reversed) : null,
            decimalU32Value: null,
            detectedFormat: "hex_other",
            formatLabel: "Hex 5-Byte (angka > batas uint32)",
            hint: "Nilai melebihi 4294967295 (uint32) sehingga dibaca sebagai Hex 5-byte.",
          };
        }
      }
      return {
        ok: false,
        rawInput: trimmed,
        normalizedUid: null,
        formattedUid: null,
        alternateByteOrderUid: null,
        decimalU32Value: null,
        detectedFormat: "invalid",
        formatLabel: "Desimal melebihi 32-bit",
        errorMessage:
          "Angka desimal melebihi rentang UID 4-byte (maksimal 4294967295). Coba mode 'Paksa Hex'.",
      };
    }

    const hexUid = numeric.toString(16).toUpperCase().padStart(8, "0");
    const reversed = reverseUidByteOrder(hexUid);
    const isTenDigit = compact.length === 10;

    return {
      ok: true,
      rawInput: trimmed,
      normalizedUid: hexUid,
      formattedUid: formatCardUidColon(hexUid),
      alternateByteOrderUid: reversed ? formatCardUidColon(reversed) : null,
      decimalU32Value: compact,
      detectedFormat: isTenDigit ? "decimal_10digit_u32" : "decimal_u32",
      formatLabel: isTenDigit
        ? "Desimal 10-Digit (8H10D → Hex 4-Byte)"
        : `Desimal ${compact.length}-Digit (uint32 → Hex 4-Byte)`,
      hint: `Output mentah reader "${trimmed}" dikonversi dari desimal 32-bit menjadi Hex ${formatCardUidColon(hexUid)}${reversed ? ` (byte-order balik: ${formatCardUidColon(reversed)})` : ""}.`,
    };
  }

  // Standard Hex UID path (auto or forced hex)
  const hexUid = normalizeCardUid(trimmed);
  if (!hexUid) {
    return {
      ok: false,
      rawInput: trimmed,
      normalizedUid: null,
      formattedUid: null,
      alternateByteOrderUid: null,
      decimalU32Value: null,
      detectedFormat: "invalid",
      formatLabel: "Format tidak dikenali",
      errorMessage:
        `Output mentah "${trimmed}" (${trimmed.length} karakter) belum sesuai format Hex (8–20 karakter genap) atau Desimal 9–10 digit. Salin output ini untuk verifikasi format reader.`,
    };
  }

  const { detectedFormat, formatLabel } = classifyHexFormat(
    hexUid,
    hadDelimiters,
  );
  const reversed = reverseUidByteOrder(hexUid);
  const decimalU32Value =
    hexUid.length === 8 ? String(parseInt(hexUid, 16) >>> 0).padStart(10, "0") : null;

  const ambiguous8DigitsHint =
    mode === "auto" && !hadDelimiters && isPureDigits && compact.length === 8
      ? `Output 8 digit angka murni dibaca sebagai Hex 4-Byte. Jika reader Anda dikonfigurasi Desimal 8-Digit, pilih mode "Paksa Desimal".`
      : undefined;

  return {
    ok: true,
    rawInput: trimmed,
    normalizedUid: hexUid,
    formattedUid: formatCardUidColon(hexUid),
    alternateByteOrderUid: reversed ? formatCardUidColon(reversed) : null,
    decimalU32Value,
    detectedFormat,
    formatLabel,
    hint: ambiguous8DigitsHint,
  };
}

/** Creates a fresh adapter instance for the requested communication strategy. */
export function createNfcAdapter(kind: NfcAdapterKind): NfcReaderAdapter {
  switch (kind) {
    case "webusb":
      return new WebUsbNfcAdapter();
    case "webhid":
      return new UsbHidNfcAdapter();
    case "simulator":
    default:
      return new SimulatorNfcAdapter();
  }
}
