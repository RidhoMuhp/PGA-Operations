"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCopy,
  CreditCard,
  Keyboard,
  Radio,
  ScanLine,
  Trash2,
  Zap,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  controlBaseClass,
  FieldLabel,
} from "@/components/ui";
import {
  formatCardUidColon,
  parsePhysicalReaderInput,
  type ParsedPhysicalReaderUid,
} from "@/lib/nfc/adapter";
import { SIMULATED_CARD_PRESETS } from "@/lib/nfc/simulator-adapter";
import type {
  NfcCardRecord,
  NfcConnectionState,
  NfcInputParseMode,
  NfcPhysicalTapLog,
  NfcReaderInfo,
  NfcScanResult,
  NfcScanState,
} from "@/lib/nfc/types";

export interface KeyboardWedgeTapEvent {
  parsed: ParsedPhysicalReaderUid;
  captureSource: "input_box" | "global_wedge";
  durationMs: number | null;
  terminator: "Enter" | "Tab" | "Manual";
}

interface CardScannerPanelProps {
  connectionState: NfcConnectionState;
  readerInfo: NfcReaderInfo | null;
  scanState: NfcScanState;
  lastScan: NfcScanResult | null;
  matchedCard: NfcCardRecord | null;
  inputParseMode: NfcInputParseMode;
  onChangeInputParseMode: (mode: NfcInputParseMode) => void;
  physicalTapLogs: NfcPhysicalTapLog[];
  onClearPhysicalTapLogs: () => void;
  onScanSimulated: (options: { presetId?: string; customUid?: string }) => void;
  onKeyboardWedgeTap: (event: KeyboardWedgeTapEvent) => void;
  onUseUidInDesigner: (scan: NfcScanResult) => void;
  onCopyDiagnostics: () => Promise<boolean>;
}

export default function CardScannerPanel({
  connectionState,
  readerInfo,
  scanState,
  lastScan,
  matchedCard,
  inputParseMode,
  onChangeInputParseMode,
  physicalTapLogs,
  onClearPhysicalTapLogs,
  onScanSimulated,
  onKeyboardWedgeTap,
  onUseUidInDesigner,
  onCopyDiagnostics,
}: CardScannerPanelProps) {
  const [selectedPreset, setSelectedPreset] = useState<string>(
    SIMULATED_CARD_PRESETS[0].id,
  );
  const [customSimUid, setCustomSimUid] = useState("");
  const [wedgeInput, setWedgeInput] = useState("");
  const [wedgeError, setWedgeError] = useState("");
  const [wedgeHint, setWedgeHint] = useState("");
  const [lastCapturedBanner, setLastCapturedBanner] = useState("");
  const [globalCaptureEnabled, setGlobalCaptureEnabled] = useState(true);
  const [copiedDiag, setCopiedDiag] = useState(false);

  const wedgeInputRef = useRef<HTMLInputElement>(null);
  const boxFirstKeyAtRef = useRef<number | null>(null);
  const selectAfterCaptureRef = useRef<boolean>(false);
  const globalBufferRef = useRef("");
  const globalFirstKeyAtRef = useRef<number | null>(null);
  const globalLastKeyAtRef = useRef<number>(0);

  const isConnected = connectionState === "connected" && readerInfo !== null;

  const processTapValue = useCallback(
    (
      rawValue: string,
      captureSource: "input_box" | "global_wedge",
      durationMs: number | null,
      terminator: "Enter" | "Tab" | "Manual",
    ) => {
      const parsed = parsePhysicalReaderInput(rawValue, inputParseMode);
      onKeyboardWedgeTap({
        parsed,
        captureSource,
        durationMs,
        terminator,
      });

      if (!parsed.ok) {
        setWedgeError(
          parsed.errorMessage ??
            "Format UID dari reader belum dikenali. Lihat tabel Log Tap Mentah di bawah.",
        );
        setWedgeHint("");
        setLastCapturedBanner("");
      } else {
        setWedgeError("");
        setWedgeHint(parsed.hint ?? "");
        setLastCapturedBanner(
          `Terbaca: ${parsed.rawInput} → UID Hex ${parsed.formattedUid ?? parsed.normalizedUid}`,
        );
      }

      // Keep the captured raw UID visible in the box and highlight it so the
      // next card tap automatically replaces it cleanly instead of flashing blank.
      setWedgeInput(parsed.rawInput);
      selectAfterCaptureRef.current = true;
      window.requestAnimationFrame(() => {
        if (captureSource === "input_box" && wedgeInputRef.current) {
          wedgeInputRef.current.focus();
          wedgeInputRef.current.select();
        }
      });
    },
    [inputParseMode, onKeyboardWedgeTap],
  );

  // Global passive USB HID Keyboard Wedge capture when cursor is NOT inside another input/select/textarea
  useEffect(() => {
    if (!globalCaptureEnabled) return;

    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() ?? "";
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const now = Date.now();
      // Reset stale manual typing buffer (> 600ms gap between keys)
      if (globalBufferRef.current && now - globalLastKeyAtRef.current > 600) {
        globalBufferRef.current = "";
        globalFirstKeyAtRef.current = null;
      }

      if (event.key === "Enter" || event.key === "Tab") {
        const buffered = globalBufferRef.current.trim();
        if (buffered.length >= 4) {
          event.preventDefault();
          const durationMs = globalFirstKeyAtRef.current
            ? Math.max(1, now - globalFirstKeyAtRef.current)
            : null;
          globalBufferRef.current = "";
          globalFirstKeyAtRef.current = null;
          processTapValue(
            buffered,
            "global_wedge",
            durationMs,
            event.key === "Tab" ? "Tab" : "Enter",
          );
        } else {
          globalBufferRef.current = "";
          globalFirstKeyAtRef.current = null;
        }
        return;
      }

      if (event.key.length === 1 && /^[0-9a-zA-Z:;\-_ ]$/.test(event.key)) {
        if (!globalBufferRef.current) {
          globalFirstKeyAtRef.current = now;
        }
        globalBufferRef.current += event.key;
        globalLastKeyAtRef.current = now;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [globalCaptureEnabled, processTapValue]);

  function handleWedgeSubmit(event: React.FormEvent) {
    event.preventDefault();
    const raw = (wedgeInputRef.current?.value ?? wedgeInput).trim();
    if (!raw) {
      setWedgeError("Belum ada UID terbaca. Tap kartu ke reader terlebih dahulu.");
      return;
    }
    const durationMs = boxFirstKeyAtRef.current
      ? Math.max(1, Date.now() - boxFirstKeyAtRef.current)
      : null;
    boxFirstKeyAtRef.current = null;
    processTapValue(raw, "input_box", durationMs, "Enter");
  }

  async function handleCopyDiagClick() {
    const ok = await onCopyDiagnostics();
    if (ok) {
      setCopiedDiag(true);
      window.setTimeout(() => setCopiedDiag(false), 2500);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Left Column: Physical Reader Capture FIRST + Optional Simulation */}
        <div className="space-y-5">
          {/* Physical Hardware Capture Card (Primary for BioFinger USB-C / OTG Plug & Play) */}
          <Card className="border-emerald-200">
            <CardHeader
              title="Uji Reader Fisik — Tangkap Tap Kartu NFC"
              description="Siap langsung untuk BioFinger NFC Classic (USB / USB-C OTG) di Chrome Desktop & Samsung Galaxy Tab A9 tanpa driver."
              action={
                <Badge
                  tone={
                    scanState === "detected"
                      ? "success"
                      : scanState === "waiting"
                        ? "info"
                        : scanState === "unsupported" || scanState === "error"
                          ? "danger"
                          : globalCaptureEnabled
                            ? "success"
                            : "neutral"
                  }
                  dot
                >
                  {scanState === "detected"
                    ? "Kartu Terdeteksi"
                    : scanState === "unsupported"
                      ? "Format Belum Dikenali"
                      : globalCaptureEnabled
                        ? "Siaga Auto-Tap"
                        : "Siaga"}
                </Badge>
              }
            />
            <CardContent className="space-y-4">
              {/* Auto-Capture Toggle & Parse Mode Selector */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/50 px-3.5 py-2.5">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-emerald-950">
                  <input
                    type="checkbox"
                    checked={globalCaptureEnabled}
                    onChange={(e) => setGlobalCaptureEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                  />
                  <Zap size={14} className="text-emerald-600" />
                  Auto-Tangkap Global (langsung tap kartu tanpa klik kotak)
                </label>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => wedgeInputRef.current?.focus()}
                >
                  <Keyboard size={14} />
                  Fokuskan Input
                </Button>
              </div>

              <FieldLabel label="Mode Interpretasi Output Reader">
                <select
                  value={inputParseMode}
                  onChange={(e) =>
                    onChangeInputParseMode(e.target.value as NfcInputParseMode)
                  }
                  className={`${controlBaseClass} min-h-10 bg-white text-xs sm:text-sm`}
                >
                  <option value="auto">
                    Auto — Deteksi Hex (4B/7B) atau Desimal 9–10 Digit (BioFinger 8H10D)
                  </option>
                  <option value="hex">
                    Paksa Hex — Baca langsung sebagai karakter Hex (0–9, A–F)
                  </option>
                  <option value="decimal">
                    Paksa Desimal — Konversi angka desimal reader (8D/10D) ke Hex 4-Byte
                  </option>
                </select>
              </FieldLabel>

              <form onSubmit={handleWedgeSubmit} className="space-y-3">
                <FieldLabel label="Kotak Tangkap Tap Langsung (USB HID Keyboard Wedge)">
                  <div className="flex gap-2">
                    <input
                      ref={wedgeInputRef}
                      type="text"
                      value={wedgeInput}
                      onChange={(e) => {
                        if (!boxFirstKeyAtRef.current && e.target.value) {
                          boxFirstKeyAtRef.current = Date.now();
                        }
                        if (!e.target.value) {
                          boxFirstKeyAtRef.current = null;
                        }
                        selectAfterCaptureRef.current = false;
                        setWedgeInput(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Tab") {
                          const raw = (wedgeInputRef.current?.value ?? wedgeInput).trim();
                          if (raw.length >= 4) {
                            e.preventDefault();
                            const durationMs = boxFirstKeyAtRef.current
                              ? Math.max(1, Date.now() - boxFirstKeyAtRef.current)
                              : null;
                            boxFirstKeyAtRef.current = null;
                            processTapValue(raw, "input_box", durationMs, "Tab");
                            return;
                          }
                        }
                        // If a previous tap is still displayed & a new printable key arrives
                        // without selection active (e.g. Android keyboard), start fresh cleanly
                        if (
                          selectAfterCaptureRef.current &&
                          e.key.length === 1 &&
                          !e.ctrlKey &&
                          !e.metaKey &&
                          !e.altKey
                        ) {
                          const inputEl = wedgeInputRef.current;
                          if (
                            inputEl &&
                            inputEl.selectionStart === inputEl.selectionEnd
                          ) {
                            e.preventDefault();
                            selectAfterCaptureRef.current = false;
                            boxFirstKeyAtRef.current = Date.now();
                            setWedgeInput(e.key);
                          } else {
                            selectAfterCaptureRef.current = false;
                            boxFirstKeyAtRef.current = Date.now();
                          }
                        }
                      }}
                      placeholder="Tap kartu 13.56 MHz pada BioFinger reader..."
                      autoComplete="off"
                      spellCheck={false}
                      className={`${controlBaseClass} min-h-12 font-mono text-base uppercase`}
                    />
                    <Button type="submit" variant="primary" size="md">
                      <ScanLine size={16} />
                      Baca
                    </Button>
                  </div>
                </FieldLabel>

                {wedgeError && <Alert tone="danger">{wedgeError}</Alert>}
                {lastCapturedBanner && !wedgeError && (
                  <Alert tone="success">{lastCapturedBanner}</Alert>
                )}
                {wedgeHint && !wedgeError && (
                  <Alert tone="info">{wedgeHint}</Alert>
                )}

                <p className="text-[11px] leading-relaxed text-slate-500">
                  Tip uji pertama: tap 1 kartu yang sama 2–3 kali untuk memastikan output mentah konsisten. Semua output mentah otomatis dicatat di tabel <strong>Log Tap Kartu Fisik</strong> di bawah (termasuk durasi ms &amp; byte-order alternatif).
                </p>
              </form>
            </CardContent>
          </Card>

          {/* Secondary: Connected Adapter / Simulator Controls */}
          <Card>
            <CardHeader
              title="Kontrol Adapter Aktif / Mode Simulasi"
              description="Gunakan hanya jika ingin menguji Simulator virtual atau mengecek status adapter WebUSB/WebHID."
            />
            <CardContent className="space-y-4">
              {!isConnected ? (
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
                  Belum ada adapter WebUSB/WebHID/Simulator yang dihubungkan. Untuk reader BioFinger Plug &amp; Play (Keyboard Wedge), <strong>tidak perlu menghubungkan adapter</strong> — langsung tap kartu pada panel hijau di atas.
                </p>
              ) : readerInfo.isSimulated ? (
                <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
                    Kontrol Scan Simulasi (Virtual Reader)
                  </p>

                  <FieldLabel label="Pilih Skenario Kartu Simulasi">
                    <select
                      value={selectedPreset}
                      onChange={(e) => setSelectedPreset(e.target.value)}
                      className={`${controlBaseClass} min-h-10 bg-white`}
                    >
                      {SIMULATED_CARD_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </FieldLabel>

                  <FieldLabel label="Atau UID Kustom Simulasi (Opsional, 8–20 Hex)">
                    <input
                      type="text"
                      value={customSimUid}
                      onChange={(e) => setCustomSimUid(e.target.value)}
                      placeholder="Contoh: 04D2F18A"
                      className={`${controlBaseClass} min-h-10 bg-white font-mono uppercase`}
                    />
                  </FieldLabel>

                  <Button
                    variant="secondary"
                    size="md"
                    fullWidth
                    onClick={() =>
                      onScanSimulated({
                        presetId: selectedPreset,
                        customUid: customSimUid.trim() || undefined,
                      })
                    }
                  >
                    <ScanLine size={16} />
                    Jalankan Simulasi Tap Kartu
                  </Button>
                </div>
              ) : (
                <Alert tone="info" title={`Perangkat ${readerInfo.deviceName} Terhubung (Inspeksi)`}>
                  Perangkat terhubung dalam mode inspeksi descriptor (Phase 5). Tidak ada perintah tulis USB/HID tak terdokumentasi yang dikirim.
                  <div className="mt-3">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onScanSimulated({})}
                    >
                      <Radio size={14} />
                      Cek Status Scan Hardware
                    </Button>
                  </div>
                </Alert>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Live Scan Telemetry Result */}
        <Card>
          <CardHeader
            title="Hasil Pembacaan Kartu Terakhir"
            description="Menampilkan output mentah reader, UID Hex normalisasi, byte-order alternatif, dan kecocokan Registry PostgreSQL."
          />
          <CardContent className="space-y-4">
            {!lastScan ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-12 text-center">
                <CreditCard size={30} className="text-slate-400" />
                <p className="mt-3 text-sm font-semibold text-slate-700">
                  Menunggu kartu NFC di-tap...
                </p>
                <p className="mt-1 max-w-xs text-xs text-slate-500">
                  Tempelkan kartu 13.56 MHz ke BioFinger reader sekarang. Hasil pembacaan langsung muncul di sini.
                </p>
              </div>
            ) : !lastScan.supported ? (
              <Alert tone="danger" title="Kartu / Output Belum Dikenali">
                <p>{lastScan.errorMessage ?? "Kartu tidak dapat dikenali oleh reader."}</p>
                {lastScan.rawInput && (
                  <p className="mt-2 font-mono text-xs">
                    Output mentah reader: <strong>{lastScan.rawInput}</strong> (
                    {lastScan.rawInput.length} karakter)
                  </p>
                )}
                <p className="mt-1 text-xs opacity-80">
                  Waktu scan:{" "}
                  {new Intl.DateTimeFormat("id-ID", {
                    dateStyle: "short",
                    timeStyle: "medium",
                  }).format(new Date(lastScan.scannedAt))}
                </p>
              </Alert>
            ) : (
              <div className="space-y-4">
                {lastScan.warning && <Alert tone="warning">{lastScan.warning}</Alert>}

                <div className="rounded-xl border border-slate-200 bg-slate-900 p-4 text-white">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Card UID (Normalized Hex)
                    </span>
                    <Badge tone={lastScan.isSimulated ? "warning" : "success"}>
                      {lastScan.isSimulated ? "SIMULASI" : "READER FISIK"}
                    </Badge>
                  </div>
                  <p className="mt-1.5 font-mono text-xl font-bold tracking-wider text-emerald-300">
                    {lastScan.formattedUid ?? formatCardUidColon(lastScan.cardUid)}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-slate-300">
                    <span>Hex: {lastScan.cardUid}</span>
                    {lastScan.rawInput && (
                      <span>Raw Reader: {lastScan.rawInput}</span>
                    )}
                  </div>
                  {lastScan.alternateByteOrderUid && (
                    <p className="mt-1 font-mono text-[11px] text-slate-400">
                      Byte-Order Balik (Verifikasi Endianness):{" "}
                      {lastScan.alternateByteOrderUid}
                    </p>
                  )}
                </div>

                <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <dt className="text-slate-500">Format Input Terdeteksi</dt>
                    <dd className="mt-1 font-semibold text-slate-900">
                      {lastScan.detectedFormatLabel ??
                        lastScan.technology ??
                        "Belum teridentifikasi"}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <dt className="text-slate-500">Memori Tersedia</dt>
                    <dd className="mt-1 font-semibold text-slate-900">
                      {lastScan.memoryVerified && lastScan.memoryBytes
                        ? `${lastScan.memoryBytes} bytes (Terverifikasi)`
                        : "Belum terverifikasi secara fisik"}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
                    <dt className="text-slate-500">Waktu Scan</dt>
                    <dd className="tabular mt-1 font-medium text-slate-900">
                      {new Intl.DateTimeFormat("id-ID", {
                        dateStyle: "medium",
                        timeStyle: "medium",
                      }).format(new Date(lastScan.scannedAt))}
                    </dd>
                  </div>
                </dl>

                {matchedCard ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 size={15} className="text-emerald-600" />
                      Kartu Sudah Terdaftar di Registry
                    </p>
                    <p className="mt-1">
                      <strong>{matchedCard.displayName}</strong> · Pegawai:{" "}
                      <strong>
                        {matchedCard.employeeName
                          ? `${matchedCard.employeeName} (${matchedCard.employeeId})`
                          : "Belum diasosiasikan"}
                      </strong>{" "}
                      · Status: <strong>{matchedCard.status}</strong>
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <AlertTriangle size={15} className="text-amber-600" />
                      Kartu Belum Terdaftar di PostgreSQL Registry
                    </p>
                    <div className="mt-2.5">
                      <Button
                        variant="primary"
                        size="md"
                        onClick={() => onUseUidInDesigner(lastScan)}
                      >
                        Daftarkan &amp; Desain Kartu Ini
                        <ArrowRight size={15} />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Live Physical Tap Diagnostic Log Table (Last 10 Taps) */}
      <Card>
        <CardHeader
          title={`Log Tap Kartu Fisik Sesi Ini (${physicalTapLogs.length})`}
          description="Menampilkan output mentah setiap tap dari reader fisik untuk memverifikasi konsistensi, kecepatan ketik (ms), format desimal/hex, dan endianness."
          action={
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleCopyDiagClick()}
              >
                {copiedDiag ? <Check size={14} /> : <ClipboardCopy size={14} />}
                {copiedDiag ? "Diagnostik Tersalin!" : "Salin Diagnostik JSON"}
              </Button>
              {physicalTapLogs.length > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onClearPhysicalTapLogs}
                >
                  <Trash2 size={14} />
                  Bersihkan Log
                </Button>
              )}
            </div>
          }
        />
        <CardContent>
          {physicalTapLogs.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center text-xs text-slate-500">
              Belum ada tap kartu fisik pada sesi ini. Tap beberapa kartu ke reader untuk mencatat hasil pembacaan aktual di sini.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3">Waktu</th>
                    <th className="py-2 pr-3">Output Mentah Reader</th>
                    <th className="py-2 pr-3">Format &amp; Kecepatan</th>
                    <th className="py-2 pr-3">UID Hex (Normalisasi)</th>
                    <th className="py-2 pr-3">Status Registry</th>
                    <th className="py-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {physicalTapLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="tabular whitespace-nowrap py-2.5 pr-3 text-slate-600">
                        {new Date(log.capturedAt).toLocaleTimeString("id-ID")}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">
                        {log.rawInput}{" "}
                        <span className="font-sans text-[10px] font-normal text-slate-400">
                          ({log.rawInput.length} char · {log.terminator})
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">
                        <div>{log.formatLabel}</div>
                        <div className="text-[10px] text-slate-400">
                          {log.captureSource === "global_wedge"
                            ? "Auto-Tap Global"
                            : "Kolom Input"}
                          {log.durationMs !== null ? ` · ${log.durationMs} ms` : ""}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono">
                        {log.formattedUid ? (
                          <div>
                            <div className="font-semibold text-emerald-700">
                              {log.formattedUid}
                            </div>
                            {log.alternateByteOrderUid && (
                              <div className="text-[10px] text-slate-400">
                                Balik: {log.alternateByteOrderUid}
                              </div>
                            )}
                          </div>
                        ) : (
                          <Badge tone="danger">Tidak valid</Badge>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        {log.matchedCardName ? (
                          <span className="font-medium text-emerald-700">
                            {log.matchedCardName}
                            {log.matchedEmployeeLabel
                              ? ` (${log.matchedEmployeeLabel})`
                              : ""}
                          </span>
                        ) : log.normalizedUid ? (
                          <span className="text-amber-700">Belum terdaftar</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        {log.normalizedUid && !log.matchedCardName && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              onUseUidInDesigner({
                                supported: true,
                                isSimulated: false,
                                cardUid: log.normalizedUid,
                                formattedUid: log.formattedUid,
                                rawInput: log.rawInput,
                                detectedFormatLabel: log.formatLabel,
                                alternateByteOrderUid: log.alternateByteOrderUid,
                                technology: `USB HID Keyboard Wedge (${log.formatLabel})`,
                                chipModel: null,
                                memoryBytes: null,
                                memoryVerified: false,
                                scannedAt: log.capturedAt,
                              })
                            }
                          >
                            Daftarkan
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
