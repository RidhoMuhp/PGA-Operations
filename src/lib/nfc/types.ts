export type NfcAdapterKind = "simulator" | "webusb" | "webhid";

export type NfcReaderProtocol =
  | "simulator"
  | "webusb"
  | "webhid"
  | "keyboard_wedge"
  | "unknown";

export type NfcConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "error";

export type NfcScanState =
  | "idle"
  | "waiting"
  | "detected"
  | "unsupported"
  | "error";

export type NfcCardCategory =
  | "employee_attendance"
  | "supervisor"
  | "visitor"
  | "maintenance"
  | "test_card";

export type NfcCardStatus =
  | "active"
  | "inactive"
  | "lost"
  | "damaged"
  | "revoked";

export type NfcCardEventType =
  | "scan"
  | "register"
  | "associate_employee"
  | "status_change"
  | "design_update"
  | "reader_connect"
  | "reader_disconnect"
  | "memory_read_sim"
  | "memory_write_sim"
  | "error";

export interface NfcBrowserCapabilities {
  isBrowser: boolean;
  isSecureContext: boolean;
  isAndroid: boolean;
  isChrome: boolean;
  webUsbSupported: boolean;
  webHidSupported: boolean;
  webNfcSupported: boolean;
  protocolSummary: string;
  warnings: string[];
}

export interface NfcUsbEndpointSummary {
  endpointNumber: number;
  direction: string;
  type: string;
  packetSize: number;
}

export interface NfcUsbInterfaceSummary {
  interfaceNumber: number;
  interfaceClass: number;
  interfaceClassLabel: string;
  interfaceSubclass: number;
  interfaceProtocol: number;
  endpoints?: NfcUsbEndpointSummary[];
}

export interface NfcHidCollectionSummary {
  usagePageHex: string;
  usageHex: string;
  inputReportIds: number[];
  outputReportIds: number[];
  featureReportIds: number[];
}

export interface NfcHidRawReport {
  reportId: number;
  hexBytes: string;
  byteLength: number;
  receivedAt: string;
}

export type NfcInputParseMode = "auto" | "hex" | "decimal";

export type NfcDetectedInputFormat =
  | "hex_delimited"
  | "hex_4byte"
  | "hex_7byte"
  | "hex_10byte"
  | "hex_other"
  | "decimal_10digit_u32"
  | "decimal_u32"
  | "invalid";

export interface NfcPhysicalTapLog {
  id: string;
  rawInput: string;
  normalizedUid: string | null;
  formattedUid: string | null;
  alternateByteOrderUid: string | null;
  detectedFormat: NfcDetectedInputFormat;
  formatLabel: string;
  captureSource: "input_box" | "global_wedge" | "hid_report";
  durationMs: number | null;
  terminator: "Enter" | "Tab" | "Manual" | "HID";
  matchedCardName: string | null;
  matchedEmployeeLabel: string | null;
  capturedAt: string;
}

export interface NfcReaderInfo {
  adapterKind: NfcAdapterKind;
  isSimulated: boolean;
  deviceFingerprint: string;
  deviceName: string;
  manufacturerName: string | null;
  serialNumber: string | null;
  vendorIdHex: string | null;
  productIdHex: string | null;
  usbVersion?: string | null;
  deviceClassHex?: string | null;
  protocol: NfcReaderProtocol;
  protocolDetail: string;
  interfaces?: NfcUsbInterfaceSummary[];
  hidCollections?: NfcHidCollectionSummary[];
  supportsUidRead: boolean;
  supportsPhysicalMemoryReadWrite: boolean;
  connectedAt: string;
}

export interface NfcScanResult {
  supported: boolean;
  isSimulated: boolean;
  cardUid: string | null;
  formattedUid: string | null;
  rawInput?: string | null;
  detectedFormatLabel?: string | null;
  alternateByteOrderUid?: string | null;
  technology: string | null;
  chipModel: string | null;
  memoryBytes: number | null;
  memoryVerified: boolean;
  scannedAt: string;
  warning?: string;
  errorMessage?: string;
}

export interface NfcMemoryBlock {
  sector: number;
  block: number;
  isManufacturerBlock: boolean;
  isSectorTrailer: boolean;
  hexData: string;
  asciiPreview: string;
}

export interface NfcMemorySectorOverview {
  sector: number;
  blockCount: number;
  status: "simulated_ready" | "hardware_locked";
  blocks: NfcMemoryBlock[];
}

export interface NfcMemoryOperationResult {
  ok: boolean;
  isSimulated: boolean;
  operation: "read" | "write";
  sector: number;
  block?: number;
  message: string;
  blocks?: NfcMemoryBlock[];
  timestamp: string;
}

export interface NfcReaderAdapter {
  readonly kind: NfcAdapterKind;
  readonly label: string;
  readonly isSimulated: boolean;
  isAvailable(): boolean;
  getConnectionState(): NfcConnectionState;
  getReaderInfo(): NfcReaderInfo | null;
  connect(): Promise<NfcReaderInfo>;
  disconnect(): Promise<void>;
  scanCard(options?: { presetId?: string; customUid?: string }): Promise<NfcScanResult>;
  readSector(sector: number): Promise<NfcMemoryOperationResult>;
  writeBlock(
    sector: number,
    block: number,
    hexData: string,
  ): Promise<NfcMemoryOperationResult>;
  onDisconnect(listener: () => void): () => void;
  onRawReport?(listener: (report: NfcHidRawReport) => void): () => void;
}

// -----------------------------------------------------------------------------
// PostgreSQL Persisted Domain Models
// -----------------------------------------------------------------------------

export interface NfcCardRecord {
  id: string;
  cardUid: string;
  employeeId: string | null;
  employeeName: string | null;
  employeeBarcode: string | null;
  employeeRole: string | null;
  displayName: string;
  cardCategory: NfcCardCategory;
  cardType: string;
  memoryBytes: number | null;
  memoryVerified: boolean;
  physicalWriteSynced: boolean;
  status: NfcCardStatus;
  description: string | null;
  registeredAt: string;
  registeredByRole: string;
  registeredByLabel: string;
  updatedAt: string;
  updatedByLabel: string;
}

export interface NfcCardEventRecord {
  id: string;
  cardId: string | null;
  cardUid: string | null;
  employeeId: string | null;
  employeeName: string | null;
  readerDeviceId: string | null;
  readerName: string | null;
  eventType: NfcCardEventType;
  sourceMode: "simulation" | "hardware";
  summary: string;
  metadata: Record<string, unknown>;
  actorRole: string;
  actorLabel: string;
  createdAt: string;
}

export interface NfcReaderDeviceRecord {
  id: string;
  deviceFingerprint: string;
  deviceName: string;
  vendorId: string | null;
  productId: string | null;
  protocol: NfcReaderProtocol;
  isVerifiedCompatible: boolean;
  notes: string | null;
  lastSeenAt: string;
  createdAt: string;
}

export const nfcCardCategoryMeta: Record<
  NfcCardCategory,
  { label: string; tone: "brand" | "info" | "violet" | "warning" | "neutral" }
> = {
  employee_attendance: { label: "Absensi Pegawai", tone: "brand" },
  supervisor: { label: "Supervisor / SPV", tone: "violet" },
  visitor: { label: "Tamu / Visitor", tone: "info" },
  maintenance: { label: "Teknisi / Maintenance", tone: "warning" },
  test_card: { label: "Kartu Uji Coba", tone: "neutral" },
};

export const nfcCardStatusMeta: Record<
  NfcCardStatus,
  { label: string; tone: "success" | "neutral" | "warning" | "danger" }
> = {
  active: { label: "Aktif", tone: "success" },
  inactive: { label: "Nonaktif", tone: "neutral" },
  lost: { label: "Hilang", tone: "warning" },
  damaged: { label: "Rusak", tone: "danger" },
  revoked: { label: "Dicabut", tone: "danger" },
};

export const nfcEventTypeLabels: Record<NfcCardEventType, string> = {
  scan: "Scan Kartu",
  register: "Registrasi Kartu",
  associate_employee: "Asosiasi Pegawai",
  status_change: "Perubahan Status",
  design_update: "Update Desain Visual",
  reader_connect: "Koneksi Reader",
  reader_disconnect: "Putus Reader",
  memory_read_sim: "Baca Memori (Simulasi)",
  memory_write_sim: "Tulis Memori (Simulasi)",
  error: "Error Perangkat / Operasi",
};
