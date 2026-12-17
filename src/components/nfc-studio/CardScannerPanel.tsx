"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Keyboard,
  Radio,
  ScanLine,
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
import { formatCardUidColon, normalizeCardUid } from "@/lib/nfc/adapter";
import { SIMULATED_CARD_PRESETS } from "@/lib/nfc/simulator-adapter";
import type {
  NfcCardRecord,
  NfcConnectionState,
  NfcReaderInfo,
  NfcScanResult,
  NfcScanState,
} from "@/lib/nfc/types";

interface CardScannerPanelProps {
  connectionState: NfcConnectionState;
  readerInfo: NfcReaderInfo | null;
  scanState: NfcScanState;
  lastScan: NfcScanResult | null;
  matchedCard: NfcCardRecord | null;
  onScanSimulated: (options: { presetId?: string; customUid?: string }) => void;
  onKeyboardWedgeUid: (uid: string) => void;
  onUseUidInDesigner: (scan: NfcScanResult) => void;
}

export default function CardScannerPanel({
  connectionState,
  readerInfo,
  scanState,
  lastScan,
  matchedCard,
  onScanSimulated,
  onKeyboardWedgeUid,
  onUseUidInDesigner,
}: CardScannerPanelProps) {
  const [selectedPreset, setSelectedPreset] = useState<string>(
    SIMULATED_CARD_PRESETS[0].id,
  );
  const [customSimUid, setCustomSimUid] = useState("");
  const [wedgeInput, setWedgeInput] = useState("");
  const [wedgeError, setWedgeError] = useState("");

  const isConnected = connectionState === "connected" && readerInfo !== null;

  function handleWedgeSubmit(event: React.FormEvent) {
    event.preventDefault();
    const normalized = normalizeCardUid(wedgeInput);
    if (!normalized) {
      setWedgeError(
        "UID tidak valid. Masukkan 8–20 karakter heksadesimal genap (contoh: 04A1B2C3 atau 04:A1:B2:C3).",
      );
      return;
    }
    setWedgeError("");
    setWedgeInput("");
    onKeyboardWedgeUid(normalized);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {/* Scanner Controls */}
      <div className="space-y-5">
        <Card>
          <CardHeader
            title="Pemindai Kartu NFC"
            description="Baca UID kartu dari reader aktif (Simulator saat ini) atau tangkap input USB HID Keyboard Wedge."
            action={
              <Badge
                tone={
                  scanState === "detected"
                    ? "success"
                    : scanState === "waiting"
                      ? "info"
                      : scanState === "unsupported" || scanState === "error"
                        ? "danger"
                        : "neutral"
                }
                dot
              >
                {scanState === "detected"
                  ? "Kartu Terdeteksi"
                  : scanState === "waiting"
                    ? "Menunggu Kartu..."
                    : scanState === "unsupported"
                      ? "Kartu Tidak Didukung"
                      : scanState === "error"
                        ? "Error Scan"
                        : "Siaga"}
              </Badge>
            }
          />
          <CardContent className="space-y-4">
            {!isConnected ? (
              <Alert tone="warning" title="Reader Belum Terhubung">
                Buka tab <strong>Reader Manager</strong> dan klik{" "}
                <strong>Hubungkan Simulator Reader</strong> (atau gunakan input
                Keyboard Wedge di bawah jika reader fisik berjalan sebagai keyboard).
              </Alert>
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
                  variant="primary"
                  size="lg"
                  fullWidth
                  onClick={() =>
                    onScanSimulated({
                      presetId: selectedPreset,
                      customUid: customSimUid.trim() || undefined,
                    })
                  }
                >
                  <ScanLine size={17} />
                  Jalankan Simulasi Tap Kartu
                </Button>
              </div>
            ) : (
              <Alert tone="info" title="Menunggu Verifikasi Protokol Hardware (Phase 5)">
                Perangkat <strong>{readerInfo.deviceName}</strong> terhubung dalam
                mode inspeksi descriptor. Klik tombol di bawah untuk menguji status
                protokol (tidak ada perintah USB tak terdokumentasi yang dikirim).
                <div className="mt-3">
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => onScanSimulated({})}
                  >
                    <Radio size={15} />
                    Cek Status Scan Hardware
                  </Button>
                </div>
              </Alert>
            )}
          </CardContent>
        </Card>

        {/* USB HID Keyboard Wedge Fallback Capture (Chrome Android Compatible!) */}
        <Card>
          <CardHeader
            title="Mode Tangkap UID — USB HID Keyboard Wedge"
            description="Kompatibel langsung di Samsung Galaxy Tab A9 + Chrome Android tanpa driver jika BioFinger mengetikkan UID + Enter secara otomatis."
          />
          <CardContent>
            <form onSubmit={handleWedgeSubmit} className="space-y-3">
              <FieldLabel label="Fokuskan kursor di sini lalu tap kartu pada reader USB-C">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={wedgeInput}
                    onChange={(e) => setWedgeInput(e.target.value)}
                    placeholder="Tap kartu NFC atau ketik hex UID lalu Enter..."
                    className={`${controlBaseClass} min-h-11 font-mono uppercase`}
                  />
                  <Button type="submit" variant="secondary" size="md">
                    <Keyboard size={16} />
                    Tangkap
                  </Button>
                </div>
              </FieldLabel>
              {wedgeError && <Alert tone="danger">{wedgeError}</Alert>}
              <p className="text-[11px] text-slate-500">
                Catatan keamanan: UID saja hanya identitas kartu (bukan autentikasi
                kriptografis). Verifikasi memori & kunci dilakukan pada Phase 5.
              </p>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Live Scan Telemetry Result */}
      <Card>
        <CardHeader
          title="Hasil Pembacaan Kartu Terakhir"
          description="Menampilkan UID, teknologi kartu, dan kapasitas memori hanya bila teridentifikasi/terverifikasi."
        />
        <CardContent className="space-y-4">
          {!lastScan ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-12 text-center">
              <CreditCard size={30} className="text-slate-400" />
              <p className="mt-3 text-sm font-semibold text-slate-700">
                Menunggu kartu NFC di-tap...
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Gunakan tombol Simulasi Tap Kartu atau fokuskan kolom Keyboard Wedge
                untuk mulai membaca UID kartu.
              </p>
            </div>
          ) : !lastScan.supported ? (
            <Alert tone="danger" title="Kartu Tidak Didukung / Gagal Terbaca">
              <p>{lastScan.errorMessage ?? "Kartu tidak dapat dikenali oleh reader."}</p>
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
                    Card UID
                  </span>
                  <Badge tone={lastScan.isSimulated ? "warning" : "info"}>
                    {lastScan.isSimulated ? "SIMULASI" : "INPUT READER"}
                  </Badge>
                </div>
                <p className="mt-1.5 font-mono text-xl font-bold tracking-wider text-emerald-300">
                  {lastScan.formattedUid ?? formatCardUidColon(lastScan.cardUid)}
                </p>
                <p className="mt-1 font-mono text-xs text-slate-400">
                  Raw Hex: {lastScan.cardUid}
                </p>
              </div>

              <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <dt className="text-slate-500">Teknologi</dt>
                  <dd className="mt-1 font-semibold text-slate-900">
                    {lastScan.technology ?? "Belum teridentifikasi"}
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
  );
}
