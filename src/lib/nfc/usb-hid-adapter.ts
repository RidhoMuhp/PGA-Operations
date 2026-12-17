import { formatUsbHexId } from "@/lib/nfc/capabilities";
import type {
  NfcConnectionState,
  NfcMemoryOperationResult,
  NfcReaderAdapter,
  NfcReaderInfo,
  NfcScanResult,
} from "@/lib/nfc/types";

interface MinimalHidDevice {
  vendorId: number;
  productId: number;
  productName?: string;
  opened: boolean;
  open(): Promise<void>;
  close(): Promise<void>;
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
  private boundHidDisconnect: ((event: { device?: MinimalHidDevice }) => void) | null =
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
          "Perangkat HID terdeteksi untuk inspeksi descriptor. Pengiriman laporan HID ditunda hingga protokol BioFinger diverifikasi (Phase 5).",
        supportsUidRead: false,
        supportsPhysicalMemoryReadWrite: false,
        connectedAt: new Date().toISOString(),
      };

      this.device = selected;
      this.readerInfo = info;
      this.connectionState = "connected";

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
    if (this.device && this.device.opened) {
      try {
        await this.device.close();
      } catch {
        // Ignore close error if unplugged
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
}
