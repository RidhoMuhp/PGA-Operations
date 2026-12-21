import { formatUsbHexId } from "@/lib/nfc/capabilities";
import type {
  NfcConnectionState,
  NfcHidCollectionSummary,
  NfcHidRawReport,
  NfcMemoryOperationResult,
  NfcReaderAdapter,
  NfcReaderInfo,
  NfcScanResult,
} from "@/lib/nfc/types";

interface MinimalHidReportInfo {
  reportId?: number;
}

interface MinimalHidCollection {
  usagePage?: number;
  usage?: number;
  inputReports?: readonly MinimalHidReportInfo[];
  outputReports?: readonly MinimalHidReportInfo[];
  featureReports?: readonly MinimalHidReportInfo[];
}

interface MinimalHidInputReportEvent {
  reportId: number;
  data: DataView;
}

interface MinimalHidDevice {
  vendorId: number;
  productId: number;
  productName?: string;
  opened: boolean;
  collections?: readonly MinimalHidCollection[];
  open(): Promise<void>;
  close(): Promise<void>;
  addEventListener?(
    type: "inputreport",
    listener: (event: MinimalHidInputReportEvent) => void,
  ): void;
  removeEventListener?(
    type: "inputreport",
    listener: (event: MinimalHidInputReportEvent) => void,
  ): void;
}

interface MinimalNavigatorHid {
  requestDevice(options: { filters: unknown[] }): Promise<MinimalHidDevice[]>;
  addEventListener(
    type: "disconnect",
    listener: (event: { device?: MinimalHidDevice }) => void,
  ): void;
  removeEventListener(
    type: "disconnect",
    listener: (event: { device?: MinimalHidDevice }) => void,
  ): void;
}

function getNavigatorHid(): MinimalNavigatorHid | null {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return null;
  }
  if (!window.isSecureContext) return null;
  const nav = navigator as Navigator & { hid?: MinimalNavigatorHid };
  return nav.hid ?? null;
}

/**
 * Phase 2–4 USB HID Inspection Adapter (Desktop Chrome only; Chrome Android does NOT
 * expose navigator.hid). Performs device descriptor inspection only until Phase 5.
 */
export class UsbHidNfcAdapter implements NfcReaderAdapter {
  readonly kind = "webhid" as const;
  readonly label = "USB HID Adapter (Desktop Chrome — Inspeksi)";
  readonly isSimulated = false;

  private connectionState: NfcConnectionState = "disconnected";
  private device: MinimalHidDevice | null = null;
  private readerInfo: NfcReaderInfo | null = null;
  private disconnectListeners = new Set<() => void>();
  private rawReportListeners = new Set<(report: NfcHidRawReport) => void>();
  private boundHidDisconnect: ((event: { device?: MinimalHidDevice }) => void) | null =
    null;
  private boundInputReport: ((event: MinimalHidInputReportEvent) => void) | null =
    null;

  isAvailable(): boolean {
    return getNavigatorHid() !== null;
  }

  getConnectionState(): NfcConnectionState {
    return this.connectionState;
  }

  getReaderInfo(): NfcReaderInfo | null {
    return this.readerInfo;
  }

  async connect(): Promise<NfcReaderInfo> {
    const hid = getNavigatorHid();
    if (!hid) {
      this.connectionState = "error";
      throw new Error(
        "WebHID tidak tersedia pada browser ini (tidak didukung di Chrome Android; hanya tersedia di Chrome Desktop melalui HTTPS).",
      );
    }

    this.connectionState = "connecting";
    try {
      const devices = await hid.requestDevice({ filters: [] });
      const selected = devices[0];
      if (!selected) {
        this.connectionState = "disconnected";
        throw new Error("Tidak ada perangkat USB HID yang dipilih.");
      }
      if (!selected.opened) {
        await selected.open();
      }

      const vidHex = formatUsbHexId(selected.vendorId);
      const pidHex = formatUsbHexId(selected.productId);
      const hidCollections: NfcHidCollectionSummary[] = (
        selected.collections ?? []
      ).map((col) => ({
        usagePageHex: formatUsbHexId(col.usagePage) ?? "0x0000",
        usageHex: formatUsbHexId(col.usage) ?? "0x0000",
        inputReportIds: (col.inputReports ?? [])
          .map((r) => r.reportId ?? 0)
          .filter((v, idx, arr) => arr.indexOf(v) === idx),
        outputReportIds: (col.outputReports ?? [])
          .map((r) => r.reportId ?? 0)
          .filter((v, idx, arr) => arr.indexOf(v) === idx),
        featureReportIds: (col.featureReports ?? [])
          .map((r) => r.reportId ?? 0)
          .filter((v, idx, arr) => arr.indexOf(v) === idx),
      }));

      const info: NfcReaderInfo = {
        adapterKind: "webhid",
        isSimulated: false,
        deviceFingerprint: `webhid:${vidHex ?? "unknown"}:${pidHex ?? "unknown"}:${selected.productName || "unnamed"}`,
        deviceName: selected.productName?.trim() || "Perangkat USB HID",
        manufacturerName: null,
        serialNumber: null,
        vendorIdHex: vidHex,
        productIdHex: pidHex,
        protocol: "webhid",
        protocolDetail:
          `Perangkat HID terdeteksi (${hidCollections.length} collection). Listener inputreport pasif (read-only) aktif — tap kartu untuk melihat paket mentah tanpa mengirim perintah tulis.`,
        hidCollections,
        supportsUidRead: false,
        supportsPhysicalMemoryReadWrite: false,
        connectedAt: new Date().toISOString(),
      };

      this.device = selected;
      this.readerInfo = info;
      this.connectionState = "connected";

      if (selected.addEventListener) {
        this.boundInputReport = (event: MinimalHidInputReportEvent) => {
          const bytes = new Uint8Array(
            event.data.buffer,
            event.data.byteOffset,
            event.data.byteLength,
          );
          const hexBytes = Array.from(bytes)
            .map((b) => b.toString(16).toUpperCase().padStart(2, "0"))
            .join(" ");
          const report: NfcHidRawReport = {
            reportId: event.reportId,
            hexBytes,
            byteLength: bytes.byteLength,
            receivedAt: new Date().toISOString(),
          };
          for (const listener of this.rawReportListeners) {
            listener(report);
          }
        };
        selected.addEventListener("inputreport", this.boundInputReport);
      }

      this.boundHidDisconnect = (event) => {
        if (event.device && this.device && event.device === this.device) {
          this.device = null;
          this.readerInfo = null;
          this.connectionState = "disconnected";
          for (const listener of this.disconnectListeners) {
            listener();
          }
        }
      };
      hid.addEventListener("disconnect", this.boundHidDisconnect);

      return info;
    } catch (error) {
      this.connectionState = "error";
      throw new Error(
        error instanceof Error
          ? error.message
          : "Gagal menghubungkan perangkat USB HID.",
      );
    }
  }

  async disconnect(): Promise<void> {
    const hid = getNavigatorHid();
    if (hid && this.boundHidDisconnect) {
      hid.removeEventListener("disconnect", this.boundHidDisconnect);
      this.boundHidDisconnect = null;
    }
    if (this.device) {
      if (this.device.removeEventListener && this.boundInputReport) {
        this.device.removeEventListener("inputreport", this.boundInputReport);
        this.boundInputReport = null;
      }
      if (this.device.opened) {
        try {
          await this.device.close();
        } catch {
          // Ignore close error if unplugged
        }
      }
    }
    this.device = null;
    this.readerInfo = null;
    this.connectionState = "disconnected";
    for (const listener of this.disconnectListeners) {
      listener();
    }
  }

  async scanCard(): Promise<NfcScanResult> {
    return {
      supported: false,
      isSimulated: false,
      cardUid: null,
      formattedUid: null,
      technology: null,
      chipModel: null,
      memoryBytes: null,
      memoryVerified: false,
      scannedAt: new Date().toISOString(),
      errorMessage:
        "Protokol laporan HID untuk reader ini belum diverifikasi (Phase 5). Gunakan Mode Simulasi atau input Keyboard Wedge UID jika reader mendukung mode keyboard.",
    };
  }

  async readSector(sector: number): Promise<NfcMemoryOperationResult> {
    return {
      ok: false,
      isSimulated: false,
      operation: "read",
      sector,
      message:
        "Operasi baca memori HID dinonaktifkan hingga protokol perangkat diverifikasi pada Phase 5.",
      timestamp: new Date().toISOString(),
    };
  }

  async writeBlock(
    sector: number,
    block: number,
    hexData: string,
  ): Promise<NfcMemoryOperationResult> {
    void hexData;
    return {
      ok: false,
      isSimulated: false,
      operation: "write",
      sector,
      block,
      message:
        "Operasi tulis memori HID DIBLOKIR hingga protokol perangkat & chip kartu diverifikasi pada Phase 5.",
      timestamp: new Date().toISOString(),
    };
  }

  onDisconnect(listener: () => void): () => void {
    this.disconnectListeners.add(listener);
    return () => {
      this.disconnectListeners.delete(listener);
    };
  }

  onRawReport(listener: (report: NfcHidRawReport) => void): () => void {
    this.rawReportListeners.add(listener);
    return () => {
      this.rawReportListeners.delete(listener);
    };
  }
}
