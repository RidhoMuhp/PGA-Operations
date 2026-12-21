"use client";

import { useRef, useState } from "react";
import { CreditCard, Info, Nfc, Save } from "lucide-react";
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
} from "@/lib/nfc/adapter";
import {
  nfcCardCategoryMeta,
  nfcCardStatusMeta,
  type NfcCardCategory,
  type NfcCardStatus,
} from "@/lib/nfc/types";
import type { Employee } from "@/types/operations";

interface CardDesignerPanelProps {
  initialUid: string;
  initialCardType: string;
  sourceMode: "simulation" | "hardware";
  employees: Employee[];
  submitting: boolean;
  onRegisterCard: (payload: {
    cardUid: string;
    displayName: string;
    employeeId: string | null;
    cardCategory: NfcCardCategory;
    cardType: string;
    status: NfcCardStatus;
    description: string;
    sourceMode: "simulation" | "hardware";
  }) => Promise<boolean>;
}

export default function CardDesignerPanel({
  initialUid,
  initialCardType,
  sourceMode,
  employees,
  submitting,
  onRegisterCard,
}: CardDesignerPanelProps) {
  const [cardUid, setCardUid] = useState(initialUid);
  const [rawTappedUid, setRawTappedUid] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [cardCategory, setCardCategory] = useState<NfcCardCategory>(
    "employee_attendance",
  );
  const [status, setStatus] = useState<NfcCardStatus>("active");
  const [description, setDescription] = useState("");
  const [localError, setLocalError] = useState("");
  const displayNameInputRef = useRef<HTMLInputElement>(null);

  const selectedEmployee = employees.find((emp) => emp.id === employeeId);
  const catMeta = nfcCardCategoryMeta[cardCategory];
  const stMeta = nfcCardStatusMeta[status];

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setLocalError("");
    const parsedUid = parsePhysicalReaderInput(cardUid, "auto");
    if (!parsedUid.ok || !parsedUid.normalizedUid) {
      setLocalError(
        parsedUid.errorMessage ??
          "UID kartu NFC wajib diisi (scan dari Scanner atau ketik hex/desimal 10-digit UID).",
      );
      return;
    }
    if (!displayName.trim()) {
      setLocalError("Nama tampilan kartu wajib diisi.");
      return;
    }
    const ok = await onRegisterCard({
      cardUid: parsedUid.normalizedUid,
      displayName: displayName.trim(),
      employeeId: employeeId || null,
      cardCategory,
      cardType: initialCardType || "unverified",
      status,
      description: description.trim(),
      sourceMode,
    });
    if (ok) {
      setCardUid("");
      setRawTappedUid("");
      setDisplayName("");
      setEmployeeId("");
      setDescription("");
    }
  }

  return (
    <div className="space-y-5">
      <Alert tone="info" title="Pemisahan Konfigurasi Visual vs Penulisan Memori Fisik">
        Card Designer menyimpan identitas visual, asosiasi pegawai, dan status
        kartu ke <strong>PostgreSQL Card Registry</strong>. Sistem{" "}
        <strong>TIDAK</strong> mengklaim data ini telah ditulis ke chip fisik kartu
        NFC — penulisan memori fisik hanya aktif setelah hardware BioFinger
        dikonfirmasi pada Phase 5.
      </Alert>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(300px,0.9fr)]">
        <Card>
          <CardHeader
            title="Konfigurasi & Registrasi Kartu NFC"
            description="Hubungkan UID kartu dengan master pegawai PGA yang sudah ada (tanpa duplikasi tabel pegawai)."
          />
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {localError && <Alert tone="danger">{localError}</Alert>}

              <div className="grid gap-4 sm:grid-cols-2">
                <FieldLabel label="UID Kartu NFC (Hex atau Desimal 10-Digit Reader)" required>
                  <input
                    type="text"
                    required
                    value={cardUid}
                    onChange={(e) => setCardUid(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        // Prevent BioFinger reader's trailing Enter from prematurely submitting the form
                        e.preventDefault();
                        const rawVal = e.currentTarget.value.trim();
                        const parsed = parsePhysicalReaderInput(rawVal, "auto");
                        if (parsed.ok && parsed.normalizedUid) {
                          setLocalError("");
                          setRawTappedUid(rawVal);
                          setCardUid(parsed.normalizedUid);
                          displayNameInputRef.current?.focus();
                        } else if (rawVal) {
                          setLocalError(
                            parsed.errorMessage ?? "Format UID tidak valid.",
                          );
                        }
                      }
                    }}
                    placeholder="Tap kartu atau ketik UID (mis. 04A1B2C3 / 10 digit)"
                    className={`${controlBaseClass} min-h-11 font-mono uppercase`}
                  />
                  {rawTappedUid && rawTappedUid !== cardUid && (
                    <p className="mt-1 font-mono text-[11px] text-emerald-700">
                      Reader raw: {rawTappedUid} → Hex: {formatCardUidColon(cardUid)}
                    </p>
                  )}
                </FieldLabel>

                <FieldLabel label="Nama Tampilan Kartu" required>
                  <input
                    ref={displayNameInputRef}
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Contoh: Kartu Absensi — Budi Santoso"
                    className={`${controlBaseClass} min-h-11`}
                  />
                </FieldLabel>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FieldLabel label="Asosiasi Pegawai (Master Pegawai PGA)">
                  <select
                    value={employeeId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setEmployeeId(nextId);
                      const emp = employees.find((item) => item.id === nextId);
                      if (emp && !displayName.trim()) {
                        setDisplayName(`${emp.name} (${emp.id})`);
                      }
                    }}
                    className={`${controlBaseClass} min-h-11`}
                  >
                    <option value="">-- Belum diasosiasikan --</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.id} — {emp.name} ({emp.role})
                      </option>
                    ))}
                  </select>
                </FieldLabel>

                <FieldLabel label="Kategori Kartu" required>
                  <select
                    value={cardCategory}
                    onChange={(e) =>
                      setCardCategory(e.target.value as NfcCardCategory)
                    }
                    className={`${controlBaseClass} min-h-11`}
                  >
                    <option value="employee_attendance">Absensi Pegawai</option>
                    <option value="supervisor">Supervisor / SPV</option>
                    <option value="visitor">Tamu / Visitor</option>
                    <option value="maintenance">Teknisi / Maintenance</option>
                    <option value="test_card">Kartu Uji Coba</option>
                  </select>
                </FieldLabel>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FieldLabel label="Status Kartu" required>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as NfcCardStatus)}
                    className={`${controlBaseClass} min-h-11`}
                  >
                    <option value="active">Aktif</option>
                    <option value="inactive">Nonaktif</option>
                    <option value="lost">Hilang</option>
                    <option value="damaged">Rusak</option>
                    <option value="revoked">Dicabut</option>
                  </select>
                </FieldLabel>

                <FieldLabel label="Tipe Chip / Standar Terdeteksi">
                  <input
                    type="text"
                    readOnly
                    value={initialCardType || "unverified"}
                    className={`${controlBaseClass} min-h-11 bg-slate-50 font-mono text-xs text-slate-600`}
                  />
                </FieldLabel>
              </div>

              <FieldLabel label="Deskripsi Internal Kartu (Opsional)">
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Catatan penggunaan kartu, batch pengadaan, atau area kerja..."
                  className={`${controlBaseClass} py-2.5`}
                />
              </FieldLabel>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <Info size={14} className="text-slate-400" />
                  Status Tulis Memori Fisik: <strong>Belum Disinkronkan</strong>
                </span>
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  disabled={submitting}
                >
                  <Save size={16} />
                  {submitting ? "Menyimpan ke Registry..." : "Simpan ke Card Registry"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Live Visual Card Preview */}
        <Card>
          <CardHeader
            title="Pratinjau Visual Kartu"
            description="Representasi visual metadata kartu pada PGA Operations."
          />
          <CardContent className="space-y-4">
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-navy-900 via-slate-900 to-slate-800 p-5 text-white shadow-lg">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand-300">
                    PT Pancaran Gemilang Abadi
                  </p>
                  <p className="mt-0.5 text-xs text-slate-300">
                    PGA NFC Access &amp; Attendance Card
                  </p>
                </div>
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/10 text-emerald-300">
                  <Nfc size={19} />
                </span>
              </div>

              <div className="mt-7">
                <p className="truncate text-lg font-bold tracking-tight text-white">
                  {displayName.trim() || "Nama Kartu Belum Diisi"}
                </p>
                <p className="mt-0.5 text-xs text-slate-300">
                  {selectedEmployee
                    ? `${selectedEmployee.id} · ${selectedEmployee.role}`
                    : "Belum diasosiasikan ke pegawai"}
                </p>
              </div>

              <div className="mt-6 flex items-end justify-between gap-3 border-t border-white/10 pt-3.5">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">
                    Card UID
                  </p>
                  <p className="mt-0.5 font-mono text-xs font-semibold text-emerald-300">
                    {cardUid.trim() ? formatCardUidColon(cardUid) : "—"}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge tone={catMeta.tone}>{catMeta.label}</Badge>
                  <Badge tone={stMeta.tone}>{stMeta.label}</Badge>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-600">
              <p className="flex items-center gap-1.5 font-semibold text-slate-800">
                <CreditCard size={14} className="text-slate-500" />
                Status Penulisan Fisik
              </p>
              <p className="mt-1">
                Menyimpan kartu di sini hanya memperbarui registry server PGA.
                Chip memori fisik tidak disentuh sebelum reader BioFinger
                terverifikasi penuh.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
