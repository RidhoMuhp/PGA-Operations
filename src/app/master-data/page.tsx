"use client";

import {
  BadgeCheck,
  Barcode,
  Check,
  Pencil,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import BarcodeGraphic from "@/components/operations/BarcodeGraphic";
import DownloadBarcodeButton from "@/components/operations/DownloadBarcodeButton";
import { useOperations } from "@/components/operations/OperationsProvider";
import { MASTER_DATA_ROLES } from "@/lib/authRoles";
import {
  Alert,
  Badge,
  Button,
  buttonClasses,
  Card,
  CardContent,
  CardHeader,
  controlBaseClass,
  controlCompactClass,
  FieldLabel,
  PageHeader,
  Pagination,
  SearchInput,
  StatCard,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import {
  employeeGenderOptions,
  employeePositionOptions,
  isEmployeeGender,
  type Employee,
  type EmployeeGender,
  type EmployeePosition,
} from "@/types/operations";

const PAGE_SIZE = 15;

function getPositionBadgeTone(role: string): "brand" | "info" | "warning" | "neutral" {
  const normalized = role.trim().toLocaleLowerCase();
  if (normalized.includes("teknisi")) return "info";
  if (normalized.includes("gudang") || normalized.includes("warehouse")) return "warning";
  if (normalized.includes("kebersihan") || normalized.includes("cleaning")) return "neutral";
  return "brand";
}

export default function MasterDataPage() {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [name, setName] = useState("");
  const [position, setPosition] = useState<EmployeePosition>("Staff Produksi");
  const [gender, setGender] = useState<EmployeeGender | "">("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");
  const [editingEmployeeId, setEditingEmployeeId] = useState<string | null>(null);
  const [editedName, setEditedName] = useState("");
  const [editedRole, setEditedRole] = useState("");
  const [editedGender, setEditedGender] = useState<EmployeeGender | "">("");
  const [savingEmployeeId, setSavingEmployeeId] = useState<string | null>(null);
  const [employeeError, setEmployeeError] = useState("");
  const [employeeNotice, setEmployeeNotice] = useState("");
  const { authenticated, role } = useAuthSession();
  const canDeleteEmployee = Boolean(
    authenticated && role && MASTER_DATA_ROLES.includes(role),
  );
  const isDeveloper = authenticated && role === "developer";
  const { data, ready, registerEmployee, updateEmployee, deleteEmployee } =
    useOperations();

  const attendanceCountByEmployee = useMemo(() => {
    const counts = new Map<string, number>();
    for (const record of data.attendance) {
      counts.set(record.employeeId, (counts.get(record.employeeId) ?? 0) + 1);
    }
    return counts;
  }, [data.attendance]);

  const employees = data.employees.filter((employee) =>
    `${employee.name} ${employee.id} ${employee.barcode} ${employee.role} ${employee.gender ?? ""}`
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()),
  );
  const totalPages = Math.max(1, Math.ceil(employees.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedEmployees = employees.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const testEmployee = data.employees.find((employee) => employee.isTestRecord);
  const saguTerminal = data.terminals.find(
    (terminal) => terminal.productionTypeId === "sagu",
  );

  const startEditingEmployee = (employee: Employee) => {
    setEditingEmployeeId(employee.id);
    setEditedName(employee.name);
    setEditedRole(employee.role);
    setEditedGender(employee.gender ?? "");
    setEmployeeError("");
    setEmployeeNotice("");
  };

  const saveEmployee = async (
    event: FormEvent<HTMLFormElement>,
    employee: Employee,
  ) => {
    event.preventDefault();
    setSavingEmployeeId(employee.id);
    setEmployeeError("");
    setEmployeeNotice("");
    try {
      await updateEmployee(
        employee.id,
        editedName,
        editedRole,
        editedGender || null,
      );
      setEditingEmployeeId(null);
      setEditedName("");
      setEditedRole("");
      setEditedGender("");
      setEmployeeNotice(`Data pegawai ${employee.id} berhasil diperbarui.`);
    } catch (error) {
      setEmployeeError(
        error instanceof Error
          ? error.message
          : "Perubahan pegawai gagal disimpan.",
      );
    } finally {
      setSavingEmployeeId(null);
    }
  };

  const removeEmployee = async (employee: Employee) => {
    if (!canDeleteEmployee) {
      setEmployeeError("Level akun Anda tidak memiliki izin untuk menghapus pegawai.");
      return;
    }

    const attendanceCount = attendanceCountByEmployee.get(employee.id) ?? 0;

    const confirmMessage =
      attendanceCount > 0
        ? `Hapus pegawai ${employee.name} (${employee.role}) beserta ${attendanceCount} riwayat absensinya? Tindakan ini tidak dapat dibatalkan.`
        : `Hapus pegawai ${employee.name} (${employee.role})? Tindakan ini tidak dapat dibatalkan.`;

    if (!window.confirm(confirmMessage)) {
      return;
    }

    setSavingEmployeeId(employee.id);
    setEmployeeError("");
    setEmployeeNotice("");
    try {
      const result = await deleteEmployee(employee.id);
      setEmployeeNotice(
        result.deletedAttendanceCount > 0
          ? `Pegawai ${employee.name} beserta ${result.deletedAttendanceCount} riwayat absensinya berhasil dihapus.`
          : `Pegawai ${employee.name} berhasil dihapus.`,
      );
    } catch (error) {
      setEmployeeError(
        error instanceof Error ? error.message : "Pegawai gagal dihapus.",
      );
    } finally {
      setSavingEmployeeId(null);
    }
  };

  const submitEmployee = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!gender) {
      setFormError("Jenis kelamin wajib dipilih.");
      return;
    }
    setSaving(true);
    setFormError("");
    setSuccess("");
    try {
      const employee = await registerEmployee(name, position, gender);
      setSuccess(
        `${employee.name} (${employee.role}${employee.gender ? ` · ${employee.gender}` : ""}) terdaftar dengan ID ${employee.id} dan barcode ${employee.barcode}.`,
      );
      setName("");
      setGender("");
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Pendaftaran pegawai gagal.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Data Referensi"
        title="Master Data Pegawai"
        description="Kelola daftar pegawai aktif dan unduh barcode Code 128 untuk kebutuhan terminal absensi."
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-1">
          <StatCard
            label="Total pegawai terdaftar"
            value={ready ? data.employees.length : "—"}
            note="Tersedia untuk absensi dan pelaporan"
            icon={<Users size={18} />}
            tone="brand"
          />
          <StatCard
            label="Format barcode absensi"
            value="Code 128"
            note="ID operasional internal (bukan verifikasi identitas)"
            icon={<Barcode size={18} />}
            tone="info"
          />
        </div>

        <Card>
          <CardHeader
            title="Registrasi Pegawai Baru"
            description="ID pegawai dan kode barcode Code 128 akan dibuat secara otomatis."
            icon={
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-brand-100 bg-brand-50 text-brand-700">
                <UserPlus size={18} />
              </span>
            }
          />
          <CardContent className="space-y-4">
            {formError && <Alert tone="danger">{formError}</Alert>}
            {success && <Alert tone="success">{success}</Alert>}
            <form
              onSubmit={submitEmployee}
              className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_180px_170px_auto] xl:items-end"
            >
              <FieldLabel label="Nama lengkap pegawai" required>
                <input
                  required
                  maxLength={100}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  disabled={saving}
                  placeholder="Contoh: Ahmad Santoso"
                  className={`${controlBaseClass} min-h-10`}
                />
              </FieldLabel>
              <FieldLabel label="Posisi" required>
                <select
                  required
                  value={position}
                  onChange={(event) => {
                    const selected = employeePositionOptions.find(
                      (option) => option === event.target.value,
                    );
                    if (selected) setPosition(selected);
                  }}
                  disabled={saving}
                  aria-label="Posisi pegawai"
                  className={`${controlBaseClass} min-h-10`}
                >
                  {employeePositionOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </FieldLabel>
              <FieldLabel label="Jenis kelamin" required>
                <select
                  required
                  value={gender}
                  onChange={(event) => {
                    const next = event.target.value;
                    setGender(isEmployeeGender(next) ? next : "");
                  }}
                  disabled={saving}
                  aria-label="Jenis kelamin pegawai"
                  className={`${controlBaseClass} min-h-10`}
                >
                  <option value="">Pilih jenis kelamin</option>
                  {employeeGenderOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </FieldLabel>
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={!ready || saving || !name.trim() || !gender}
              >
                {saving ? "Menyimpan..." : "Daftarkan Pegawai"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {isDeveloper && testEmployee && (
        <Card className="border-brand-200 bg-brand-50/35">
          <CardContent className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <Badge tone="brand">Data Uji Coba Barcode</Badge>
              <h3 className="mt-2 text-base font-semibold text-slate-900">
                {testEmployee.name}
              </h3>
              <p className="mt-0.5 font-mono text-xs text-slate-600">
                {testEmployee.id} · {testEmployee.barcode} · Code 128
              </p>
              <p className="mt-2 max-w-lg text-xs leading-5 text-slate-600">
                Untuk uji pemindaian dengan kamera HP, tampilkan PNG barcode pada perangkat lain atau cetak labelnya.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {saguTerminal && (
                  <Link
                    href={`/terminals/${encodeURIComponent(saguTerminal.id)}`}
                    className={buttonClasses({ variant: "primary", size: "sm" })}
                  >
                    Buka Terminal Sagu
                  </Link>
                )}
                <DownloadBarcodeButton
                  value={testEmployee.barcode}
                  fileName={`${testEmployee.id}-${testEmployee.barcode}`}
                />
              </div>
            </div>
            <div className="w-full max-w-xs shrink-0 rounded-xl border border-slate-200 bg-white p-3">
              <BarcodeGraphic value={testEmployee.barcode} />
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900">
              Daftar Pegawai
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {ready
                ? `${employees.length} pegawai ditemukan`
                : "Memuat data..."}
            </p>
          </div>
          <SearchInput
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Cari nama, ID, atau barcode..."
            aria-label="Cari pegawai"
            className="w-full sm:max-w-xs"
          />
        </div>

        {(employeeError || employeeNotice) && (
          <div className="space-y-2 border-b border-slate-100 p-4">
            {employeeError && <Alert tone="danger">{employeeError}</Alert>}
            {employeeNotice && <Alert tone="success">{employeeNotice}</Alert>}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Pegawai</th>
                <th className="px-4 py-3">Posisi</th>
                <th className="px-4 py-3">Jenis Kelamin</th>
                <th className="px-4 py-3">ID Pegawai</th>
                <th className="px-4 py-3">Barcode Code 128</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!ready ? (
                <TableLoadingRow colSpan={7} />
              ) : paginatedEmployees.length ? (
                paginatedEmployees.map((employee) => {
                  const attendanceCount =
                    attendanceCountByEmployee.get(employee.id) ?? 0;
                  const roleOptions = (
                    employeePositionOptions as readonly string[]
                  ).includes(editedRole)
                    ? employeePositionOptions
                    : [editedRole, ...employeePositionOptions];

                  return (
                  <tr
                    key={employee.id}
                    className="transition-colors hover:bg-slate-50/70"
                  >
                    <td className="px-5 py-3.5 font-medium text-slate-900">
                      {editingEmployeeId === employee.id ? (
                        <form
                          id={`edit-employee-${employee.id}`}
                          onSubmit={(event) => void saveEmployee(event, employee)}
                        >
                          <input
                            autoFocus
                            required
                            maxLength={100}
                            aria-label="Nama pegawai"
                            value={editedName}
                            onChange={(event) => setEditedName(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === "Escape" && savingEmployeeId !== employee.id) {
                                setEditingEmployeeId(null);
                                setEditedName("");
                                setEditedRole("");
                                setEditedGender("");
                              }
                            }}
                            disabled={savingEmployeeId === employee.id}
                            className={controlCompactClass}
                          />
                        </form>
                      ) : (
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{employee.name}</span>
                            {employee.isTestRecord && (
                              <Badge tone="warning">Uji Coba</Badge>
                            )}
                          </div>
                          {attendanceCount > 0 && (
                            <p className="mt-0.5 text-xs font-normal text-slate-500">
                              {attendanceCount} riwayat absensi
                            </p>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      {editingEmployeeId === employee.id ? (
                        <select
                          form={`edit-employee-${employee.id}`}
                          aria-label="Posisi pegawai"
                          value={editedRole}
                          onChange={(event) => setEditedRole(event.target.value)}
                          disabled={savingEmployeeId === employee.id}
                          className={controlCompactClass}
                        >
                          {roleOptions.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Badge tone={getPositionBadgeTone(employee.role)}>
                          {employee.role}
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      {editingEmployeeId === employee.id ? (
                        <select
                          form={`edit-employee-${employee.id}`}
                          aria-label="Jenis kelamin pegawai"
                          value={editedGender}
                          onChange={(event) => {
                            const next = event.target.value;
                            setEditedGender(isEmployeeGender(next) ? next : "");
                          }}
                          disabled={savingEmployeeId === employee.id}
                          className={controlCompactClass}
                        >
                          <option value="">Belum diisi</option>
                          {employeeGenderOptions.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      ) : employee.gender ? (
                        <Badge
                          tone={
                            employee.gender === "Laki-laki" ? "info" : "violet"
                          }
                        >
                          {employee.gender}
                        </Badge>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                      {employee.id}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="w-36 shrink-0 rounded-md border border-slate-100 bg-white p-1">
                          <BarcodeGraphic value={employee.barcode} compact />
                        </div>
                        <div className="space-y-1.5">
                          <span className="block font-mono text-xs text-slate-600">
                            {employee.barcode}
                          </span>
                          <DownloadBarcodeButton
                            compact
                            value={employee.barcode}
                            fileName={`${employee.id}-${employee.barcode}`}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge
                        tone={employee.isTestRecord ? "warning" : "success"}
                        dot
                      >
                        <BadgeCheck size={12} aria-hidden="true" />
                        {employee.isTestRecord ? "Data uji coba" : "Aktif"}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5">
                      {editingEmployeeId === employee.id ? (
                        <div
                          key="edit-actions"
                          className="flex items-center justify-end gap-1.5"
                        >
                          <Button
                            key="save-edit"
                            type="submit"
                            form={`edit-employee-${employee.id}`}
                            variant="success"
                            size="xs"
                            disabled={
                              savingEmployeeId === employee.id ||
                              !editedName.trim()
                            }
                            aria-label="Simpan perubahan nama"
                            title="Simpan"
                          >
                            <Check size={15} />
                          </Button>
                          <Button
                            key="cancel-edit"
                            type="button"
                            variant="secondary"
                            size="xs"
                            disabled={savingEmployeeId === employee.id}
                            onClick={() => {
                              setEditingEmployeeId(null);
                              setEditedName("");
                              setEditedRole("");
                              setEditedGender("");
                            }}
                            aria-label="Batalkan edit"
                            title="Batal"
                          >
                            <X size={15} />
                          </Button>
                        </div>
                      ) : (
                        <div
                          key="view-actions"
                          className="flex items-center justify-end gap-1.5"
                        >
                          <Button
                            key="start-edit"
                            type="button"
                            variant="secondary"
                            size="xs"
                            disabled={savingEmployeeId !== null}
                            onClick={(event) => {
                              event.preventDefault();
                              startEditingEmployee(employee);
                            }}
                            aria-label={`Edit ${employee.name}`}
                            title="Edit pegawai"
                          >
                            <Pencil size={14} />
                          </Button>
                          {canDeleteEmployee && (
                            <Button
                              key="delete-employee"
                              type="button"
                              variant="danger-outline"
                              size="xs"
                              disabled={savingEmployeeId !== null}
                              onClick={() => void removeEmployee(employee)}
                              aria-label={`Hapus ${employee.name}`}
                              title={
                                attendanceCount > 0
                                  ? `Hapus pegawai beserta ${attendanceCount} riwayat absensinya`
                                  : "Hapus pegawai"
                              }
                            >
                              <Trash2 size={14} />
                            </Button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                  );
                })
              ) : (
                <TableEmptyRow
                  colSpan={7}
                  title="Pegawai tidak ditemukan"
                  description="Coba kata kunci pencarian lain atau daftarkan pegawai baru."
                />
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={safePage}
          pageSize={PAGE_SIZE}
          totalItems={employees.length}
          onPageChange={setPage}
        />
      </Card>
    </div>
  );
}
