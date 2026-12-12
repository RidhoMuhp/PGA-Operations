"use client";

import Link from "next/link";
import { ArrowRight, ClipboardList, Clock3, FilePlus2, Scale, UserCheck, Users } from "lucide-react";
import ProductionTypeCard from "@/components/operations/ProductionTypeCard";
import { useOperations } from "@/components/operations/OperationsProvider";
import { buttonClasses, PageHeader, StatCard } from "@/components/ui";
import {
  getLocalDateString,
  isTapiocaProductionTypeId,
  productionCardTypes,
} from "@/data/mockOperations";

export default function ProductionWorkspacePage() {
  const { data, ready } = useOperations();
  const today = getLocalDateString();
  const todayAttendance = data.attendance.filter(
    (record) => record.divisionId === "production" && record.workDate === today,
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
        description="Pilih lini produksi untuk membuat dan meninjau laporan harian produksi. Seluruh absensi pegawai kini terpusat di Absensi Center."
        backHref="/dashboard"
        backLabel="Kembali ke dashboard"
        actions={
          <Link
            href="/attendance"
            className={buttonClasses({ variant: "secondary", size: "md" })}
          >
            <UserCheck size={16} /> Buka Absensi Center
          </Link>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-3">
        <StatCard
          label="Absensi produksi hari ini"
          value={ready ? todayAttendance.length : "—"}
          icon={<Users size={18} />}
          tone="success"
          href="/attendance"
          note="Kelola di Absensi Center"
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
