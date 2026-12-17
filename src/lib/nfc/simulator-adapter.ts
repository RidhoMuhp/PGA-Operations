import type {
  NfcConnectionState,
  NfcMemoryBlock,
  NfcMemoryOperationResult,
  NfcReaderAdapter,
  NfcReaderInfo,
  NfcScanResult,
} from "@/lib/nfc/types";
import { formatCardUidColon, normalizeCardUid } from "@/lib/nfc/adapter";

export interface SimulatedCardPreset {
  id: string;
  label: string;
  description: string;
  supported: boolean;
  uid: string | null;
  technology: string | null;
  chipModel: string | null;
  memoryBytes: number | null;
  warning?: string;
}

export const SIMULATED_CARD_PRESETS: readonly SimulatedCardPreset[] = [
  {
    id: "sim-iso14443a-1",
    label: "Simulasi Kartu 13.56 MHz #1 (UID 4-Byte)",
    description: "Kandidat kartu ISO/IEC 14443A (simulasi uji registrasi)",
    supported: true,
    uid: "04A1B2C3",
    technology: "ISO/IEC 14443A (Simulasi)",
    chipModel: "Unverified 1KB Candidate (Simulasi)",
    memoryBytes: 1024,
  },
  {
    id: "sim-iso14443a-2",
    label: "Simulasi Kartu 13.56 MHz #2 (UID 7-Byte)",
    description: "Simulasi kartu dengan UID 7-byte",
    supported: true,
    uid: "04E8917A2B4C80",
    technology: "ISO/IEC 14443A (Simulasi)",
    chipModel: "Unverified 14443A (Simulasi)",
    memoryBytes: null,
    warning: "Ukuran memori belum diverifikasi secara fisik.",
  },
  {
    id: "sim-unsupported",
    label: "Simulasi Kartu Tidak Didukung (125 kHz / Error)",
    description: "Menguji penanganan error untuk kartu non-13.56 MHz / tidak terbaca",
    supported: false,
    uid: null,
    technology: "Tidak dikenali (bukan ISO/IEC 14443A)",
    chipModel: null,
    memoryBytes: null,
    warning: "Kartu tidak kompatibel dengan standar 13.56 MHz ISO/IEC 14443A.",
  },
];

function hexToAsciiPreview(hex: string): string {
  const clean = hex.replace(/\s+/g, "");
  let out = "";
  for (let i = 0; i < clean.length; i += 2) {
    const byte = Number.parseInt(clean.slice(i, i + 2), 16);
    out += byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : ".";
  }
  return out;
}

function createInitialSimulatedMemory(): Map<string, string> {
  const store = new Map<string, string>();
  for (let sector = 0; sector < 16; sector += 1) {
    for (let block = 0; block < 4; block += 1) {
      const key = `${sector}:${block}`;
      if (sector === 0 && block === 0) {
        // Simulated manufacturer block (read-only)
        store.set(key, "04A1B2C3880400C82000000000000000");
      } else if (block === 3) {
        // Simulated sector trailer — never display real keys
        store.set(key, "FFFFFFFFFFFFFF078069FFFFFFFFFFFF");
      } else if (sector === 1 && block === 0) {
        // Sample simulated PGA label bytes ("PGA-SIM-BUFFER  ")
        store.set(key, "5047412D53494D2D4255464645522020");
      } else {
        store.set(key, "00000000000000000000000000000000");
      }
    }
  }
  return store;
}

/**
 * Simulator Adapter for Phase 2–4 UI, workflow, and registry testing.
 * Always explicitly flagged as isSimulated = true so it can never be mistaken
 * for an actual physical BioFinger reader connection.
 */
export class SimulatorNfcAdapter implements NfcReaderAdapter {
  readonly kind = "simulator" as const;
  readonly label = "Simulator Adapter (Uji Coba Tanpa Hardware)";
  readonly isSimulated = true;

  private connectionState: NfcConnectionState = "disconnected";
  private readerInfo: NfcReaderInfo | null = null;
  private disconnectListeners = new Set<() => void>();
  private simulatedMemory = createInitialSimulatedMemory();

  isAvailable(): boolean {
    return true;
  }

  getConnectionState(): NfcConnectionState {
    return this.connectionState;
  }

  getReaderInfo(): NfcReaderInfo | null {
    return this.readerInfo;
  }

  async connect(): Promise<NfcReaderInfo> {
    this.connectionState = "connecting";
    const info: NfcReaderInfo = {
      adapterKind: "simulator",
      isSimulated: true,
      deviceFingerprint: "simulator:virtual-nfc-01",
      deviceName: "PGA Virtual NFC Reader (SIMULATION MODE)",
      manufacturerName: "PGA Internal Simulator",
      serialNumber: "SIM-PGA-001",
      vendorIdHex: null,
      productIdHex: null,
      protocol: "simulator",
      protocolDetail:
        "Mode Simulasi Lokal — tidak berkomunikasi dengan perangkat USB fisik.",
      supportsUidRead: true,
      supportsPhysicalMemoryReadWrite: false,
      connectedAt: new Date().toISOString(),
    };
    this.readerInfo = info;
    this.connectionState = "connected";
    return info;
  }

  async disconnect(): Promise<void> {
    this.connectionState = "disconnected";
    this.readerInfo = null;
    for (const listener of this.disconnectListeners) {
      listener();
    }
  }

  async scanCard(options?: {
    presetId?: string;
    customUid?: string;
  }): Promise<NfcScanResult> {
    const scannedAt = new Date().toISOString();
    if (this.connectionState !== "connected") {
      return {
        supported: false,
        isSimulated: true,
        cardUid: null,
        formattedUid: null,
        technology: null,
        chipModel: null,
        memoryBytes: null,
        memoryVerified: false,
        scannedAt,
        errorMessage: "Simulator reader belum terhubung. Klik Hubungkan Simulator terlebih dahulu.",
      };
    }

    if (options?.customUid && options.customUid.trim()) {
      const normalized = normalizeCardUid(options.customUid);
      if (!normalized) {
        return {
          supported: false,
          isSimulated: true,
          cardUid: null,
          formattedUid: null,
          technology: null,
          chipModel: null,
          memoryBytes: null,
          memoryVerified: false,
          scannedAt,
          errorMessage:
            "Format UID simulasi tidak valid. Gunakan 8–20 karakter hex (mis. 04A1B2C3).",
        };
      }
      return {
        supported: true,
        isSimulated: true,
        cardUid: normalized,
        formattedUid: formatCardUidColon(normalized),
        technology: "ISO/IEC 14443A (Simulasi)",
        chipModel: "Unverified Chip (Simulasi)",
        memoryBytes: null,
        memoryVerified: false,
        scannedAt,
        warning:
          "Hasil berasal dari SIMULATOR — bukan pembacaan kartu fisik. Memori belum terverifikasi.",
      };
    }

    const preset =
      SIMULATED_CARD_PRESETS.find((item) => item.id === options?.presetId) ??
      SIMULATED_CARD_PRESETS[0];

    if (!preset.supported || !preset.uid) {
      return {
        supported: false,
        isSimulated: true,
        cardUid: null,
        formattedUid: null,
        technology: preset.technology,
        chipModel: null,
        memoryBytes: null,
        memoryVerified: false,
        scannedAt,
        errorMessage:
          preset.warning ?? "Kartu simulasi tidak didukung oleh reader.",
      };
    }

    const normalized = normalizeCardUid(preset.uid)!;
    return {
      supported: true,
      isSimulated: true,
      cardUid: normalized,
      formattedUid: formatCardUidColon(normalized),
      technology: preset.technology,
      chipModel: preset.chipModel,
      memoryBytes: preset.memoryBytes,
      memoryVerified: false, // Never claim physical verification in simulation
      scannedAt,
      warning:
        preset.warning ??
        "Mode Simulasi aktif — bukan koneksi perangkat BioFinger fisik.",
    };
  }

  async readSector(sector: number): Promise<NfcMemoryOperationResult> {
    const timestamp = new Date().toISOString();
    if (this.connectionState !== "connected") {
      return {
        ok: false,
        isSimulated: true,
        operation: "read",
        sector,
        message: "Reader simulasi belum terhubung.",
        timestamp,
      };
    }
    if (!Number.isInteger(sector) || sector < 0 || sector > 15) {
      return {
        ok: false,
        isSimulated: true,
        operation: "read",
        sector,
        message: "Nomor sektor simulasi harus antara 0 sampai 15.",
        timestamp,
      };
    }

    const blocks: NfcMemoryBlock[] = [];
    for (let block = 0; block < 4; block += 1) {
      const hex =
        this.simulatedMemory.get(`${sector}:${block}`) ??
        "00000000000000000000000000000000";
      blocks.push({
        sector,
        block,
        isManufacturerBlock: sector === 0 && block === 0,
        isSectorTrailer: block === 3,
        hexData: hex,
        asciiPreview: hexToAsciiPreview(hex),
      });
    }

    return {
      ok: true,
      isSimulated: true,
      operation: "read",
      sector,
      blocks,
      message: `SIMULASI: Membaca 4 blok virtual pada Sektor ${sector}. Tidak menyentuh kartu fisik.`,
      timestamp,
    };
  }

  async writeBlock(
    sector: number,
    block: number,
    hexData: string,
  ): Promise<NfcMemoryOperationResult> {
    const timestamp = new Date().toISOString();
    if (this.connectionState !== "connected") {
      return {
        ok: false,
        isSimulated: true,
        operation: "write",
        sector,
        block,
        message: "Reader simulasi belum terhubung.",
        timestamp,
      };
    }
    if (
      !Number.isInteger(sector) ||
      sector < 0 ||
      sector > 15 ||
      !Number.isInteger(block) ||
      block < 0 ||
      block > 3
    ) {
      return {
        ok: false,
        isSimulated: true,
        operation: "write",
        sector,
        block,
        message: "Sektor (0–15) atau blok (0–3) tidak valid.",
        timestamp,
      };
    }
    if (sector === 0 && block === 0) {
      return {
        ok: false,
        isSimulated: true,
        operation: "write",
        sector,
        block,
        message:
          "Blok 0 Sektor 0 (Manufacturer Block) dilindungi dan tidak boleh ditulis.",
        timestamp,
      };
    }
    if (block === 3) {
      return {
        ok: false,
        isSimulated: true,
        operation: "write",
        sector,
        block,
        message:
          "Blok 3 (Sector Trailer / Key & Access Bits) dikunci demi keamanan agar kartu tidak ter-brick.",
        timestamp,
      };
    }

    const cleanedHex = hexData.replace(/\s+/g, "").toUpperCase();
    if (!/^[0-9A-F]{32}$/.test(cleanedHex)) {
      return {
        ok: false,
        isSimulated: true,
        operation: "write",
        sector,
        block,
        message:
          "Data blok harus tepat 16 byte (32 karakter heksadesimal, 0–9 dan A–F).",
        timestamp,
      };
    }

    this.simulatedMemory.set(`${sector}:${block}`, cleanedHex);
    const readBack = await this.readSector(sector);

    return {
      ok: true,
      isSimulated: true,
      operation: "write",
      sector,
      block,
      blocks: readBack.blocks,
      message: `SIMULASI: Blok ${block} Sektor ${sector} diperbarui di buffer virtual (TIDAK ditulis ke kartu fisik).`,
      timestamp,
    };
  }

  onDisconnect(listener: () => void): () => void {
    this.disconnectListeners.add(listener);
    return () => {
      this.disconnectListeners.delete(listener);
    };
  }
}
