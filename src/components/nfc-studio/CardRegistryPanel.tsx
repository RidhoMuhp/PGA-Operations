"use client";

import { useMemo, useState } from "react";
import { Pencil, RefreshCw } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  controlBaseClass,
  FieldLabel,
  Modal,
  SearchInput,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import { formatCardUidColon } from "@/lib/nfc/adapter";
import {
  nfcCardCategoryMeta,
  nfcCardStatusMeta,
  type NfcCardCategory,
  type NfcCardRecord,
  type NfcCardStatus,
} from "@/lib/nfc/types";
import type { Employee } from "@/types/operations";

interface CardRegistryPanelProps {
  cards: NfcCardRecord[];
  employees: Employee[];
  loading: boolean;
  onRefresh: () => void;
  onUpdateCard: (
    cardId: string,
    payload: {
      displayName: string;
      employeeId: string | null;
      cardCategory: NfcCardCategory;
      status: NfcCardStatus;
      description: string | null;
      reason: string;
    },
  ) => Promise<boolean>;
}

export default function CardRegistryPanel({
  cards,
  employees,
  loading,
  onRefresh,
  onUpdateCard,
}: CardRegistryPanelProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | NfcCardStatus>("all");

  const [editing, setEditing] = useState<NfcCardRecord | null>(null);
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editEmployeeId, setEditEmployeeId] = useState("");
  const [editCategory, setEditCategory] = useState<NfcCardCategory>(
    "employee_attendance",
  );
  const [editStatus, setEditStatus] = useState<NfcCardStatus>("active");
  const [editDescription, setEditDescription] = useState("");
  const [editReason, setEditReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");

  function openEdit(card: NfcCardRecord) {
    setEditing(card);
    setEditDisplayName(card.displayName);
    setEditEmployeeId(card.employeeId ?? "");
    setEditCategory(card.cardCategory);
    setEditStatus(card.status);
    setEditDescription(card.description ?? "");
    setEditReason("");
    setEditError("");
  }

  async function handleSaveEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!editing) return;
    if (!editReason.trim()) {
      setEditError("Alasan perubahan wajib diisi untuk catatan audit.");
      return;
    }
    setSaving(true);
    setEditError("");
    try {
      const ok = await onUpdateCard(editing.id, {
        displayName: editDisplayName.trim(),
        employeeId: editEmployeeId || null,
        cardCategory: editCategory,
        status: editStatus,
        description: editDescription.trim() || null,
        reason: editReason.trim(),
      });
      if (ok) {
        setEditing(null);
      }
    } finally {
      setSaving(false);
    }
  }

  const filteredCards = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return cards.filter((card) => {
      if (statusFilter !== "all" && card.status !== statusFilter) return false;
      if (!kw) return true;
      return (
        card.cardUid.toLowerCase().includes(kw) ||
        card.displayName.toLowerCase().includes(kw) ||
        (card.employeeId ?? "").toLowerCase().includes(kw) ||
        (card.employeeName ?? "").toLowerCase().includes(kw)
      );
    });
  }, [cards, search, statusFilter]);

  return (
    <Card>
      <CardHeader
        title={`Card Registry PostgreSQL (${cards.length} kartu)`}
        description="Daftar resmi kartu NFC terdaftar, asosiasi pegawai (operations_employees), status kartu, dan sinkronisasi memori fisik."
        action={
          <Button
            variant="secondary"
            size="sm"
            onClick={onRefresh}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            Muat Ulang
          </Button>
        }
      />
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari UID, nama kartu, ID/nama pegawai..."
          />
          <select
            aria-label="Filter status kartu"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | NfcCardStatus)
            }
            className={`${controlBaseClass} min-h-10`}
          >
            <option value="all">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
            <option value="lost">Hilang</option>
            <option value="damaged">Rusak</option>
            <option value="revoked">Dicabut</option>
          </select>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[920px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                <th className="px-4 py-3">UID &amp; Nama Kartu</th>
                <th className="px-4 py-3">Pegawai Terasosiasi</th>
                <th className="px-4 py-3">Kategori &amp; Tipe</th>
                <th className="px-4 py-3">Memori Fisik</th>
                <th className="px-4 py-3">Registrasi</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <TableLoadingRow colSpan={7} />
              ) : filteredCards.length === 0 ? (
                <TableEmptyRow
                  colSpan={7}
                  title="Belum ada kartu NFC terdaftar di registry."
                  description="Pindai kartu dari Card Scanner atau daftarkan melalui Card Designer."
                />
              ) : (
                filteredCards.map((card) => {
                  const catMeta = nfcCardCategoryMeta[card.cardCategory];
                  const stMeta = nfcCardStatusMeta[card.status];
                  return (
                    <tr key={card.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {card.displayName}
                        </p>
                        <p className="font-mono text-xs text-slate-500">
                          {formatCardUidColon(card.cardUid)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        {card.employeeId ? (
                          <div>
                            <p className="font-medium text-slate-900">
                              {card.employeeName ?? card.employeeId}
                            </p>
                            <p className="text-xs text-slate-500">
                              {card.employeeId}
                              {card.employeeRole ? ` · ${card.employeeRole}` : ""}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Belum diasosiasikan
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={catMeta.tone}>{catMeta.label}</Badge>
                        <p className="mt-1 font-mono text-[11px] text-slate-500">
                          {card.cardType}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={card.physicalWriteSynced ? "success" : "warning"}
                          dot
                        >
                          {card.physicalWriteSynced
                            ? "Tersinkron ke Chip"
                            : "Registry Saja"}
                        </Badge>
                      </td>
                      <td className="tabular px-4 py-3 text-xs text-slate-600">
                        <p>
                          {new Intl.DateTimeFormat("id-ID", {
                            dateStyle: "short",
                            timeStyle: "short",
                          }).format(new Date(card.registeredAt))}
                        </p>
                        <p className="text-slate-400">Oleh: {card.registeredByLabel}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={stMeta.tone} dot>
                          {stMeta.label}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openEdit(card)}
                        >
                          <Pencil size={13} />
                          Ubah
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </CardContent>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Kelola Kartu — ${editing ? formatCardUidColon(editing.cardUid) : ""}`}
        subtitle="Perubahan asosiasi pegawai, status, dan metadata tercatat pada Activity History."
        size="md"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          {editError && <Alert tone="danger">{editError}</Alert>}

          <FieldLabel label="Nama Tampilan Kartu" required>
            <input
              type="text"
              required
              value={editDisplayName}
              onChange={(e) => setEditDisplayName(e.target.value)}
              className={`${controlBaseClass} min-h-11`}
            />
          </FieldLabel>

          <FieldLabel label="Asosiasi Pegawai">
            <select
              value={editEmployeeId}
              onChange={(e) => setEditEmployeeId(e.target.value)}
              className={`${controlBaseClass} min-h-11`}
            >
              <option value="">-- Lepas Asosiasi Pegawai --</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.id} — {emp.name} ({emp.role})
                </option>
              ))}
            </select>
          </FieldLabel>

          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Kategori Kartu" required>
              <select
                value={editCategory}
                onChange={(e) =>
                  setEditCategory(e.target.value as NfcCardCategory)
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

            <FieldLabel label="Status Kartu" required>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as NfcCardStatus)}
                className={`${controlBaseClass} min-h-11`}
              >
                <option value="active">Aktif</option>
                <option value="inactive">Nonaktif</option>
                <option value="lost">Hilang</option>
                <option value="damaged">Rusak</option>
                <option value="revoked">Dicabut</option>
              </select>
            </FieldLabel>
          </div>

          <FieldLabel label="Deskripsi Internal (Opsional)">
            <textarea
              rows={2}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              className={`${controlBaseClass} py-2`}
            />
          </FieldLabel>

          <FieldLabel label="Alasan Perubahan (Wajib untuk Audit)" required>
            <input
              type="text"
              required
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="Contoh: Kartu lama hilang, dinonaktifkan oleh HRD"
              className={`${controlBaseClass} min-h-11`}
            />
          </FieldLabel>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setEditing(null)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={saving}>
              {saving ? "Menyimpan..." : "Simpan Perubahan"}
            </Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
