import {
  describeUsbInterfaceClass,
  formatUsbHexId,
} from "@/lib/nfc/capabilities";
import type {
  NfcConnectionState,
  NfcMemoryOperationResult,
  NfcReaderAdapter,
  NfcReaderInfo,
  NfcScanResult,
  NfcUsbEndpointSummary,
  NfcUsbInterfaceSummary,
} from "@/lib/nfc/types";

interface MinimalUsbEndpoint {
  endpointNumber: number;
  direction: string;
  type: string;
  packetSize: number;
}

interface MinimalUsbInterfaceAlternate {
  interfaceClass: number;
  interfaceSubclass: number;
  interfaceProtocol: number;
  endpoints?: readonly MinimalUsbEndpoint[];
}

interface MinimalUsbInterface {
  interfaceNumber: number;
  alternate?: MinimalUsbInterfaceAlternate;
  alternates?: readonly MinimalUsbInterfaceAlternate[];
}

interface MinimalUsbDevice {
  vendorId: number;
  productId: number;
  deviceClass?: number;
  deviceSubclass?: number;
  deviceProtocol?: number;
  usbVersionMajor?: number;
  usbVersionMinor?: number;
  usbVersionSubminor?: number;
  productName?: string;
  manufacturerName?: string;
  serialNumber?: string;
  opened: boolean;
  configuration?: {
    interfaces: readonly MinimalUsbInterface[];
  } | null;
  open(): Promise<void>;
  close(): Promise<void>;
}

interface MinimalNavigatorUsb {
  requestDevice(options: { filters: unknown[] }): Promise<MinimalUsbDevice>;
  addEventListener(
    type: "disconnect",
    listener: (event: { device?: MinimalUsbDevice }) => void,
  ): void;
  removeEventListener(
    type: "disconnect",
    listener: (event: { device?: MinimalUsbDevice }) => void,
  ): void;
}

function getNavigatorUsb(): MinimalNavigatorUsb | null {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return null;
  }
  if (!window.isSecureContext) return null;
  const nav = navigator as Navigator & { usb?: MinimalNavigatorUsb };
  return nav.usb ?? null;
}

/**
 * Phase 2–4 WebUSB Inspection Adapter.
 * - Requests USB device access ONLY when explicitly triggered by user gesture.
 * - Reads real USB descriptors (VID, PID, product/manufacturer, interface classes)
 *   without fabricating any hardware values.
 * - Intentionally refuses unverified card scan / memory read / memory write commands
 *   until the BioFinger reader protocol is verified on physical hardware in Phase 5.
 */
export class WebUsbNfcAdapter implements NfcReaderAdapter {
  readonly kind = "webusb" as const;
  readonly label = "WebUSB Adapter (Inspeksi Perangkat USB-C / OTG)";
  readonly isSimulated = false;

  private connectionState: NfcConnectionState = "disconnected";
  private device: MinimalUsbDevice | null = null;
  private readerInfo: NfcReaderInfo | null = null;
  private disconnectListeners = new Set<() => void>();
  private boundUsbDisconnect: ((event: { device?: MinimalUsbDevice }) => void) | null =
    null;

  isAvailable(): boolean {
    return getNavigatorUsb() !== null;
  }

  getConnectionState(): NfcConnectionState {
    return this.connectionState;
  }

  getReaderInfo(): NfcReaderInfo | null {
    return this.readerInfo;
  }

  async connect(): Promise<NfcReaderInfo> {
    const usb = getNavigatorUsb();
    if (!usb) {
      this.connectionState = "error";
      throw new Error(
        "WebUSB tidak tersedia pada browser ini. Pastikan menggunakan Google Chrome melalui HTTPS (Secure Context).",
      );
    }

    this.connectionState = "connecting";
    try {
      const device = await usb.requestDevice({ filters: [] });
      await device.open();

      const interfaces: NfcUsbInterfaceSummary[] = (
        device.configuration?.interfaces ?? []
      ).map((iface) => {
        const alt = iface.alternate ?? iface.alternates?.[0];
        const cls = alt?.interfaceClass ?? 0;
        const endpoints: NfcUsbEndpointSummary[] = (alt?.endpoints ?? []).map(
          (ep) => ({
            endpointNumber: ep.endpointNumber,
            direction: ep.direction,
            type: ep.type,
            packetSize: ep.packetSize,
          }),
        );
        return {
          interfaceNumber: iface.interfaceNumber,
          interfaceClass: cls,
          interfaceClassLabel: describeUsbInterfaceClass(cls),
          interfaceSubclass: alt?.interfaceSubclass ?? 0,
          interfaceProtocol: alt?.interfaceProtocol ?? 0,
          endpoints,
        };
      });

      const vidHex = formatUsbHexId(device.vendorId);
      const pidHex = formatUsbHexId(device.productId);
      const usbVersion =
        typeof device.usbVersionMajor === "number"
          ? `${device.usbVersionMajor}.${device.usbVersionMinor ?? 0}.${device.usbVersionSubminor ?? 0}`
          : null;
      const deviceClassHex =
        typeof device.deviceClass === "number"
          ? `0x${device.deviceClass.toString(16).toUpperCase().padStart(2, "0")}`
          : null;
      const fingerprint = `webusb:${vidHex ?? "unknown"}:${pidHex ?? "unknown"}:${device.serialNumber || device.productName || "unnamed"}`;

      const interfaceSummary = interfaces.length
        ? interfaces.map((i) => i.interfaceClassLabel).join(", ")
        : "Interface USB belum teridentifikasi";

      const hasHid = interfaces.some((i) => i.interfaceClass === 0x03);
      const hasCcid = interfaces.some((i) => i.interfaceClass === 0x0b);
      const hasVendor = interfaces.some((i) => i.interfaceClass === 0xff);
      const nextHint = hasHid
        ? "Interface HID (0x03) terdeteksi — coba tap kartu langsung di tab Card Scanner (Mode Keyboard Wedge) atau inspeksi WebHID di Chrome Desktop."
        : hasCcid
          ? "Interface CCID Smart Card (0x0B) terdeteksi — salin laporan diagnostik JSON untuk aktivasi protokol APDU Phase 5."
          : hasVendor
            ? "Interface Vendor-Specific (0xFF) terdeteksi — kandidat utama WebUSB; salin laporan diagnostik JSON untuk verifikasi endpoint."
            : "Salin laporan diagnostik JSON agar protokol reader dapat diverifikasi untuk Phase 5.";

      const info: NfcReaderInfo = {
        adapterKind: "webusb",
        isSimulated: false,
        deviceFingerprint: fingerprint,
        deviceName: device.productName?.trim() || "Perangkat USB Tanpa Nama",
        manufacturerName: device.manufacturerName?.trim() || null,
        serialNumber: device.serialNumber?.trim() || null,
        vendorIdHex: vidHex,
        productIdHex: pidHex,
        usbVersion,
        deviceClassHex,
        protocol: "webusb",
        protocolDetail: `Descriptor terdeteksi: ${interfaceSummary}. ${nextHint}`,
        interfaces,
        supportsUidRead: false,
        supportsPhysicalMemoryReadWrite: false,
        connectedAt: new Date().toISOString(),
      };

      this.device = device;
      this.readerInfo = info;
      this.connectionState = "connected";

      this.boundUsbDisconnect = (event) => {
        if (event.device && this.device && event.device === this.device) {
          this.device = null;
          this.readerInfo = null;
          this.connectionState = "disconnected";
          for (const listener of this.disconnectListeners) {
            listener();
          }
        }
      };
      usb.addEventListener("disconnect", this.boundUsbDisconnect);

      return info;
    } catch (error) {
      this.connectionState = "error";
      const message =
        error instanceof Error
          ? error.message
          : "Gagal menghubungkan perangkat WebUSB.";
      throw new Error(message);
    }
  }

  async disconnect(): Promise<void> {
    const usb = getNavigatorUsb();
    if (usb && this.boundUsbDisconnect) {
      usb.removeEventListener("disconnect", this.boundUsbDisconnect);
      this.boundUsbDisconnect = null;
    }
    if (this.device && this.device.opened) {
      try {
        await this.device.close();
      } catch {
        // Ignore close error if device already unplugged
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
        "Protokol perintah USB untuk reader ini belum diverifikasi (Phase 5). Tidak ada perintah USB tak terdokumentasi yang dikirim demi keamanan perangkat.",
    };
  }

  async readSector(sector: number): Promise<NfcMemoryOperationResult> {
    return {
      ok: false,
      isSimulated: false,
      operation: "read",
      sector,
      message:
        "Pembacaan memori fisik dinonaktifkan sampai protokol BioFinger dan jenis chip kartu diverifikasi pada Phase 5.",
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
        "Penulisan memori fisik DIBLOKIR sampai protokol BioFinger dan jenis chip kartu diverifikasi pada Phase 5.",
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
