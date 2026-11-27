"use client";

import { useParams } from "next/navigation";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Eye, Plus, Search } from "lucide-react";
import ReportStatusBadge from "@/components/reports/ReportStatusBadge";
import ReportDetail from "@/components/reports/ReportDetail";
import ProductionHandoverForm from "@/components/forms/ProductionHandoverForm";
import type { ProductionHandoverFormData } from "@/components/forms/ProductionHandoverForm";
import KanjiReworkHandoverForm from "@/components/forms/KanjiReworkHandoverForm";
import type { KanjiReworkHandoverFormData } from "@/components/forms/KanjiReworkHandoverForm";
import WasteMaterialForm from "@/components/forms/WasteMaterialForm";
import MachineUsageForm from "@/components/forms/MachineUsageForm";
import type { MachineUsageFormData } from "@/components/forms/MachineUsageForm";
import ProductionMaterialUsageForm from "@/components/forms/ProductionMaterialUsageForm";
import type { ProductionMaterialUsageFormData } from "@/components/forms/ProductionMaterialUsageForm";
import ProductionWeighingForm from "@/components/forms/ProductionWeighingForm";
import type { ProductionWeighingFormData } from "@/components/forms/ProductionWeighingForm";
import { useOperations } from "@/components/operations/OperationsProvider";
import { departmentName, divisions } from "@/data/mockOperations";
import type { OperationsReport } from "@/types/operations";
import type { MachineStockUsage } from "@/types/threadUsage";
import {
  wasteMaterialTypes,
  type WasteMaterialSubmission,
} from "@/types/wasteMaterial";

const reportCategories: Record<string, { title: string; divisionId: OperationsReport["divisionId"] }> = {
  "laporan-produksi-maizena": { title: "Laporan Produksi Maizena", divisionId: "production" },
  "laporan-produksi-maizena-rk": { title: "Laporan Produksi Maizena RK", divisionId: "production" },
  "laporan-produksi-sagu": { title: "Laporan Produksi Sagu", divisionId: "production" },
  "produksi-tapioka-1kg": { title: "Produksi Tapioka 1 kg", divisionId: "production" },
  "produksi-tapioka-200gr": { title: "Produksi Tapioka 200 gr", divisionId: "production" },
  "produksi-tapioka-500gr": { title: "Produksi Tapioka 500 gr", divisionId: "production" },
  "produksi-tapioka-2kg": { title: "Produksi Tapioka 2 kg", divisionId: "production" },
  "timbangan-hasil-produksi": { title: "Timbangan Hasil Produksi", divisionId: "production" },
  "pemakaian-bahan-baku-produksi": { title: "Pemakaian Bahan Baku Produksi", divisionId: "production" },
  "pemakaian-benang": { title: "Pemakaian Benang", divisionId: "warehouse" },
  "pemakaian-karung": { title: "Pemakaian Karung", divisionId: "warehouse" },
  "serah-terima-hasil-produksi": { title: "Serah Terima Hasil Produksi", divisionId: "warehouse" },
  "perbaikan-kanji": { title: "Serah Terima Kanji Perbaikan ke Gudang Barang Jadi", divisionId: "warehouse" },
  "laporan-plastik-kardus-bekas": { title: "Laporan Harian Plastik/Kardus Bekas", divisionId: "operations" },
  "laporan-staff-gudang": { title: "Laporan Staff Gudang", divisionId: "warehouse" },
  "laporan-penanggung-jawab": { title: "Laporan Penanggung Jawab", divisionId: "operations" },
  "laporan-petugas-kebersihan": { title: "Laporan Petugas Kebersihan", divisionId: "cleaning" },
};
const editableReportSlugs = [
  "pemakaian-benang",
  "pemakaian-karung",
  "pemakaian-bahan-baku-produksi",
  "timbangan-hasil-produksi",
  "serah-terima-hasil-produksi",
  "perbaikan-kanji",
  "laporan-plastik-kardus-bekas",
];

export default function ReportCategoryPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const category = reportCategories[slug];
  const {
    data,
    ready,
    saveReport,
    updateReport,
    deleteReport: removeReport,
    createWasteReport,
    updateWasteReport,
    deleteWasteReport: removeWasteReport,
  } = useOperations();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [date, setDate] = useState("");
  const [selected, setSelected] = useState<OperationsReport | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<OperationsReport | null>(null);
  const [notice, setNotice] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [itemType, setItemType] = useState("all");
  const editQueryHandled = useRef(false);

  useEffect(() => {
    if (!ready || editQueryHandled.current) return;

    const reportId = new URLSearchParams(window.location.search).get("edit");
    if (!reportId) {
      editQueryHandled.current = true;
      return;
    }

    editQueryHandled.current = true;
    const report = data.reports.find(
      (item) =>
        item.id === reportId &&
        item.reportTypeSlug === slug &&
        ["draft", "revision_requested"].includes(item.status),
    );
    if (report && editableReportSlugs.includes(slug)) {
      setEditing(report);
      setFormOpen(true);
    } else {
      setNotice("Laporan tidak ditemukan atau statusnya tidak dapat diedit.");
      setNoticeIsError(true);
    }
    router.replace(window.location.pathname);
  }, [data.reports, ready, router, slug]);

  if (!category) {
    return <p className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">Kategori laporan tidak ditemukan.</p>;
  }

  const division = divisions.find((item) => item.id === category.divisionId);
  const query = search.trim().toLocaleLowerCase();
  const rows = data.reports
    .filter((report) => report.reportTypeSlug === slug)
    .filter((report) => status === "all" || report.status === status)
    .filter((report) => !date || report.reportDate === date)
    .filter((report) =>
      itemType === "all" || report.materials?.some((item) => item.itemName === itemType),
    )
    .filter((report) =>
      !query ||
      report.reportName.toLocaleLowerCase().includes(query) ||
      report.reportNumber.toLocaleLowerCase().includes(query) ||
      report.submittedBy.toLocaleLowerCase().includes(query),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const saveThreadReport = async (formData: MachineUsageFormData) => {
    const reportData = {
      reportName: category.title,
      department: departmentName[category.divisionId],
      divisionId: category.divisionId,
      reportTypeSlug: slug,
      reportDate: formData.reportDate,
      submittedBy: formData.submittedBy,
      status: formData.status,
      machineUsage: formData.machineUsage,
    } satisfies Omit<OperationsReport, "id" | "reportNumber" | "createdAt">;
    if (editing) await updateReport(editing.id, reportData);
    else await saveReport(reportData);
    setNoticeIsError(false);
    setNotice(
      editing
        ? "Laporan pemakaian benang berhasil diperbarui."
        : formData.status === "draft"
          ? "Draft berhasil disimpan ke database."
          : "Laporan berhasil disubmit.",
    );
    setFormOpen(false);
    setEditing(null);
  };

  const saveBagReport = async (formData: MachineUsageFormData) => {
    const bagUsage: MachineStockUsage[] = formData.machineUsage.map(
      ({ machine, openingStock, added, used, remaining }) => ({
        machine,
        openingStock,
        added,
        used,
        remaining,
      }),
    );
    const reportData = {
      reportName: category.title,
      department: departmentName[category.divisionId],
      divisionId: category.divisionId,
      reportTypeSlug: slug,
      reportDate: formData.reportDate,
      submittedBy: formData.submittedBy,
      status: formData.status,
      bagUsage,
    } satisfies Omit<OperationsReport, "id" | "reportNumber" | "createdAt">;
    if (editing) await updateReport(editing.id, reportData);
    else await saveReport(reportData);
    setNoticeIsError(false);
    setNotice(
      editing
        ? "Laporan pemakaian karung berhasil diperbarui."
        : formData.status === "draft"
          ? "Draft berhasil disimpan ke database."
          : "Laporan berhasil disubmit.",
    );
    setFormOpen(false);
    setEditing(null);
  };

  const saveProductionHandover = async (formData: ProductionHandoverFormData) => {
    const reportData = {
      reportName: category.title,
      department: departmentName[category.divisionId],
      divisionId: category.divisionId,
      reportTypeSlug: slug,
      reportDate: formData.reportDate,
      submittedBy: formData.productionHandover.giver,
      status: formData.status,
      productionHandover: formData.productionHandover,
    } satisfies Omit<OperationsReport, "id" | "reportNumber" | "createdAt">;
    if (editing) await updateReport(editing.id, reportData);
    else await saveReport(reportData);
    setNoticeIsError(false);
    setNotice(
      editing
        ? "Laporan serah terima berhasil diperbarui."
        : formData.status === "draft"
          ? "Draft serah terima berhasil disimpan."
          : "Laporan serah terima berhasil disubmit.",
    );
    setFormOpen(false);
    setEditing(null);
  };

  const saveKanjiReworkHandover = async (formData: KanjiReworkHandoverFormData) => {
    const reportData = {
      reportName: category.title,
      department: departmentName[category.divisionId],
      divisionId: category.divisionId,
      reportTypeSlug: slug,
      reportDate: formData.reportDate,
      submittedBy: formData.kanjiReworkHandover.giver,
      status: formData.status,
      kanjiReworkHandover: formData.kanjiReworkHandover,
    } satisfies Omit<OperationsReport, "id" | "reportNumber" | "createdAt">;

    if (editing) {
      await updateReport(editing.id, reportData);
    } else {
      await saveReport(reportData);
    }

    setNoticeIsError(false);
    setNotice(
      editing
        ? formData.status === "draft"
          ? "Draft serah terima kanji perbaikan berhasil diperbarui."
          : "Laporan serah terima kanji perbaikan berhasil diperbarui dan dikirim."
        : formData.status === "draft"
          ? "Draft serah terima kanji perbaikan berhasil disimpan."
          : "Laporan serah terima kanji perbaikan berhasil dikirim.",
    );
    setFormOpen(false);
    setEditing(null);
  };

  const saveWasteReport = async (formData: WasteMaterialSubmission) => {
    if (editing) {
      await updateWasteReport(editing.id, formData);
    } else {
      await createWasteReport(formData);
    }
    setNoticeIsError(false);
    setNotice(
      editing
        ? formData.status === "draft"
          ? "Draft berhasil diperbarui di database."
          : "Laporan berhasil dikirim ulang."
        : formData.status === "draft"
          ? "Draft berhasil disimpan ke database."
          : "Laporan berhasil disubmit.",
    );
    setFormOpen(false);
    setEditing(null);
  };

  const saveProductionMaterialUsage = async (
    formData: ProductionMaterialUsageFormData,
    dailyReport?: OperationsReport,
  ) => {
    if (editing && dailyReport && editing.id !== dailyReport.id) {
      throw new Error("Tanggal tersebut sudah memiliki laporan pemakaian bahan baku.");
    }

    const reportData = {
      reportName: category.title,
      department: departmentName[category.divisionId],
      divisionId: category.divisionId,
      reportTypeSlug: slug,
      reportDate: formData.reportDate,
      submittedBy: formData.submittedBy,
      status: formData.status,
      productionMaterialUsage: formData.productionMaterialUsage,
    } satisfies Omit<OperationsReport, "id" | "reportNumber" | "createdAt">;
    const reportToUpdate = dailyReport ?? editing;
    if (reportToUpdate) {
      await updateReport(reportToUpdate.id, reportData);
    } else {
      await saveReport(reportData);
    }

    setNoticeIsError(false);
    setNotice(
      reportToUpdate
        ? formData.status === "draft"
          ? "Catatan pemakaian bahan baku berhasil diperbarui."
          : "Laporan pemakaian bahan baku berhasil dikirim ulang."
        : formData.status === "draft"
          ? "Draft pemakaian bahan baku berhasil disimpan."
          : "Laporan pemakaian bahan baku berhasil dikirim.",
    );
    setFormOpen(false);
    setEditing(null);
  };

  const saveProductionWeighing = async (
    formData: ProductionWeighingFormData,
    dailyReport?: OperationsReport,
  ) => {
    if (editing && dailyReport && editing.id !== dailyReport.id) {
      throw new Error("Tanggal tersebut sudah memiliki laporan timbangan produksi.");
    }

    const reportData = {
      reportName: category.title,
      department: departmentName[category.divisionId],
      divisionId: category.divisionId,
      reportTypeSlug: slug,
      reportDate: formData.reportDate,
      submittedBy: formData.submittedBy,
      status: formData.status,
      productionWeighing: formData.productionWeighing,
    } satisfies Omit<OperationsReport, "id" | "reportNumber" | "createdAt">;
    const reportToUpdate = dailyReport ?? editing;
    if (reportToUpdate) {
      await updateReport(reportToUpdate.id, reportData);
    } else {
      await saveReport(reportData);
    }

    setNoticeIsError(false);
    setNotice(
      reportToUpdate
        ? formData.status === "draft"
          ? "Laporan timbangan hasil produksi berhasil diperbarui."
          : "Laporan timbangan hasil produksi berhasil dikirim ulang."
        : formData.status === "draft"
          ? "Draft timbangan hasil produksi berhasil disimpan."
          : "Laporan timbangan hasil produksi berhasil dikirim.",
    );
    setFormOpen(false);
    setEditing(null);
  };

  if (formOpen && !ready) {
    return <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">Memuat data...</p>;
  }

  if (formOpen && slug === "pemakaian-benang") {
    return (
      <div>
        <button type="button" onClick={() => setFormOpen(false)} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
          <ArrowLeft size={15} /> Kembali ke daftar
        </button>
        <MachineUsageForm
          initialReport={editing ?? undefined}
          itemName="benang"
          unitLabel="roll/cone"
          showColors
          onSave={saveThreadReport}
        />
      </div>
    );
  }
  if (formOpen && slug === "pemakaian-karung") {
    return (
      <div>
        <button type="button" onClick={() => setFormOpen(false)} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
          <ArrowLeft size={15} /> Kembali ke daftar
        </button>
        <MachineUsageForm
          initialReport={editing ?? undefined}
          itemName="karung"
          unitLabel="karung"
          onSave={saveBagReport}
        />
      </div>
    );
  }
  if (formOpen && slug === "serah-terima-hasil-produksi") {
    return (
      <div>
        <button type="button" onClick={() => setFormOpen(false)} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
          <ArrowLeft size={15} /> Kembali ke daftar
        </button>
        <ProductionHandoverForm
          initialReport={editing ?? undefined}
          onSave={saveProductionHandover}
        />
      </div>
    );
  }
  if (formOpen && slug === "perbaikan-kanji") {
    return (
      <div>
        <button type="button" onClick={() => setFormOpen(false)} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
          <ArrowLeft size={15} /> Kembali ke daftar
        </button>
        <KanjiReworkHandoverForm
          initialReport={editing ?? undefined}
          onSave={saveKanjiReworkHandover}
        />
      </div>
    );
  }
  if (formOpen && slug === "laporan-plastik-kardus-bekas") {
    return (
      <div>
        <WasteMaterialForm
          initialReport={editing ?? undefined}
          onSuccess={saveWasteReport}
          onCancel={() => { setFormOpen(false); setEditing(null); }}
        />
      </div>
    );
  }
  if (formOpen && slug === "pemakaian-bahan-baku-produksi") {
    return (
      <ProductionMaterialUsageForm
        initialReport={editing ?? undefined}
        onSave={saveProductionMaterialUsage}
        onCancel={() => {
          setFormOpen(false);
          setEditing(null);
        }}
      />
    );
  }
  if (formOpen && slug === "timbangan-hasil-produksi") {
    return (
      <ProductionWeighingForm
        initialReport={editing ?? undefined}
        onSave={saveProductionWeighing}
        onCancel={() => {
          setFormOpen(false);
          setEditing(null);
        }}
      />
    );
  }

  const hasExistingForm =
    slug === "pemakaian-benang" ||
    slug === "pemakaian-karung" ||
    slug === "pemakaian-bahan-baku-produksi" ||
    slug === "timbangan-hasil-produksi" ||
    slug === "serah-terima-hasil-produksi" ||
    slug === "perbaikan-kanji" ||
    slug === "laporan-plastik-kardus-bekas";
  const selectedIsEditable =
    selected?.reportTypeSlug === slug &&
    ["draft", "revision_requested"].includes(selected.status) &&
    ((slug === "laporan-plastik-kardus-bekas" &&
      selected.id.startsWith("legacy-waste-")) ||
      ([
        "pemakaian-benang",
        "pemakaian-karung",
        "pemakaian-bahan-baku-produksi",
        "timbangan-hasil-produksi",
        "serah-terima-hasil-produksi",
        "perbaikan-kanji",
      ].includes(slug) &&
        !selected.id.startsWith("legacy-waste-")));

  return (
    <div className="space-y-5">
      <div>
        {division && (
          <Link href={division.href} className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-800">
            <ArrowLeft size={14} /> Kembali ke {division.name}
          </Link>
        )}
        <p className="text-sm font-semibold text-emerald-800">{division?.name} / Laporan</p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-slate-950">{category.title}</h2>
            <p className="mt-1 text-sm text-slate-500">Riwayat dan status laporan kategori ini.</p>
          </div>
          {hasExistingForm ? (
            <button type="button" onClick={() => { setEditing(null); setFormOpen(true); }} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800">
              <Plus size={17} /> Tambah laporan
            </button>
          ) : (
            <span className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
              Form khusus belum tersedia
            </span>
          )}
        </div>
      </div>
      {notice && (
        <div
          role={noticeIsError ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm ${
            noticeIsError
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-green-200 bg-green-50 text-green-900"
          }`}
        >
          {notice}
        </div>
      )}
      {!hasExistingForm && (
        <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          Kategori ini tetap tersedia di workspace. Form bisnis spesifik belum ditambahkan karena field yang dibutuhkan belum didefinisikan.
        </div>
      )}
      <div className={`grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 ${slug === "laporan-plastik-kardus-bekas" ? "md:grid-cols-[minmax(220px,1fr)_180px_190px_220px]" : "md:grid-cols-[minmax(220px,1fr)_180px_190px]"}`}>
        <div className="relative">
          <Search size={17} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari laporan, nomor, atau pegawai" className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm" />
        </div>
        <input type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-label="Filter tanggal" className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
        <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter status" className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm">
          <option value="all">Semua status</option>
          <option value="draft">Draft</option>
          <option value="submitted">Submitted</option>
          <option value="under_review">Under Review</option>
          <option value="revision_requested">Perlu Revisi</option>
          <option value="approved">Approved</option>
          <option value="collected">Collected</option>
        </select>
        {slug === "laporan-plastik-kardus-bekas" && (
          <select
            value={itemType}
            onChange={(event) => setItemType(event.target.value)}
            aria-label="Filter jenis barang"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
          >
            <option value="all">Semua jenis barang</option>
            {wasteMaterialTypes.map((material) => (
              <option key={material} value={material}>{material}</option>
            ))}
          </select>
        )}
      </div>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="font-bold text-slate-900">Daftar Laporan</h3>
          <p className="mt-1 text-xs text-slate-500">{ready ? `${rows.length} laporan sesuai filter` : "Memuat data..."}</p>
        </div>
        <div className="overflow-x-auto">
          <table className={`w-full ${slug === "laporan-plastik-kardus-bekas" ? "min-w-[820px]" : "min-w-[700px]"} text-left text-sm`}>
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr><th className="px-5 py-3">Nomor / laporan</th><th className="px-5 py-3">Pelapor</th><th className="px-5 py-3">Tanggal</th>{slug === "laporan-plastik-kardus-bekas" && <th className="px-5 py-3">Jenis barang</th>}<th className="px-5 py-3">Status</th><th className="px-5 py-3">Detail</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((report) => (
                <tr key={report.id}>
                  <td className="px-5 py-3.5"><p className="font-semibold text-slate-800">{report.reportName}</p><p className="mt-0.5 text-xs text-slate-400">{report.reportNumber}</p></td>
                  <td className="px-5 py-3.5 text-slate-600">{report.submittedBy}</td>
                  <td className="px-5 py-3.5 text-slate-600">{report.reportDate}</td>
                  {slug === "laporan-plastik-kardus-bekas" && (
                    <td className="px-5 py-3.5 text-slate-600">{report.materials?.length ?? 0} jenis</td>
                  )}
                  <td className="px-5 py-3.5"><ReportStatusBadge status={report.status} /></td>
                  <td className="px-5 py-3.5"><button type="button" onClick={() => setSelected(report)} aria-label={`Lihat ${report.reportName}`} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><Eye size={17} /></button></td>
                </tr>
              ))}
              {ready && !rows.length && <tr><td colSpan={slug === "laporan-plastik-kardus-bekas" ? 6 : 5} className="px-5 py-10 text-center text-sm text-slate-500">Belum ada laporan untuk kategori ini.</td></tr>}
              {!ready && <tr><td colSpan={slug === "laporan-plastik-kardus-bekas" ? 6 : 5} className="px-5 py-10 text-center text-sm text-slate-500">Memuat data...</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <ReportDetail
        report={selected}
        onClose={() => setSelected(null)}
        onEdit={
          selectedIsEditable
            ? () => {
                setEditing(selected);
                setSelected(null);
                setFormOpen(true);
              }
            : undefined
        }
        onDelete={
          selectedIsEditable
            ? async () => {
                if (selected.id.startsWith("legacy-waste-")) {
                  await removeWasteReport(selected.id);
                  setNoticeIsError(false);
                  setNotice("Laporan berhasil dihapus.");
                } else {
                  await removeReport(selected.id);
                  setNoticeIsError(false);
                  setNotice("Laporan berhasil dihapus.");
                }
                setSelected(null);
              }
            : undefined
        }
      />
    </div>
  );
}
