"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Cpu,
  CreditCard,
  Database,
  History,
  LayoutDashboard,
  Nfc,
  Palette,
  RefreshCw,
  ScanLine,
  Usb,
} from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import CardDesignerPanel from "@/components/nfc-studio/CardDesignerPanel";
import CardRegistryPanel from "@/components/nfc-studio/CardRegistryPanel";
import CardScannerPanel, {
  type KeyboardWedgeTapEvent,
} from "@/components/nfc-studio/CardScannerPanel";
import MemoryInspectorPanel from "@/components/nfc-studio/MemoryInspectorPanel";
import ReaderManagerPanel from "@/components/nfc-studio/ReaderManagerPanel";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  controlBaseClass,
  PageHeader,
  StatCard,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import { createNfcAdapter, formatCardUidColon } from "@/lib/nfc/adapter";
import { detectNfcBrowserCapabilities } from "@/lib/nfc/capabilities";
import {
  nfcCardStatusMeta,
  nfcEventTypeLabels,
  type NfcAdapterKind,
  type NfcBrowserCapabilities,
  type NfcCardCategory,
  type NfcCardEventRecord,
  type NfcCardEventType,
  type NfcCardRecord,
  type NfcCardStatus,
  type NfcConnectionState,
  type NfcHidRawReport,
  type NfcInputParseMode,
  type NfcMemoryOperationResult,
  type NfcPhysicalTapLog,
  type NfcReaderAdapter,
  type NfcReaderDeviceRecord,
  type NfcReaderInfo,
  type NfcScanResult,
  type NfcScanState,
} from "@/lib/nfc/types";
import type { Employee } from "@/types/operations";

type StudioTab =
  | "dashboard"
  | "reader"
  | "scanner"
  | "designer"
  | "memory"
  | "registry"
  | "history";

const INITIAL_CAPABILITIES: NfcBrowserCapabilities = {
  isBrowser: false,
  isSecureContext: false,
  isAndroid: false,
  isChrome: false,
  webUsbSupported: false,
  webHidSupported: false,
  webNfcSupported: false,
  protocolSummary: "Memeriksa kapabilitas browser...",
  warnings: [],
};

export default function NfcStudioWorkspace() {
  const { authenticated, role } = useAuthSession();
  const isDeveloper = authenticated && role === "developer";
  const [activeTab, setActiveTab] = useState<StudioTab>("dashboard");
  const [capabilities, setCapabilities] =
    useState<NfcBrowserCapabilities>(INITIAL_CAPABILITIES);

  // Adapter & hardware state
  const adapterRef = useRef<NfcReaderAdapter | null>(null);
  const [selectedAdapter, setSelectedAdapter] =
    useState<NfcAdapterKind>("simulator");
  const [connectionState, setConnectionState] =
    useState<NfcConnectionState>("disconnected");
  const [readerInfo, setReaderInfo] = useState<NfcReaderInfo | null>(null);
  const [activeReaderDeviceId, setActiveReaderDeviceId] = useState<string | null>(
    null,
  );
  const [connectionError, setConnectionError] = useState("");

  // Scanner & Designer state
  const [scanState, setScanState] = useState<NfcScanState>("idle");
  const [lastScan, setLastScan] = useState<NfcScanResult | null>(null);
  const [inputParseMode, setInputParseMode] = useState<NfcInputParseMode>("auto");
  const [rawHidReports, setRawHidReports] = useState<NfcHidRawReport[]>([]);
  const [physicalTapLogs, setPhysicalTapLogs] = useState<NfcPhysicalTapLog[]>([]);
  const [designerSeed, setDesignerSeed] = useState<{
    uid: string;
    cardType: string;
    sourceMode: "simulation" | "hardware";
    key: number;
  }>({ uid: "", cardType: "unverified", sourceMode: "simulation", key: 0 });

  // Database state
  const [cards, setCards] = useState<NfcCardRecord[]>([]);
  const [events, setEvents] = useState<NfcCardEventRecord[]>([]);
  const [savedReaders, setSavedReaders] = useState<NfcReaderDeviceRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loadingDb, setLoadingDb] = useState(true);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [dbError, setDbError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // History filter
  const [eventTypeFilter, setEventTypeFilter] = useState<
    "all" | NfcCardEventType
  >("all");
  const [sourceModeFilter, setSourceModeFilter] = useState<
    "all" | "simulation" | "hardware"
  >("all");

  // Detect browser capabilities once on client mount (read-only, zero permission prompt)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setCapabilities(detectNfcBrowserCapabilities());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Load PostgreSQL registry, events, readers, and employees
  const refreshOverview = useCallback(async () => {
    setLoadingDb(true);
    setDbError("");
    try {
      const response = await fetch("/api/nfc/cards", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) {
        if (data?.code === "NFC_MIGRATION_REQUIRED") {
          setMigrationRequired(true);
        }
        setDbError(data?.error ?? "Gagal memuat data PGA NFC Studio.");
        return;
      }
      setMigrationRequired(false);
      setCards(data.cards ?? []);
      setEvents(data.events ?? []);
      setSavedReaders(data.readers ?? []);
      setEmployees(data.employees ?? []);
    } catch {
      setDbError("Tidak dapat terhubung ke server PGA NFC Studio.");
    } finally {
      setLoadingDb(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/nfc/cards", { cache: "no-store" })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok) {
          if (data?.code === "NFC_MIGRATION_REQUIRED") {
            setMigrationRequired(true);
          }
          setDbError(data?.error ?? "Gagal memuat data PGA NFC Studio.");
        } else {
          setMigrationRequired(false);
          setDbError("");
          setCards(data.cards ?? []);
          setEvents(data.events ?? []);
          setSavedReaders(data.readers ?? []);
          setEmployees(data.employees ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDbError("Tidak dapat terhubung ke server PGA NFC Studio.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDb(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Disconnect adapter cleanly on unmount
  useEffect(() => {
    return () => {
      if (adapterRef.current) {
        void adapterRef.current.disconnect();
      }
    };
  }, []);

  async function logServerEvent(payload: {
    cardId?: string | null;
    cardUid?: string | null;
    employeeId?: string | null;
    readerDeviceId?: string | null;
    eventType: NfcCardEventType;
    sourceMode: "simulation" | "hardware";
    summary: string;
    metadata?: Record<string, unknown>;
  }) {
    if (migrationRequired) return;
    try {
      const response = await fetch("/api/nfc/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (response.ok) {
        const data = await response.json();
        if (data.event) {
          setEvents((prev) => [data.event, ...prev].slice(0, 120));
        }
      }
    } catch {
      // Non-blocking audit log attempt during offline/unmigrated state
    }
  }

  async function handleConnectReader() {
    setConnectionError("");
    setFeedback("");
    setConnectionState("connecting");

    const adapter = createNfcAdapter(selectedAdapter);
    adapterRef.current = adapter;
    setRawHidReports([]);

    adapter.onDisconnect(() => {
      setConnectionState("disconnected");
      setReaderInfo(null);
      setScanState("idle");
    });

    adapter.onRawReport?.((report) => {
      setRawHidReports((prev) => [report, ...prev].slice(0, 30));
    });

    try {
      const info = await adapter.connect();
      setReaderInfo(info);
      setConnectionState("connected");
      setScanState("waiting");
      setFeedback(
        info.isSimulated
          ? "Simulator NFC Reader terhubung (Mode Simulasi)."
          : `Perangkat ${info.deviceName} terhubung untuk inspeksi descriptor.`,
      );

      // Persist observed reader device in PostgreSQL when migrated
      if (!migrationRequired) {
        try {
          const res = await fetch("/api/nfc/readers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              deviceFingerprint: info.deviceFingerprint,
              deviceName: info.deviceName,
              vendorId: info.vendorIdHex,
              productId: info.productIdHex,
              protocol: info.protocol,
              notes: info.protocolDetail,
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.reader?.id) {
              setActiveReaderDeviceId(data.reader.id);
              void refreshOverview();
            }
          }
        } catch {
          // Ignore non-critical device inventory error
        }
      }
    } catch (error) {
      setConnectionState("error");
      const msg =
        error instanceof Error
          ? error.message
          : "Gagal menghubungkan NFC reader.";
      setConnectionError(msg);
      void logServerEvent({
        eventType: "error",
        sourceMode: selectedAdapter === "simulator" ? "simulation" : "hardware",
        summary: `Gagal koneksi reader (${selectedAdapter}): ${msg}`,
      });
    }
  }

  async function handleDisconnectReader() {
    const previous = readerInfo;
    if (adapterRef.current) {
      await adapterRef.current.disconnect();
      adapterRef.current = null;
    }
    setConnectionState("disconnected");
    setReaderInfo(null);
    setScanState("idle");
    setFeedback("Koneksi reader diputus.");

    if (previous) {
      void logServerEvent({
        readerDeviceId: activeReaderDeviceId,
        eventType: "reader_disconnect",
        sourceMode: previous.isSimulated ? "simulation" : "hardware",
        summary: `Reader diputus: ${previous.deviceName}`,
      });
    }
    setActiveReaderDeviceId(null);
  }

  async function handleScanSimulated(options: {
    presetId?: string;
    customUid?: string;
  }) {
    if (!adapterRef.current) return;
    setScanState("waiting");
    const result = await adapterRef.current.scanCard(options);
    setLastScan(result);
    setScanState(result.supported ? "detected" : "unsupported");

    const matched = result.cardUid
      ? cards.find((c) => c.cardUid === result.cardUid)
      : undefined;

    void logServerEvent({
      cardId: matched?.id ?? null,
      cardUid: result.cardUid,
      employeeId: matched?.employeeId ?? null,
      readerDeviceId: activeReaderDeviceId,
      eventType: result.supported ? "scan" : "error",
      sourceMode: result.isSimulated ? "simulation" : "hardware",
      summary: result.supported
        ? `Scan kartu ${result.formattedUid}${matched ? ` (${matched.displayName})` : " (belum terdaftar)"}`
        : `Scan gagal / kartu tidak didukung: ${result.errorMessage ?? "unknown"}`,
      metadata: {
        technology: result.technology,
        memoryVerified: result.memoryVerified,
      },
    });
  }

  function handleKeyboardWedgeTap(event: KeyboardWedgeTapEvent) {
    const { parsed, captureSource, durationMs, terminator } = event;
    const nowIso = new Date().toISOString();
    const matched = parsed.normalizedUid
      ? cards.find((c) => c.cardUid === parsed.normalizedUid) ?? null
      : null;

    const tapLog: NfcPhysicalTapLog = {
      id: `tap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      rawInput: parsed.rawInput,
      normalizedUid: parsed.normalizedUid,
      formattedUid: parsed.formattedUid,
      alternateByteOrderUid: parsed.alternateByteOrderUid,
      detectedFormat: parsed.detectedFormat,
      formatLabel: parsed.formatLabel,
      captureSource,
      durationMs,
      terminator,
      matchedCardName: matched?.displayName ?? null,
      matchedEmployeeLabel: matched?.employeeName
        ? `${matched.employeeName} (${matched.employeeId})`
        : null,
      capturedAt: nowIso,
    };
    setPhysicalTapLogs((prev) => [tapLog, ...prev].slice(0, 10));

    if (!parsed.ok || !parsed.normalizedUid) {
      setLastScan({
        supported: false,
        isSimulated: false,
        cardUid: null,
        formattedUid: null,
        rawInput: parsed.rawInput,
        detectedFormatLabel: parsed.formatLabel,
        alternateByteOrderUid: null,
        technology: "USB HID Keyboard Wedge",
        chipModel: null,
        memoryBytes: null,
        memoryVerified: false,
        scannedAt: nowIso,
        errorMessage:
          parsed.errorMessage ?? "Output reader belum dapat di-parse sebagai UID.",
      });
      setScanState("unsupported");
      return;
    }

    const scan: NfcScanResult = {
      supported: true,
      isSimulated: false,
      cardUid: parsed.normalizedUid,
      formattedUid: parsed.formattedUid ?? formatCardUidColon(parsed.normalizedUid),
      rawInput: parsed.rawInput,
      detectedFormatLabel: parsed.formatLabel,
      alternateByteOrderUid: parsed.alternateByteOrderUid,
      technology: `USB HID Keyboard Wedge · ${parsed.formatLabel}`,
      chipModel: null,
      memoryBytes: null,
      memoryVerified: false,
      scannedAt: nowIso,
      warning:
        "UID ditangkap langsung dari reader fisik (Keyboard Wedge). Jenis chip & kapasitas memori fisik hanya dapat diverifikasi pada protokol APDU/CCID.",
    };
    setLastScan(scan);
    setScanState("detected");

    void logServerEvent({
      cardId: matched?.id ?? null,
      cardUid: parsed.normalizedUid,
      employeeId: matched?.employeeId ?? null,
      readerDeviceId: activeReaderDeviceId,
      eventType: "scan",
      sourceMode: "hardware",
      summary: `Scan Reader Fisik ${scan.formattedUid} (raw: ${parsed.rawInput})${matched ? ` · ${matched.displayName}` : " · belum terdaftar"}`,
      metadata: {
        protocol: "keyboard_wedge",
        rawInput: parsed.rawInput,
        detectedFormat: parsed.detectedFormat,
        alternateByteOrderUid: parsed.alternateByteOrderUid,
        durationMs,
        terminator,
      },
    });
  }

  async function handleCopyHardwareDiagnostics(): Promise<boolean> {
    const payload = {
      capturedAt: new Date().toISOString(),
      environment: {
        userAgent: typeof navigator !== "undefined" ? navigator.userAgent : null,
        isSecureContext: capabilities.isSecureContext,
        isAndroid: capabilities.isAndroid,
        isChrome: capabilities.isChrome,
        webUsbSupported: capabilities.webUsbSupported,
        webHidSupported: capabilities.webHidSupported,
        webNfcSupported: capabilities.webNfcSupported,
      },
      connectedReader: readerInfo
        ? {
            adapterKind: readerInfo.adapterKind,
            isSimulated: readerInfo.isSimulated,
            deviceName: readerInfo.deviceName,
            manufacturerName: readerInfo.manufacturerName,
            vendorIdHex: readerInfo.vendorIdHex,
            productIdHex: readerInfo.productIdHex,
            usbVersion: readerInfo.usbVersion ?? null,
            deviceClassHex: readerInfo.deviceClassHex ?? null,
            protocol: readerInfo.protocol,
            interfaces: readerInfo.interfaces ?? [],
            hidCollections: readerInfo.hidCollections ?? [],
          }
        : null,
      inputParseMode,
      recentRawHidReports: rawHidReports.slice(0, 10),
      recentPhysicalTaps: physicalTapLogs.map((t) => ({
        rawInput: t.rawInput,
        length: t.rawInput.length,
        detectedFormat: t.detectedFormat,
        normalizedUid: t.normalizedUid,
        alternateByteOrderUid: t.alternateByteOrderUid,
        durationMs: t.durationMs,
        terminator: t.terminator,
        captureSource: t.captureSource,
      })),
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setFeedback("Laporan diagnostik hardware (JSON) berhasil disalin ke clipboard.");
      return true;
    } catch {
      setDbError("Gagal menyalin ke clipboard browser. Pastikan izin clipboard aktif.");
      return false;
    }
  }

  function handleUseUidInDesigner(scan: NfcScanResult) {
    setDesignerSeed({
      uid: scan.cardUid ?? "",
      cardType: scan.technology ?? "unverified",
      sourceMode: scan.isSimulated ? "simulation" : "hardware",
      key: Date.now(),
    });
    setActiveTab("designer");
  }

  async function handleReadSector(
    sector: number,
  ): Promise<NfcMemoryOperationResult> {
    if (!adapterRef.current) {
      return {
        ok: false,
        isSimulated: true,
        operation: "read",
        sector,
        message: "Reader belum terhubung.",
        timestamp: new Date().toISOString(),
      };
    }
    const result = await adapterRef.current.readSector(sector);
    void logServerEvent({
      cardUid: lastScan?.cardUid ?? null,
      readerDeviceId: activeReaderDeviceId,
      eventType: result.ok ? "memory_read_sim" : "error",
      sourceMode: result.isSimulated ? "simulation" : "hardware",
      summary: result.message,
      metadata: { sector },
    });
    return result;
  }

  async function handleWriteBlock(
    sector: number,
    block: number,
    hexData: string,
  ): Promise<NfcMemoryOperationResult> {
    if (!adapterRef.current) {
      return {
        ok: false,
        isSimulated: true,
        operation: "write",
        sector,
        block,
        message: "Reader belum terhubung.",
        timestamp: new Date().toISOString(),
      };
    }
    const result = await adapterRef.current.writeBlock(sector, block, hexData);
    void logServerEvent({
      cardUid: lastScan?.cardUid ?? null,
      readerDeviceId: activeReaderDeviceId,
      eventType: result.ok ? "memory_write_sim" : "error",
      sourceMode: result.isSimulated ? "simulation" : "hardware",
      summary: result.message,
      metadata: { sector, block },
    });
    return result;
  }

  async function handleRegisterCard(payload: {
    cardUid: string;
    displayName: string;
    employeeId: string | null;
    cardCategory: NfcCardCategory;
    cardType: string;
    status: NfcCardStatus;
    description: string;
    sourceMode: "simulation" | "hardware";
  }): Promise<boolean> {
    setSubmitting(true);
    setDbError("");
    setFeedback("");
    try {
      const response = await fetch("/api/nfc/cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        setDbError(data?.error ?? "Gagal mendaftarkan kartu NFC.");
        return false;
      }
      setFeedback(
        `Kartu ${data.card.displayName} (${formatCardUidColon(data.card.cardUid)}) berhasil didaftarkan ke PostgreSQL Registry.`,
      );
      await refreshOverview();
      setActiveTab("registry");
      return true;
    } catch {
      setDbError("Gagal menghubungi server saat mendaftarkan kartu.");
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateCard(
    cardId: string,
    payload: {
      displayName: string;
      employeeId: string | null;
      cardCategory: NfcCardCategory;
      status: NfcCardStatus;
      description: string | null;
      reason: string;
    },
  ): Promise<boolean> {
    setDbError("");
    setFeedback("");
    try {
      const response = await fetch(`/api/nfc/cards/${cardId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        setDbError(data?.error ?? "Gagal memperbarui data kartu NFC.");
        return false;
      }
      setFeedback(`Data kartu ${data.card.displayName} berhasil diperbarui.`);
      await refreshOverview();
      return true;
    } catch {
      setDbError("Gagal menghubungi server saat memperbarui kartu.");
      return false;
    }
  }

  const matchedScannedCard = useMemo(() => {
    if (!lastScan?.cardUid) return null;
    return cards.find((c) => c.cardUid === lastScan.cardUid) ?? null;
  }, [cards, lastScan]);

  const cardStats = useMemo(() => {
    const active = cards.filter((c) => c.status === "active").length;
    const assigned = cards.filter((c) => Boolean(c.employeeId)).length;
    const inactiveOrRevoked = cards.length - active;
    return { total: cards.length, active, assigned, inactiveOrRevoked };
  }, [cards]);

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (eventTypeFilter !== "all" && ev.eventType !== eventTypeFilter) {
        return false;
      }
      if (sourceModeFilter !== "all" && ev.sourceMode !== sourceModeFilter) {
        return false;
      }
      return true;
    });
  }, [events, eventTypeFilter, sourceModeFilter]);

  const tabs: { id: StudioTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "reader", label: "Reader Manager", icon: Usb },
    { id: "scanner", label: "Card Scanner", icon: ScanLine },
    { id: "designer", label: "Card Designer", icon: Palette },
    { id: "memory", label: "Memory Inspector", icon: Cpu },
    { id: "registry", label: `Card Registry (${cards.length})`, icon: Database },
    { id: "history", label: "Activity History", icon: History },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Sistem · Hardware & Smart Card"
        title="PGA NFC Studio"
        description="Manajemen kartu NFC berbasis web untuk absensi pegawai & integrasi operasional PGA (Target: Samsung Galaxy Tab A9 · Chrome · BioFinger NFC Classic 13.56 MHz)."
        actions={
          <>
            <Badge
              tone={
                connectionState === "connected"
                  ? readerInfo?.isSimulated
                    ? "warning"
                    : "success"
                  : "neutral"
              }
              dot
            >
              <Nfc size={12} />
              {connectionState === "connected"
                ? readerInfo?.isSimulated
                  ? "Reader: SIMULATION MODE"
                  : `Reader: ${readerInfo?.deviceName}`
                : "Reader: Belum Terhubung"}
            </Badge>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void refreshOverview()}
              disabled={loadingDb}
            >
              <RefreshCw size={14} className={loadingDb ? "animate-spin" : ""} />
              Muat Ulang
            </Button>
          </>
        }
      />

      {migrationRequired && (
        <Alert tone="warning" title="Migrasi Database PGA NFC Studio Diperlukan">
          {isDeveloper ? (
            <>
              <p className="text-sm">
                Tabel <code>nfc_cards</code>, <code>nfc_reader_devices</code>, dan{" "}
                <code>nfc_card_events</code> belum dipasang pada PostgreSQL. Jalankan
                perintah berikut sebagai admin database (<code>postgres</code>) untuk
                mengaktifkan Card Registry &amp; Activity History (Mode Simulasi &amp;
                Reader Manager tetap dapat diuji sekarang):
              </p>
              <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">
                psql -U postgres -d &lt;nama_database&gt; -v ON_ERROR_STOP=1 -f .\supabase\migrations\20261216_nfc_studio.sql
              </pre>
            </>
          ) : (
            <p className="text-sm">
              Modul PGA NFC Studio belum diinisialisasi di database server. Hubungi Developer atau tim IT.
            </p>
          )}
        </Alert>
      )}

      {dbError && !migrationRequired && <Alert tone="danger">{dbError}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}

      {/* Touch-friendly Tab Navigation (Desktop + Samsung Galaxy Tab A9) */}
      <div
        className="flex flex-wrap gap-2 border-b border-slate-200 pb-3"
        role="tablist"
        aria-label="Navigasi modul PGA NFC Studio"
      >
        {tabs.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(id)}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                active
                  ? "border-navy-900 bg-navy-900 text-white shadow-xs"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab A: NFC Studio Dashboard */}
      {activeTab === "dashboard" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Status Koneksi Reader"
              value={
                connectionState === "connected"
                  ? readerInfo?.isSimulated
                    ? "Simulasi"
                    : "Terhubung"
                  : "Terputus"
              }
              note={
                readerInfo
                  ? `${readerInfo.deviceName} (${readerInfo.protocol})`
                  : "Buka Reader Manager untuk menghubungkan"
              }
              icon={<Usb size={18} />}
              tone={
                connectionState === "connected"
                  ? readerInfo?.isSimulated
                    ? "warning"
                    : "success"
                  : "neutral"
              }
            />
            <StatCard
              label="Status Pemindaian"
              value={
                scanState === "detected"
                  ? "Terdeteksi"
                  : scanState === "waiting"
                    ? "Menunggu"
                    : scanState === "unsupported"
                      ? "Tidak Didukung"
                      : "Siaga"
              }
              note={
                lastScan?.formattedUid
                  ? `Terakhir: ${lastScan.formattedUid}`
                  : "Belum ada kartu dipindai sesi ini"
              }
              icon={<ScanLine size={18} />}
              tone={scanState === "detected" ? "success" : "info"}
            />
            <StatCard
              label="Kartu Terdaftar"
              value={cardStats.total}
              unit="kartu"
              note={`${cardStats.active} aktif · ${cardStats.assigned} terasosiasi pegawai`}
              icon={<CreditCard size={18} />}
              tone="brand"
            />
            <StatCard
              label="Aktivitas Tercatat"
              value={events.length}
              unit="log"
              note={`${cardStats.inactiveOrRevoked} kartu nonaktif/hilang/dicabut`}
              icon={<Activity size={18} />}
              tone="violet"
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Quick Operational Overview Card */}
            <Card>
              <CardHeader
                title="Status Perangkat & Kartu Terakhir"
                description="Ringkasan real-time reader aktif dan hasil scan terakhir."
                action={
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      setActiveTab(
                        connectionState === "connected" ? "scanner" : "reader",
                      )
                    }
                  >
                    {connectionState === "connected"
                      ? "Buka Scanner"
                      : "Hubungkan Reader"}
                  </Button>
                }
              />
              <CardContent className="space-y-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                  <p className="font-semibold uppercase tracking-wide text-slate-500">
                    Reader Aktif
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {readerInfo?.deviceName ?? "Belum ada reader terhubung"}
                  </p>
                  <p className="mt-0.5 text-slate-600">
                    {readerInfo
                      ? `Protokol: ${readerInfo.protocol} · VID: ${readerInfo.vendorIdHex ?? "—"} · PID: ${readerInfo.productIdHex ?? "—"}`
                      : capabilities.protocolSummary}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                  <p className="font-semibold uppercase tracking-wide text-slate-500">
                    Kartu Terakhir Dipindai
                  </p>
                  {lastScan?.supported && lastScan.cardUid ? (
                    <div className="mt-1.5 space-y-1">
                      <p className="font-mono text-base font-bold text-slate-900">
                        {lastScan.formattedUid}
                      </p>
                      <p className="text-slate-600">
                        {matchedScannedCard ? (
                          <>
                            Terdaftar: <strong>{matchedScannedCard.displayName}</strong>{" "}
                            (
                            <Badge
                              tone={
                                nfcCardStatusMeta[matchedScannedCard.status].tone
                              }
                            >
                              {nfcCardStatusMeta[matchedScannedCard.status].label}
                            </Badge>
                            )
                          </>
                        ) : (
                          "Belum terdaftar di PostgreSQL Card Registry."
                        )}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-1 text-slate-500">
                      Belum ada scan kartu valid pada sesi ini.
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Recent Activity Preview */}
            <Card>
              <CardHeader
                title="Aktivitas NFC Terbaru"
                description="5 aktivitas terakhir yang tercatat di server."
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setActiveTab("history")}
                  >
                    Lihat Semua
                  </Button>
                }
              />
              <CardContent>
                {events.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    Belum ada riwayat aktivitas NFC tercatat.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {events.slice(0, 5).map((ev) => (
                      <li key={ev.id} className="py-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Badge tone="info">
                              {nfcEventTypeLabels[ev.eventType]}
                            </Badge>
                            <Badge
                              tone={
                                ev.sourceMode === "simulation"
                                  ? "warning"
                                  : "success"
                              }
                            >
                              {ev.sourceMode}
                            </Badge>
                          </div>
                          <span className="tabular text-[11px] text-slate-400">
                            {new Intl.DateTimeFormat("id-ID", {
                              dateStyle: "short",
                              timeStyle: "short",
                            }).format(new Date(ev.createdAt))}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-800">{ev.summary}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Operator: {ev.actorLabel}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Tab B: Reader Manager */}
      {activeTab === "reader" && (
        <ReaderManagerPanel
          capabilities={capabilities}
          selectedAdapter={selectedAdapter}
          onSelectAdapter={setSelectedAdapter}
          connectionState={connectionState}
          readerInfo={readerInfo}
          connectionError={connectionError}
          onConnect={() => void handleConnectReader()}
          onDisconnect={() => void handleDisconnectReader()}
          savedReaders={savedReaders}
          rawHidReports={rawHidReports}
          onCopyDiagnostics={handleCopyHardwareDiagnostics}
          onGoToScanner={() => setActiveTab("scanner")}
        />
      )}

      {/* Tab C: Card Scanner */}
      {activeTab === "scanner" && (
        <CardScannerPanel
          connectionState={connectionState}
          readerInfo={readerInfo}
          scanState={scanState}
          lastScan={lastScan}
          matchedCard={matchedScannedCard}
          inputParseMode={inputParseMode}
          onChangeInputParseMode={setInputParseMode}
          physicalTapLogs={physicalTapLogs}
          onClearPhysicalTapLogs={() => setPhysicalTapLogs([])}
          onScanSimulated={(opts) => void handleScanSimulated(opts)}
          onKeyboardWedgeTap={handleKeyboardWedgeTap}
          onUseUidInDesigner={handleUseUidInDesigner}
          onCopyDiagnostics={handleCopyHardwareDiagnostics}
        />
      )}

      {/* Tab D: Card Designer */}
      {activeTab === "designer" && (
        <CardDesignerPanel
          key={designerSeed.key}
          initialUid={designerSeed.uid}
          initialCardType={designerSeed.cardType}
          sourceMode={
            designerSeed.uid
              ? designerSeed.sourceMode
              : readerInfo && !readerInfo.isSimulated
                ? "hardware"
                : "simulation"
          }
          employees={employees}
          submitting={submitting}
          onRegisterCard={handleRegisterCard}
        />
      )}

      {/* Tab E: Memory Inspector */}
      {activeTab === "memory" && (
        <MemoryInspectorPanel
          connectionState={connectionState}
          readerInfo={readerInfo}
          onReadSector={handleReadSector}
          onWriteBlock={handleWriteBlock}
        />
      )}

      {/* Tab F: Card Registry */}
      {activeTab === "registry" && (
        <CardRegistryPanel
          cards={cards}
          employees={employees}
          loading={loadingDb}
          onRefresh={() => void refreshOverview()}
          onUpdateCard={handleUpdateCard}
        />
      )}

      {/* Tab G: Activity History */}
      {activeTab === "history" && (
        <Card>
          <CardHeader
            title="Activity History (Append-Only Audit Log)"
            description="Catatan seluruh scan, registrasi, asosiasi pegawai, perubahan status, koneksi reader, dan simulasi memori."
          />
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <select
                aria-label="Filter jenis aktivitas NFC"
                value={eventTypeFilter}
                onChange={(e) =>
                  setEventTypeFilter(
                    e.target.value as "all" | NfcCardEventType,
                  )
                }
                className={`${controlBaseClass} min-h-10`}
              >
                <option value="all">Semua Jenis Aktivitas</option>
                {Object.entries(nfcEventTypeLabels).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter sumber mode"
                value={sourceModeFilter}
                onChange={(e) =>
                  setSourceModeFilter(
                    e.target.value as "all" | "simulation" | "hardware",
                  )
                }
                className={`${controlBaseClass} min-h-10`}
              >
                <option value="all">Semua Mode (Simulasi &amp; Hardware)</option>
                <option value="simulation">Mode Simulasi</option>
                <option value="hardware">Hardware</option>
              </select>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[820px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <th className="px-4 py-3">Waktu</th>
                    <th className="px-4 py-3">Jenis &amp; Mode</th>
                    <th className="px-4 py-3">UID / Pegawai</th>
                    <th className="px-4 py-3">Ringkasan</th>
                    <th className="px-4 py-3">Operator</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingDb ? (
                    <TableLoadingRow colSpan={5} />
                  ) : filteredEvents.length === 0 ? (
                    <TableEmptyRow
                      colSpan={5}
                      title="Belum ada log aktivitas NFC yang cocok."
                    />
                  ) : (
                    filteredEvents.map((ev) => (
                      <tr key={ev.id} className="hover:bg-slate-50/70">
                        <td className="tabular px-4 py-3 text-xs text-slate-600">
                          {new Intl.DateTimeFormat("id-ID", {
                            dateStyle: "short",
                            timeStyle: "medium",
                          }).format(new Date(ev.createdAt))}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone="info">
                              {nfcEventTypeLabels[ev.eventType]}
                            </Badge>
                            <Badge
                              tone={
                                ev.sourceMode === "simulation"
                                  ? "warning"
                                  : "success"
                              }
                            >
                              {ev.sourceMode}
                            </Badge>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-mono text-slate-800">
                            {ev.cardUid ? formatCardUidColon(ev.cardUid) : "—"}
                          </p>
                          {ev.employeeId && (
                            <p className="text-slate-500">
                              {ev.employeeName ?? ev.employeeId} ({ev.employeeId})
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">
                          {ev.summary}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          <p className="font-medium text-slate-800">
                            {ev.actorLabel}
                          </p>
                          <p className="text-slate-400">{ev.actorRole}</p>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
