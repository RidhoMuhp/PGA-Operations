import { SimulatorNfcAdapter } from "@/lib/nfc/simulator-adapter";
import type { NfcAdapterKind, NfcReaderAdapter } from "@/lib/nfc/types";
import { UsbHidNfcAdapter } from "@/lib/nfc/usb-hid-adapter";
import { WebUsbNfcAdapter } from "@/lib/nfc/webusb-adapter";

/**
 * Normalizes an NFC card UID by stripping colons, hyphens, and whitespace,
 * uppercasing hex characters, and verifying valid ISO 14443A UID length (4–10 bytes = 8–20 hex chars).
 */
export function normalizeCardUid(raw: string): string | null {
  const cleaned = raw.replace(/[\s:-]+/g, "").trim().toUpperCase();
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
