"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowRight,
  ClipboardList,
  Clock3,
  Users,
} from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import { buttonClasses, Card, PageHeader, StatCard } from "@/components/ui";
import { divisions, getLocalDateString } from "@/data/mockOperations";
import { DivisionId } from "@/types/operations";

const reportLinks: Record<
  Exclude<DivisionId, "production">,
  { label: string; slug: string; description: string }[]
> = {
  warehouse: [
    {
      label: "Pemakaian Benang",
      slug: "pemakaian-benang",
      description: "Catatan pemakaian benang per mesin.",
    },
    {
      label: "Pemakaian Karung",
      slug: "pemakaian-karung",
      description: "Riwayat pemakaian karung gudang.",
    },
    {
      label: "Serah Terima Hasil Produksi",
      slug: "serah-terima-hasil-produksi",
      description: "Laporan serah terima hasil produksi.",
    },
    {
      label: "Serah Terima Kanji Perbaikan",
      slug: "perbaikan-kanji",
      description: "Serah terima kanji perbaikan dari produksi ke gudang barang jadi.",
    },
  ],
  operations: [
    {
      label: "Plastik/Kardus Bekas",
      slug: "laporan-plastik-kardus-bekas",
      description: "Laporan material bekas operasional.",
    },
  ],
  cleaning: [
    {
      label: "Laporan Petugas Kebersihan",
      slug: "laporan-petugas-kebersihan",
      description: "Riwayat laporan petugas kebersihan.",
    },
  ],
};

export default function DivisionWorkspacePage() {
  const { division: divisionId } = useParams<{ division: string }>();
  const division = divisions.find((item) => item.id === divisionId);
  const { data, ready } = useOperations();

  if (!division || division.id === "production") {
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

      <section className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Laporan Divisi</h3>
          <p className="text-xs text-slate-500">
            Pilih jenis laporan yang tersedia untuk {division.name}.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {reportLinks[division.id].map((item) => {
            const count = divisionReports.filter(
              (report) => report.reportTypeSlug === item.slug,
            ).length;
            return (
              <Link
                key={item.slug}
                href={`/reports/${item.slug}`}
                className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-brand-300 hover:bg-brand-50/15"
              >
                <span className="grid h-10 w-10 place-items-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
                  <ClipboardList size={18} />
                </span>
                <h4 className="mt-4 text-[15px] font-semibold text-slate-900 group-hover:text-brand-700">
                  {item.label}
                </h4>
                <p className="mt-1 flex-1 text-sm text-slate-500">
                  {item.description}
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="tabular text-xs text-slate-500">
                    {ready ? count : "—"} laporan
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
                    Buka laporan <ArrowRight size={14} />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
