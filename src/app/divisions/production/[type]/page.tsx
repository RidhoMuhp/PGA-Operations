"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowRight,
  Clock3,
  FilePlus2,
  History,
  UserCheck,
  Users,
} from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import ProductionQuickSwitcherBar, {
  normalizeSwitcherKeyFromProductionType,
} from "@/components/operations/ProductionQuickSwitcherBar";
import { Alert, buttonClasses, Card, PageHeader, StatCard } from "@/components/ui";
import {
  getLocalDateString,
  isTapiocaProductionTypeId,
  productionTypes,
} from "@/data/mockOperations";

export default function ProductionTypeWorkspacePage() {
  const { type: typeId } = useParams<{ type: string }>();
  const type = productionTypes.find((item) => item.id === typeId);
  const { data, ready } = useOperations();

  if (!type) {
    return (
      <Card className="p-8 text-center">
        <h2 className="text-base font-semibold text-slate-900">Tipe produksi tidak ditemukan</h2>
        <Link
          href="/divisions/production"
          className={`${buttonClasses({ variant: "secondary", size: "sm" })} mt-4`}
        >
          Kembali ke Produksi
        </Link>
      </Card>
    );
  }

  if (type.id === "maizena") {
    return (
      <Alert tone="warning" title="Form produksi Maizena terpisah sudah tidak digunakan">
        <p className="mt-1">
          Pencatatan produksi Maizena kini dilakukan melalui Produksi Maizena RK.
        </p>
        <Link
          href="/divisions/production/maizena-rk"
          className={`${buttonClasses({ variant: "primary", size: "sm" })} mt-3`}
        >
          Buka Produksi Maizena RK
        </Link>
      </Alert>
    );
  }

  const today = getLocalDateString();
  const isTapioca = isTapiocaProductionTypeId(type.id);
  const productionTypeIds = new Set(
    isTapioca
      ? productionTypes
          .filter((productionType) =>
            isTapiocaProductionTypeId(productionType.id),
          )
          .map((productionType) => productionType.id)
      : [type.id],
  );
  const attendance = data.attendance.filter(
    (record) =>
      record.productionTypeId !== undefined &&
      productionTypeIds.has(record.productionTypeId) &&
      record.workDate === today,
  );
  const scannedEmployees = new Set(attendance.map((record) => record.employeeId)).size;
  const reports = data.reports.filter(
    (report) =>
      report.productionTypeId !== undefined &&
      productionTypeIds.has(report.productionTypeId),
  );
  const pendingReports = reports.filter(
    (report) => report.status === "submitted" || report.status === "under_review",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace Produksi"
        title={isTapioca ? "Produksi Tepung Tapioka" : type.name}
        description={
          isTapioca
            ? "Kelola laporan harian gabungan untuk semua varian Tepung Tapioka. Absensi lini kini terpusat di Absensi Center."
            : `Kelola laporan harian dan riwayat produksi khusus untuk ${type.product}. Absensi lini kini terpusat di Absensi Center.`
        }
        backHref="/divisions/production"
        backLabel="Semua tipe produksi"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/attendance"
              className={buttonClasses({ variant: "secondary", size: "md" })}
            >
              <UserCheck size={16} /> Absensi Center
            </Link>
            <Link
              href={`/divisions/production/${type.id}/reports/new`}
              className={buttonClasses({ variant: "primary", size: "md" })}
            >
              <FilePlus2 size={16} /> Buat Laporan Harian
            </Link>
          </div>
        }
      />

      <ProductionQuickSwitcherBar
        activeKey={normalizeSwitcherKeyFromProductionType(type.id)}
        mode="workspace"
      />

      <div className="grid gap-3.5 sm:grid-cols-3">
        <StatCard
          label="Pegawai scan hari ini"
          value={ready ? scannedEmployees : "—"}
          icon={<Users size={18} />}
          tone="success"
          href="/attendance"
          note="Buka di Absensi Center"
        />
        <StatCard
          label="Laporan tercatat"
          value={ready ? reports.length : "—"}
          icon={<History size={18} />}
          tone="violet"
          href={`/divisions/production/${type.id}/reports`}
          note="Buka riwayat"
        />
        <StatCard
          label="Menunggu approval"
          value={ready ? pendingReports.length : "—"}
          icon={<Clock3 size={18} />}
          tone="warning"
          href="/approvals"
          note="Buka approval"
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Link
          href={`/divisions/production/${type.id}/reports/new`}
          className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-blue-300 hover:bg-blue-50/15"
        >
          <span className="grid h-10 w-10 place-items-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
            <FilePlus2 size={19} />
          </span>
          <h3 className="mt-4 text-[15px] font-semibold text-slate-900 group-hover:text-blue-700">
            Laporan Harian
          </h3>
          <p className="mt-1 flex-1 text-sm text-slate-500">
            Buat catatan harian produksi tanpa mencampur lini lainnya.
          </p>
          <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
            Buat laporan <ArrowRight size={14} />
          </p>
        </Link>

        <Link
          href={`/divisions/production/${type.id}/reports`}
          className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-violet-300 hover:bg-violet-50/15"
        >
          <span className="grid h-10 w-10 place-items-center rounded-lg border border-violet-100 bg-violet-50 text-violet-700">
            <History size={19} />
          </span>
          <h3 className="mt-4 text-[15px] font-semibold text-slate-900 group-hover:text-violet-700">
            Riwayat Laporan
          </h3>
          <p className="mt-1 flex-1 text-sm text-slate-500">
            {isTapioca
              ? "Cari dan tinjau laporan semua varian Tepung Tapioka."
              : `Cari dan tinjau laporan yang hanya terkait tipe ${type.product}.`}
          </p>
          <p className="tabular mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700">
            {ready ? reports.length : "—"} laporan · Buka riwayat <ArrowRight size={14} />
          </p>
        </Link>
      </div>

      <Alert tone="info">
        Seluruh absensi (Apel Pagi, pembagian lini produksi, perpindahan unit kerja, dan absen pulang 1×) kini terpusat di{" "}
        <Link href="/attendance" className="font-semibold underline">
          Absensi Center
        </Link>
        .
      </Alert>
    </div>
  );
}
