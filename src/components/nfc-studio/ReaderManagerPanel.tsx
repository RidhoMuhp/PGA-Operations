"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Plug,
  PlugZap,
  ShieldAlert,
  Usb,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui";
import type {
  NfcAdapterKind,
  NfcBrowserCapabilities,
  NfcConnectionState,
  NfcReaderDeviceRecord,
  NfcReaderInfo,
} from "@/lib/nfc/types";

interface ReaderManagerPanelProps {
  capabilities: NfcBrowserCapabilities;
  selectedAdapter: NfcAdapterKind;
  onSelectAdapter: (kind: NfcAdapterKind) => void;
  connectionState: NfcConnectionState;
  readerInfo: NfcReaderInfo | null;
  connectionError: string;
  onConnect: () => void;
  onDisconnect: () => void;
  savedReaders: NfcReaderDeviceRecord[];
}

export default function ReaderManagerPanel({
  capabilities,
  selectedAdapter,
  onSelectAdapter,
  connectionState,
  readerInfo,
  connectionError,
  onConnect,
  onDisconnect,
  savedReaders,
}: ReaderManagerPanelProps) {
  const isConnected = connectionState === "connected" && readerInfo !== null;
  const isConnecting = connectionState === "connecting";

  const adapterOptions: {
    kind: NfcAdapterKind;
    title: string;
    subtitle: string;
    available: boolean;
    badge: string;
    badgeTone: "warning" | "info" | "neutral";
  }[] = [
    {
      kind: "simulator",
      title: "Simulator Adapter",
      subtitle: "Uji alur scan, registrasi & inspeksi memori tanpa reader fisik.",
      available: true,
      badge: "SIMULATION",
      badgeTone: "warning",
    },
    {
      kind: "webusb",
      title: "WebUSB (USB-C / OTG)",
      subtitle:
        "Inspeksi descriptor VID/PID & interface USB aktual via Chrome (wajib HTTPS).",
      available: capabilities.webUsbSupported,
      badge: capabilities.webUsbSupported ? "Tersedia (Phase 5 Inspect)" : "Tidak Tersedia",
      badgeTone: capabilities.webUsbSupported ? "info" : "neutral",
    },
    {
      kind: "webhid",
      title: "USB HID (WebHID)",
      subtitle:
        "Hanya tersedia di Chrome Desktop (tidak didukung di Chrome Android).",
      available: capabilities.webHidSupported,
      badge: capabilities.webHidSupported ? "Desktop Only" : "Tidak Didukung",
      badgeTone: capabilities.webHidSupported ? "info" : "neutral",
    },
  ];

  return (
    <div className="space-y-5">
      {connectionError && (
        <Alert tone="danger" title="Kesalahan Koneksi Reader">
          {connectionError}
        </Alert>
      )}

      {readerInfo?.isSimulated && (
        <Alert tone="warning" title="SIMULATION MODE AKTIF — BUKAN PERANGKAT FISIK">
          Reader yang terhubung adalah <strong>PGA Virtual NFC Reader</strong>.
          Data UID dan buffer memori hanya untuk pengujian sistem, bukan pembacaan
          perangkat BioFinger fisik.
        </Alert>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Adapter Selector & Connect Controls */}
        <Card>
          <CardHeader
            title="Manajer Koneksi Reader"
            description="Pilih adapter komunikasi lalu klik Hubungkan. Izin USB hanya diminta setelah interaksi tombol eksplisit."
            action={
              <Badge
                tone={
                  isConnected
                    ? readerInfo?.isSimulated
                      ? "warning"
                      : "success"
                    : connectionState === "error"
                      ? "danger"
                      : "neutral"
                }
                dot
              >
                {isConnected
                  ? readerInfo?.isSimulated
                    ? "Terhubung (Simulasi)"
                    : "Terhubung (Hardware)"
                  : isConnecting
                    ? "Menghubungkan..."
                    : "Terputus"}
              </Badge>
            }
          />
          <CardContent className="space-y-4">
            <div className="space-y-2.5">
              {adapterOptions.map((option) => {
                const selected = selectedAdapter === option.kind;
                return (
                  <button
                    key={option.kind}
                    type="button"
                    disabled={isConnected || isConnecting}
                    onClick={() => onSelectAdapter(option.kind)}
                    className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors disabled:opacity-60 ${
                      selected
                        ? "border-brand-500 bg-brand-50/50 ring-1 ring-brand-500/20"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        {option.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {option.subtitle}
                      </p>
                    </div>
                    <Badge tone={option.badgeTone}>{option.badge}</Badge>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              {!isConnected ? (
                <Button
                  variant="primary"
                  size="lg"
                  disabled={isConnecting}
                  onClick={onConnect}
                >
                  <PlugZap size={16} />
                  {isConnecting
                    ? "Meminta Izin & Menghubungkan..."
                    : selectedAdapter === "simulator"
                      ? "Hubungkan Simulator Reader"
                      : `Hubungkan ${selectedAdapter.toUpperCase()} Reader`}
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={onDisconnect}
                >
                  <Plug size={16} />
                  Putuskan Koneksi Reader
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Active Device Telemetry (Never Fabricated) */}
        <Card>
          <CardHeader
            title="Informasi Perangkat Reader Aktif"
            description="Menampilkan identitas perangkat aktual hanya saat tersedia dari adapter."
          />
          <CardContent className="space-y-4">
            {readerInfo ? (
              <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    Nama Perangkat
                  </dt>
                  <dd className="mt-1 font-semibold text-slate-900">
                    {readerInfo.deviceName}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    Protokol Teridentifikasi
                  </dt>
                  <dd className="mt-1 font-mono text-xs font-semibold text-slate-900">
                    {readerInfo.protocol}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    USB Vendor ID (VID)
                  </dt>
                  <dd className="mt-1 font-mono text-xs text-slate-800">
                    {readerInfo.vendorIdHex ?? "Tidak tersedia"}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    USB Product ID (PID)
                  </dt>
                  <dd className="mt-1 font-mono text-xs text-slate-800">
                    {readerInfo.productIdHex ?? "Tidak tersedia"}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:col-span-2">
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    Detail Protokol & Kesiapan Operasi
                  </dt>
                  <dd className="mt-1 text-xs leading-relaxed text-slate-700">
                    {readerInfo.protocolDetail}
                  </dd>
                </div>
                {readerInfo.interfaces && readerInfo.interfaces.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:col-span-2">
                    <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                      USB Interface Descriptors Aktual
                    </dt>
                    <dd className="mt-1.5 space-y-1 font-mono text-xs text-slate-700">
                      {readerInfo.interfaces.map((iface) => (
                        <div key={iface.interfaceNumber}>
                          IF #{iface.interfaceNumber}: {iface.interfaceClassLabel} (sub 0x
                          {iface.interfaceSubclass.toString(16)}, proto 0x
                          {iface.interfaceProtocol.toString(16)})
                        </div>
                      ))}
                    </dd>
                  </div>
                )}
              </dl>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-10 text-center">
                <Usb size={28} className="text-slate-400" />
                <p className="mt-2.5 text-sm font-medium text-slate-700">
                  Belum ada NFC reader terhubung
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  Pilih Simulator Adapter untuk uji coba sekarang, atau pilih WebUSB
                  saat perangkat BioFinger NFC Classic sudah terpasang via USB-C OTG.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Browser Capability Detection Matrix */}
      <Card>
        <CardHeader
          title="Deteksi Kapabilitas Browser & Target Hardware (Samsung Galaxy Tab A9)"
          description="Pemeriksaan otomatis API browser tanpa memicu permintaan izin perangkat."
        />
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: "Secure Context (HTTPS)",
                ok: capabilities.isSecureContext,
                text: capabilities.isSecureContext ? "Aktif" : "Non-HTTPS (Diblokir)",
              },
              {
                label: "WebUSB API",
                ok: capabilities.webUsbSupported,
                text: capabilities.webUsbSupported ? "Tersedia" : "Tidak Tersedia",
              },
              {
                label: "WebHID API",
                ok: capabilities.webHidSupported,
                text: capabilities.webHidSupported
                  ? "Tersedia (Desktop)"
                  : "Tidak Tersedia",
              },
              {
                label: "Web NFC (NDEF)",
                ok: capabilities.webNfcSupported,
                text: capabilities.webNfcSupported ? "Tersedia" : "Tidak Tersedia",
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-600">{item.label}</p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-900">
                    {item.text}
                  </p>
                </div>
                {item.ok ? (
                  <CheckCircle2 size={17} className="shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle size={17} className="shrink-0 text-amber-500" />
                )}
              </div>
            ))}
          </div>

          {capabilities.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
              <p className="flex items-center gap-1.5 font-semibold">
                <ShieldAlert size={15} className="shrink-0 text-amber-700" />
                Catatan Kompatibilitas Chrome Android & BioFinger:
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5">
                {capabilities.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {savedReaders.length > 0 && (
            <div className="pt-2">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Cpu size={13} />
                Riwayat Perangkat Reader Tercatat ({savedReaders.length})
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {savedReaders.slice(0, 6).map((reader) => (
                  <div
                    key={reader.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs"
                  >
                    <p className="truncate font-semibold text-slate-900">
                      {reader.deviceName}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                      {reader.protocol} · VID {reader.vendorId ?? "—"} · PID{" "}
                      {reader.productId ?? "—"}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
