"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowRight,
  ClipboardList,
  Clock3,
  Factory,
  Users,
} from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import { buttonClasses, Card, PageHeader, StatCard } from "@/components/ui";
import { divisions, getLocalDateString } from "@/data/mockOperations";

export default function DivisionWorkspacePage() {
  const { division: divisionId } = useParams<{ division: string }>();
  const division = divisions.find((item) => item.id === divisionId);
  const { data, ready } = useOperations();

  if (!division || division.id === "production" || division.id === "cleaning") {
    return (
      <Card className="p-8 text-center">
        <p className="text-base font-semibold text-slate-900">
          Workspace divisi tidak ditemukan
        </p>
        <Link
          href="/dashboard"
          className={`${buttonClasses({ variant: "secondary", size: "sm" })} mt-4`}
        >
          Kembali ke dashboard
        </Link>
      </Card>
    );
  }

  const today = getLocalDateString();
  const todayAttendance = data.attendance.filter(
    (record) => record.divisionId === division.id && record.workDate === today,
  );
  const divisionReports = data.reports.filter(
    (report) => report.divisionId === division.id,
  );
  const pending = divisionReports.filter(
    (report) => report.status === "submitted" || report.status === "under_review",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace Divisi"
        title={division.name}
        description={division.description}
        backHref="/dashboard"
        backLabel="Kembali ke dashboard"
      />

      <div className="grid gap-3.5 sm:grid-cols-3">
        <StatCard
          label="Absensi hari ini"
          value={ready ? todayAttendance.length : "—"}
          icon={<Users size={18} />}
          tone="success"
        />
        <StatCard
          label="Laporan dikirim"
          value={
            ready
              ? divisionReports.filter((item) => item.status !== "draft").length
              : "—"
          }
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

      {division.id !== "operations" && (
        <Link
          href={`/divisions/${division.id}/attendance`}
          className="group flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-brand-300 hover:bg-brand-50/15"
        >
          <div className="flex items-center gap-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-emerald-100 bg-emerald-50 text-emerald-700">
              <Users size={20} />
            </span>
            <div>
              <h3 className="text-[15px] font-semibold text-slate-900 group-hover:text-brand-700">
                Absensi {division.name}
              </h3>
              <p className="mt-0.5 text-sm text-slate-500">
                Catat dan tinjau riwayat kehadiran untuk tanggal yang dipilih.
              </p>
            </div>
          </div>
          <ArrowRight
            size={18}
            className="shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700"
          />
        </Link>
      )}

      <Link
        href="/divisions/production"
        className="group flex items-center justify-between gap-4 rounded-xl border border-brand-200 bg-brand-50/40 p-5 shadow-xs transition-colors hover:border-brand-300 hover:bg-brand-50/70"
      >
        <div className="flex items-center gap-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-brand-200 bg-white text-brand-700">
            <Factory size={20} />
          </span>
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900 group-hover:text-brand-700">
              Laporan {division.name} kini terpusat di Produksi
            </h3>
            <p className="mt-0.5 text-sm text-slate-600">
              Buka Workspace Produksi untuk mengakses seluruh card laporan Produksi, Gudang, Operasional, dan Kebersihan.
            </p>
          </div>
        </div>
        <ArrowRight
          size={18}
          className="shrink-0 text-brand-600 transition-transform group-hover:translate-x-0.5"
        />
      </Link>
    </div>
  );
}
