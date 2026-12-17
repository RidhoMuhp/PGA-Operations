import type { NfcBrowserCapabilities } from "@/lib/nfc/types";

/**
 * Safely inspects browser hardware API availability without triggering
 * any permission dialog or device scan on page load.
 */
export function detectNfcBrowserCapabilities(): NfcBrowserCapabilities {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      isBrowser: false,
      isSecureContext: false,
      isAndroid: false,
      isChrome: false,
      webUsbSupported: false,
      webHidSupported: false,
      webNfcSupported: false,
      protocolSummary: "Server render (deteksi browser berjalan di sisi klien).",
      warnings: [],
    };
  }

  const ua = navigator.userAgent ?? "";
  const isAndroid = /Android/i.test(ua);
  const isChrome = /Chrome\//i.test(ua) && !/Edg\//i.test(ua);
  const isSecureContext = Boolean(window.isSecureContext);
  const nav = navigator as Navigator & {
    usb?: unknown;
    hid?: unknown;
  };
  const win = window as Window & {
    NDEFReader?: unknown;
  };

  const webUsbSupported = isSecureContext && Boolean(nav.usb);
  const webHidSupported = isSecureContext && Boolean(nav.hid);
  const webNfcSupported = isSecureContext && Boolean(win.NDEFReader);

  const warnings: string[] = [];

  if (!isSecureContext) {
    warnings.push(
      "Halaman tidak berjalan dalam Secure Context (HTTPS/localhost). Chrome Android memblokir WebUSB, WebHID, dan Web NFC pada HTTP LAN.",
    );
  }

  if (isAndroid && !webHidSupported) {
    warnings.push(
      "Chrome Android tidak mendukung WebHID API. Jika reader BioFinger bekerja sebagai USB HID Keyboard Wedge, UID masih dapat ditangkap melalui input teks fokus, namun baca/tulis blok memori tidak tersedia via WebHID.",
    );
  }

  if (webUsbSupported) {
    warnings.push(
      "WebUSB terdeteksi tersedia. Namun interface CCID Smart Card (0x0B) atau HID (0x03) dapat dibatasi oleh sistem operasi Android. Verifikasi descriptor USB aktual diperlukan pada Phase 5 saat reader tiba.",
    );
  }

  let protocolSummary = "Hanya Mode Simulasi tersedia pada lingkungan browser saat ini.";
  if (webUsbSupported && webHidSupported) {
    protocolSummary = "WebUSB & WebHID terdeteksi (Desktop Chrome). Protokol BioFinger tetap perlu verifikasi Phase 5.";
  } else if (webUsbSupported) {
    protocolSummary = "WebUSB terdeteksi (kandidat Chrome Android). Protokol BioFinger perlu verifikasi Phase 5.";
  } else if (webHidSupported) {
    protocolSummary = "WebHID terdeteksi (WebUSB tidak tersedia).";
  }

  return {
    isBrowser: true,
    isSecureContext,
    isAndroid,
    isChrome,
    webUsbSupported,
    webHidSupported,
    webNfcSupported,
    protocolSummary,
    warnings,
  };
}

export function describeUsbInterfaceClass(classCode: number): string {
  switch (classCode) {
    case 0x03:
      return "HID (0x03 — Keyboard Wedge / Vendor HID)";
    case 0x0b:
      return "CCID / Smart Card (0x0B)";
    case 0xff:
      return "Vendor-Specific (0xFF — Kandidat terbaik WebUSB)";
    case 0x02:
      return "CDC Communications (0x02)";
    case 0x0a:
      return "CDC Data (0x0A)";
    default:
      return `USB Class 0x${classCode.toString(16).toUpperCase().padStart(2, "0")}`;
  }
}

export function formatUsbHexId(value: number | undefined | null): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return `0x${value.toString(16).toUpperCase().padStart(4, "0")}`;
}
