"use client";

import { useState } from "react";
import { Cpu, Lock, Play, ShieldAlert, Upload } from "lucide-react";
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
import type {
  NfcConnectionState,
  NfcMemoryBlock,
  NfcMemoryOperationResult,
  NfcReaderInfo,
} from "@/lib/nfc/types";

interface MemoryInspectorPanelProps {
  connectionState: NfcConnectionState;
  readerInfo: NfcReaderInfo | null;
  onReadSector: (sector: number) => Promise<NfcMemoryOperationResult>;
  onWriteBlock: (
    sector: number,
    block: number,
    hexData: string,
  ) => Promise<NfcMemoryOperationResult>;
}

export default function MemoryInspectorPanel({
  connectionState,
  readerInfo,
  onReadSector,
  onWriteBlock,
}: MemoryInspectorPanelProps) {
  const [selectedSector, setSelectedSector] = useState(1);
  const [selectedBlock, setSelectedBlock] = useState(0);
  const [writeHex, setWriteHex] = useState("5047412D434152442D54455354202020");
  const [blocks, setBlocks] = useState<NfcMemoryBlock[]>([]);
  const [lastResult, setLastResult] = useState<NfcMemoryOperationResult | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  const isConnected = connectionState === "connected" && readerInfo !== null;
  const isSimulated = Boolean(readerInfo?.isSimulated);
  const physicalBlocked = isConnected && !isSimulated;

  async function handleRead() {
    setBusy(true);
    try {
      const result = await onReadSector(selectedSector);
      setLastResult(result);
      if (result.blocks) {
        setBlocks(result.blocks);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleWrite(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await onWriteBlock(selectedSector, selectedBlock, writeHex);
      setLastResult(result);
      if (result.blocks) {
        setBlocks(result.blocks);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <Alert
        tone="warning"
        title={
          isConnected && isSimulated
            ? "SIMULATION MODE — BUFFER MEMORI VIRTUAL (TIDAK MENULIS KE KARTU FISIK)"
            : "HARDWARE NOT CONNECTED / MEMORY OPERATIONS LOCKED (PHASE 5)"
        }
      >
        Memory Inspector disiapkan untuk operasi baca/tulis sektor &amp; blok di
        masa depan. Sistem <strong>tidak pernah</strong> mengirim perintah tulis
        ke hardware atau chip kartu yang belum diverifikasi. Operasi di bawah
        hanya aktif pada <strong>buffer virtual Simulator Adapter</strong>.
      </Alert>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)]">
        {/* Sector & Block Controls */}
        <Card>
          <CardHeader
            title="Kontrol Sektor & Blok"
            description="Pilih sektor (0–15) untuk membaca atau menguji penulisan pada buffer simulasi."
            action={
              <Badge tone={isSimulated ? "warning" : "neutral"} dot>
                {isSimulated ? "SIMULATION ONLY" : "LOCKED"}
              </Badge>
            }
          />
          <CardContent className="space-y-4">
            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8 lg:grid-cols-4">
              {Array.from({ length: 16 }, (_, idx) => {
                const active = selectedSector === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedSector(idx)}
                    className={`min-h-10 rounded-lg border text-xs font-semibold transition-colors ${
                      active
                        ? "border-brand-600 bg-brand-600 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    S{idx}
                  </button>
                );
              })}
            </div>

            <Button
              variant="primary"
              size="lg"
              fullWidth
              disabled={!isConnected || busy || physicalBlocked}
              onClick={() => void handleRead()}
            >
              <Play size={15} />
              {busy
                ? "Memproses..."
                : `Baca Sektor ${selectedSector} (Simulasi)`}
            </Button>

            <form
              onSubmit={handleWrite}
              className="space-y-3 border-t border-slate-100 pt-4"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Uji Tulis Blok (Buffer Simulasi Saja)
              </p>

              <FieldLabel label="Nomor Blok (Blok 0 S0 & Blok 3 Trailer dikunci)">
                <select
                  value={selectedBlock}
                  onChange={(e) => setSelectedBlock(Number(e.target.value))}
                  className={`${controlBaseClass} min-h-10`}
                >
                  <option value={0}>Blok 0</option>
                  <option value={1}>Blok 1</option>
                  <option value={2}>Blok 2</option>
                  <option value={3}>Blok 3 (Sector Trailer — Terkunci)</option>
                </select>
              </FieldLabel>

              <FieldLabel label="Data Hex 16-Byte (32 Karakter Hex)">
                <input
                  type="text"
                  value={writeHex}
                  onChange={(e) => setWriteHex(e.target.value.toUpperCase())}
                  maxLength={32}
                  className={`${controlBaseClass} min-h-10 font-mono text-xs uppercase`}
                />
              </FieldLabel>

              <Button
                type="submit"
                variant="secondary"
                size="lg"
                fullWidth
                disabled={!isConnected || busy || physicalBlocked}
              >
                <Upload size={15} />
                Tulis ke Buffer Simulasi (S{selectedSector} B{selectedBlock})
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Sector Block Inspector Output */}
        <Card>
          <CardHeader
            title={`Inspeksi Blok — Sektor ${selectedSector}`}
            description="Ringkasan 4 blok × 16 byte (tampilan hex & ASCII). Kunci autentikasi tidak pernah disimpan atau diekspos di klien."
          />
          <CardContent className="space-y-4">
            {lastResult && (
              <Alert tone={lastResult.ok ? "success" : "danger"}>
                <p className="font-medium">{lastResult.message}</p>
                <p className="mt-0.5 text-[11px] opacity-80">
                  Operasi: {lastResult.operation.toUpperCase()} ·{" "}
                  {new Intl.DateTimeFormat("id-ID", {
                    timeStyle: "medium",
                  }).format(new Date(lastResult.timestamp))}
                </p>
              </Alert>
            )}

            {blocks.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-12 text-center">
                <Cpu size={28} className="text-slate-400" />
                <p className="mt-2.5 text-sm font-semibold text-slate-700">
                  Belum ada data sektor dibaca
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  Hubungkan Simulator Reader pada tab Reader Manager lalu klik
                  &ldquo;Baca Sektor&rdquo; untuk memeriksa struktur blok virtual.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[540px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left font-semibold uppercase tracking-wide text-slate-600">
                      <th className="px-3 py-2.5">Blok</th>
                      <th className="px-3 py-2.5">Data Hex (16 Byte)</th>
                      <th className="px-3 py-2.5">ASCII</th>
                      <th className="px-3 py-2.5">Proteksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {blocks.map((b) => (
                      <tr key={`${b.sector}-${b.block}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-semibold text-slate-900">
                          S{b.sector}·B{b.block}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">
                          {b.isSectorTrailer
                            ? "••• [KEY A MASKED] ••• 078069 ••• [KEY B MASKED] •••"
                            : b.hexData.match(/.{1,2}/g)?.join(" ")}
                        </td>
                        <td className="px-3 py-2.5 text-slate-500">
                          {b.isSectorTrailer ? "—" : b.asciiPreview}
                        </td>
                        <td className="px-3 py-2.5 font-sans">
                          {b.isManufacturerBlock ? (
                            <Badge tone="danger">
                              <Lock size={11} /> Manufacturer RO
                            </Badge>
                          ) : b.isSectorTrailer ? (
                            <Badge tone="warning">
                              <ShieldAlert size={11} /> Trailer Locked
                            </Badge>
                          ) : (
                            <Badge tone="success">Data Block (Sim)</Badge>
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
    </div>
  );
}
