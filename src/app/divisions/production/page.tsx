"use client";

import Link from "next/link";
import { ArrowRight, ClipboardList, Clock3, FilePlus2, Scale, UserCheck, Users } from "lucide-react";
import ProductionTypeCard from "@/components/operations/ProductionTypeCard";
import { useOperations } from "@/components/operations/OperationsProvider";
import { PageHeader, StatCard } from "@/components/ui";
import {
  GENERAL_ATTENDANCE_TERMINAL_ID,
  getLocalDateString,
  isTapiocaProductionTypeId,
  productionCardTypes,
} from "@/data/mockOperations";

export default function ProductionWorkspacePage() {
  const { data, ready } = useOperations();
  const today = getLocalDateString();
  const todayGeneralAttendance = data.attendance.filter(
    (record) => record.divisionId === "operations" && record.workDate === today,
  );
  const todayAttendance = data.attendance.filter(
    (record) => record.divisionId === "production" && record.workDate === today,
  );
  const generalEmployeeIds = new Set(
    todayGeneralAttendance.map((record) => record.employeeId),
  );
  const assignedProductionIds = new Set(
    todayAttendance.map((record) => record.employeeId),
  );
  const generalAssignedCount = Array.from(generalEmployeeIds).filter((id) =>
    assignedProductionIds.has(id),
  ).length;
  const generalWaitingCount = Math.max(
    0,
    generalEmployeeIds.size - generalAssignedCount,
  );
  const submittedReports = data.reports.filter(
    (report) => report.divisionId === "production" && report.status !== "draft",
  );
  const pending = submittedReports.filter(
    (report) => report.status === "submitted" || report.status === "under_review",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace Divisi"
        title="Produksi"
        description="Pilih lini produksi untuk membuka terminal absensi, ringkasan harian, dan pencatatan laporan produksi."
        backHref="/dashboard"
        backLabel="Kembali ke dashboard"
      />

      <div className="grid gap-3.5 sm:grid-cols-3">
        <StatCard
          label="Absensi produksi hari ini"
          value={ready ? todayAttendance.length : "—"}
          icon={<Users size={18} />}
          tone="success"
        />
        <StatCard
          label="Laporan dikirim"
          value={ready ? submittedReports.length : "—"}
          icon={<ClipboardList size={18} />}
          tone="info"
        />
        <StatCard
          label="Menunggu approval"
          value={ready ? pending.length : "—"}
          icon={<Clock3 size={18} />}
          tone="warning"
          href="/approvals"
          note="Lihat antrean review"
        />
      </div>

      {/* Tahap 1: Absensi Awal Seluruh Pegawai sebelum pembagian lini produksi */}
      <Link
        href={`/terminals/${GENERAL_ATTENDANCE_TERMINAL_ID}`}
        className="group flex flex-col gap-4 rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50/90 via-white to-brand-50/50 p-5 shadow-xs transition-colors hover:border-emerald-400 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-3.5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-emerald-200 bg-white text-emerald-700 shadow-2xs">
            <UserCheck size={22} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                Tahap 1 · Sebelum 08:00 WIB
              </span>
              <span className="font-mono text-[11px] font-semibold text-slate-500">
                Kode: AWAL
              </span>
            </div>
            <h3 className="mt-1.5 text-base font-semibold text-slate-900 group-hover:text-emerald-800">
              Absensi Awal — Seluruh Pegawai (Apel Pagi)
            </h3>
            <p className="mt-0.5 text-sm text-slate-600">
              SPV mencatat kehadiran datang seluruh pegawai sebelum jam 08:00,
              kemudian pegawai dibagi dan scan masuk di masing-masing lini
              produksi.
            </p>
            {ready && (
              <p className="tabular mt-2 text-xs font-medium text-emerald-900">
                Hadir Absensi Awal:{" "}
                <strong>{generalEmployeeIds.size} pegawai</strong> · Sudah masuk
                lini: <strong>{generalAssignedCount}</strong> · Menunggu
                pembagian: <strong>{generalWaitingCount}</strong>
              </p>
            )}
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors group-hover:bg-emerald-800">
          Buka Absensi Awal
          <ArrowRight
            size={16}
            className="transition-transform group-hover:translate-x-0.5"
          />
        </span>
      </Link>

      <section className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Lini & Formulir Produksi</h3>
          <p className="text-xs text-slate-500">
            Varian Tapioka dikelola melalui satu workspace dan satu form laporan gabungan.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {productionCardTypes.map((type) => {
            const isTapioca = isTapiocaProductionTypeId(type.id);
            const matchesProductionType = (productionTypeId?: string) =>
              isTapioca
                ? isTapiocaProductionTypeId(productionTypeId)
                : productionTypeId === type.id;

            return (
              <ProductionTypeCard
                key={type.id}
                type={type}
                attendanceCount={
                  ready
                    ? new Set(
                        todayAttendance
                          .filter((record) =>
                            matchesProductionType(record.productionTypeId),
                          )
                          .map((record) => record.employeeId),
                      ).size
                    : "—"
                }
                reportCount={
                  ready
                    ? data.reports.filter((report) =>
                        matchesProductionType(report.productionTypeId),
                      ).length
                    : "—"
                }
              />
            );
          })}

          <Link
            href="/reports/pemakaian-bahan-baku-produksi"
            className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-blue-300 hover:bg-blue-50/15"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
                <FilePlus2 size={19} />
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                Form harian
              </span>
            </div>
            <h3 className="mt-4 text-[15px] font-semibold text-slate-900 group-hover:text-blue-700">
              Catatan Pemakaian Bahan Baku
            </h3>
            <p className="mt-1 flex-1 text-sm leading-5 text-slate-500">
              Catat stok awal, Palet 1–20, terpakai, dan sisa untuk mesin M1–M12.
            </p>
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs font-semibold text-blue-700">
              <span>Buka form harian</span>
              <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
            </div>
          </Link>

          <Link
            href="/reports/timbangan-hasil-produksi"
            className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-violet-300 hover:bg-violet-50/15"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-lg border border-violet-100 bg-violet-50 text-violet-700">
                <Scale size={19} />
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                Form harian
              </span>
            </div>
            <h3 className="mt-4 text-[15px] font-semibold text-slate-900 group-hover:text-violet-700">
              Timbangan Hasil Produksi
            </h3>
            <p className="mt-1 flex-1 text-sm leading-5 text-slate-500">
              Catat jumlah zak per palet untuk setiap varian produk produksi.
            </p>
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs font-semibold text-violet-700">
              <span>Buka form harian</span>
              <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
            </div>
          </Link>
        </div>
      </section>
    </div>
  );
}
