"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, Eye, Filter, Plus, Recycle, RotateCcw } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import ExportActionBar from "@/components/operations/ExportActionBar";
import ProductionQuickSwitcherBar, {
  normalizeSwitcherKeyFromSlug,
} from "@/components/operations/ProductionQuickSwitcherBar";
import ReportStatusBadge from "@/components/reports/ReportStatusBadge";
import ReportDetail from "@/components/reports/ReportDetail";
import { getReporterNameForRole } from "@/lib/authRoles";
import { resolveExportModuleFromSlug } from "@/lib/export/export-config";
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
import SiftingReportForm from "@/components/forms/SiftingReportForm";
import type { SiftingReportFormData } from "@/components/forms/SiftingReportForm";
import { useOperations } from "@/components/operations/OperationsProvider";
import {
  Alert,
  Button,
  Card,
  CardHeader,
  controlBaseClass,
  PageHeader,
  Pagination,
  SearchInput,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import { departmentName, divisions, getLocalDateString } from "@/data/mockOperations";
import type { OperationsReport } from "@/types/operations";
import type { MachineStockUsage } from "@/types/threadUsage";
import {
  wasteMaterialTypes,
  type WasteMaterialSubmission,
} from "@/types/wasteMaterial";

const reportCategories: Record<
  string,
  { title: string; divisionId: OperationsReport["divisionId"] }
> = {
  "laporan-produksi-maizena": {
    title: "Laporan Produksi Maizena",
    divisionId: "production",
  },
  "laporan-produksi-maizena-rk": {
    title: "Laporan Produksi Maizena RK",
    divisionId: "production",
  },
  "laporan-produksi-sagu": {
    title: "Laporan Produksi Sagu",
    divisionId: "production",
  },
  "produksi-tapioka-1kg": {
    title: "Produksi Tapioka 1 kg",
    divisionId: "production",
  },
  "produksi-tapioka-200gr": {
    title: "Produksi Tapioka 200 gr",
    divisionId: "production",
  },
  "produksi-tapioka-500gr": {
    title: "Produksi Tapioka 500 gr",
    divisionId: "production",
  },
  "produksi-tapioka-2kg": {
    title: "Produksi Tapioka 2 kg",
    divisionId: "production",
  },
  "timbangan-hasil-produksi": {
    title: "Timbangan Hasil Produksi",
    divisionId: "production",
  },
  "pemakaian-bahan-baku-produksi": {
    title: "Pemakaian Bahan Baku Produksi",
    divisionId: "production",
  },
  "laporan-ayakan": {
    title: "Laporan Ayakan",
    divisionId: "production",
  },
  "pemakaian-benang": { title: "Pemakaian Benang", divisionId: "warehouse" },
  "pemakaian-karung": { title: "Pemakaian Karung", divisionId: "warehouse" },
  "serah-terima-hasil-produksi": {
    title: "Serah Terima Hasil Produksi",
    divisionId: "warehouse",
  },
  "perbaikan-kanji": {
    title: "Serah Terima Kanji Perbaikan ke Gudang Barang Jadi",
    divisionId: "warehouse",
  },
  "laporan-plastik-kardus-bekas": {
    title: "Laporan Harian Plastik/Kardus Bekas",
    divisionId: "operations",
  },
  "laporan-staff-gudang": {
    title: "Laporan Staff Gudang",
    divisionId: "warehouse",
  },
  "laporan-penanggung-jawab": {
    title: "Laporan Penanggung Jawab",
    divisionId: "operations",
  },
};

const editableReportSlugs = [
  "pemakaian-benang",
  "pemakaian-karung",
  "pemakaian-bahan-baku-produksi",
  "timbangan-hasil-produksi",
  "laporan-ayakan",
  "serah-terima-hasil-produksi",
  "laporan-plastik-kardus-bekas",
];

/** Includes legacy slugs whose existing draft/revision reports can still be edited. */
const editableExistingReportSlugs = [
  ...editableReportSlugs,
  "perbaikan-kanji",
];

const PAGE_SIZE = 15;

export default function ReportCategoryView({
  mode = "list",
}: {
  /**
   * "production-form": dedicated create/edit form route under /divisions/production/forms/[slug]
   *   so users stay inside Produksi on open, refresh, cancel, and save.
   * "list": historical report listing under /reports/[slug] (read/filter/review existing reports).
   */
  mode?: "list" | "production-form";
}) {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();
  const isProductionFormMode = mode === "production-form";
  const { role } = useAuthSession();
  const accountReporter = getReporterNameForRole(role);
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
  const [itemType, setItemType] = useState("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<OperationsReport | null>(null);
  const [formOpen, setFormOpen] = useState(isProductionFormMode);
  const [editing, setEditing] = useState<OperationsReport | null>(null);
  const [notice, setNotice] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [siftingSaveNotice, setSiftingSaveNotice] = useState("");
  const [wasteSaveNotice, setWasteSaveNotice] = useState("");
  const [siftingFormSeq, setSiftingFormSeq] = useState(0);
  const [wasteFormSeq, setWasteFormSeq] = useState(0);
  const handledRouteKeyRef = useRef<string | null>(null);

  const isUnifiedSiftingWastePage =
    isProductionFormMode &&
    !editing &&
    (slug === "laporan-ayakan" || slug === "laporan-plastik-kardus-bekas");

  useEffect(() => {
    if (
      !ready ||
      !isUnifiedSiftingWastePage ||
      slug !== "laporan-plastik-kardus-bekas"
    ) {
      return;
    }
    const target = document.getElementById("section-plastik-kardus-bekas");
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [isUnifiedSiftingWastePage, ready, slug]);

  useEffect(() => {
    const routeKey = `${mode}:${slug}?${searchKey}`;
    if (!ready || handledRouteKeyRef.current === routeKey) return;

    const params = new URLSearchParams(searchKey);
    const reportId = params.get("edit");
    const openNew = params.get("new") === "1";

    handledRouteKeyRef.current = routeKey;

    if (isProductionFormMode) {
      if (reportId) {
        const report = data.reports.find(
          (item) =>
            item.id === reportId &&
            item.reportTypeSlug === slug &&
            ["draft", "revision_requested"].includes(item.status),
        );
        queueMicrotask(() => {
          if (report && editableExistingReportSlugs.includes(slug)) {
            setEditing(report);
            setFormOpen(true);
          } else {
            setEditing(null);
            setFormOpen(true);
            setNotice("Laporan tidak ditemukan atau statusnya tidak dapat diedit.");
            setNoticeIsError(true);
          }
        });
        return;
      }

      queueMicrotask(() => {
        setEditing(null);
        setSelected(null);
        setNotice("");
        setFormOpen(editableReportSlugs.includes(slug));
      });
      return;
    }

    // Legacy bookmark /reports/[slug]?new=1 -> stay inside Produksi form route
    if (openNew && editableReportSlugs.includes(slug)) {
      router.replace(`/divisions/production/forms/${slug}`);
      return;
    }

    if (!reportId) {
      queueMicrotask(() => {
        setEditing(null);
        setFormOpen(false);
        setSelected(null);
      });
      return;
    }

    const report = data.reports.find(
      (item) =>
        item.id === reportId &&
        item.reportTypeSlug === slug &&
        ["draft", "revision_requested"].includes(item.status),
    );
    queueMicrotask(() => {
      if (report && editableExistingReportSlugs.includes(slug)) {
        setEditing(report);
        setFormOpen(true);
      } else {
        setNotice("Laporan tidak ditemukan atau statusnya tidak dapat diedit.");
        setNoticeIsError(true);
        router.replace(window.location.pathname, { scroll: false });
      }
    });
  }, [data.reports, isProductionFormMode, mode, ready, router, searchKey, slug]);

  const finishFormAfterSave = (message: string) => {
    setNoticeIsError(false);
    setNotice(message);
    if (isProductionFormMode) {
      router.push("/divisions/production");
      return;
    }
    setFormOpen(false);
    setEditing(null);
    if (typeof window !== "undefined" && window.location.search) {
      router.replace(window.location.pathname, { scroll: false });
    }
  };

  if (!category) {
    return (
      <Card className="p-8 text-sm text-slate-600">
        Kategori laporan tidak ditemukan.
      </Card>
    );
  }

  const division = divisions.find((item) => item.id === category.divisionId);
  const query = search.trim().toLocaleLowerCase();
  const rows = data.reports
    .filter((report) => report.reportTypeSlug === slug)
    .filter((report) => status === "all" || report.status === status)
    .filter((report) => !date || report.reportDate === date)
    .filter(
      (report) =>
        itemType === "all" ||
        report.materials?.some((item) => item.itemName === itemType),
    )
    .filter(
      (report) =>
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
    finishFormAfterSave(
      editing
        ? "Laporan pemakaian benang berhasil diperbarui."
        : formData.status === "draft"
          ? "Draft berhasil disimpan."
          : "Laporan berhasil disubmit.",
    );
  };

  const saveBagReport = async (formData: MachineUsageFormData) => {
    const bagUsage: MachineStockUsage[] = formData.machineUsage.map(
      ({
        machine,
        variant,
        openingStock,
        added,
        used,
        remaining,
        shortage,
        surplus,
      }) => ({
        machine,
        ...(variant ? { variant } : {}),
        openingStock,
        added,
        used,
        remaining,
        ...(shortage !== undefined ? { shortage } : {}),
        ...(surplus !== undefined ? { surplus } : {}),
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
    finishFormAfterSave(
      editing
        ? "Laporan pemakaian karung berhasil diperbarui."
        : formData.status === "draft"
          ? "Draft berhasil disimpan."
          : "Laporan berhasil disubmit.",
    );
  };

  const saveProductionHandover = async (formData: ProductionHandoverFormData) => {
    const reportData = {
      reportName: category.title,
      department: departmentName[category.divisionId],
      divisionId: category.divisionId,
      reportTypeSlug: slug,
      reportDate: formData.reportDate,
      submittedBy: editing?.submittedBy ?? accountReporter,
      status: formData.status,
      productionHandover: formData.productionHandover,
    } satisfies Omit<OperationsReport, "id" | "reportNumber" | "createdAt">;
    if (editing) await updateReport(editing.id, reportData);
    else await saveReport(reportData);
    finishFormAfterSave(
      editing
        ? "Laporan serah terima berhasil diperbarui."
        : formData.status === "draft"
          ? "Draft serah terima berhasil disimpan."
          : "Laporan serah terima berhasil disubmit.",
    );
  };

  const saveKanjiReworkHandover = async (
    formData: KanjiReworkHandoverFormData,
  ) => {
    const reportData = {
      reportName: category.title,
      department: departmentName[category.divisionId],
      divisionId: category.divisionId,
      reportTypeSlug: slug,
      reportDate: formData.reportDate,
      submittedBy: editing?.submittedBy ?? accountReporter,
      status: formData.status,
      kanjiReworkHandover: formData.kanjiReworkHandover,
    } satisfies Omit<OperationsReport, "id" | "reportNumber" | "createdAt">;

    if (editing) {
      await updateReport(editing.id, reportData);
    } else {
      await saveReport(reportData);
    }

    finishFormAfterSave(
      editing
        ? formData.status === "draft"
          ? "Draft serah terima kanji perbaikan berhasil diperbarui."
          : "Laporan serah terima kanji perbaikan berhasil diperbarui dan dikirim."
        : formData.status === "draft"
          ? "Draft serah terima kanji perbaikan berhasil disimpan."
          : "Laporan serah terima kanji perbaikan berhasil dikirim.",
    );
  };

  const saveWasteReport = async (formData: WasteMaterialSubmission) => {
    if (editing) {
      await updateWasteReport(editing.id, formData);
    } else {
      await createWasteReport(formData);
    }
    const successMessage = editing
      ? formData.status === "draft"
        ? "Draft plastik / kardus bekas berhasil diperbarui."
        : "Laporan plastik / kardus bekas berhasil dikirim ulang."
      : formData.status === "draft"
        ? "Draft plastik / kardus bekas berhasil disimpan."
        : "Laporan plastik / kardus bekas berhasil disubmit.";
    if (isUnifiedSiftingWastePage) {
      setWasteSaveNotice(successMessage);
      setWasteFormSeq((seq) => seq + 1);
      return;
    }
    finishFormAfterSave(successMessage);
  };

  const saveProductionMaterialUsage = async (
    formData: ProductionMaterialUsageFormData,
    dailyReport?: OperationsReport,
  ) => {
    if (editing && dailyReport && editing.id !== dailyReport.id) {
      throw new Error(
        "Tanggal tersebut sudah memiliki laporan pemakaian bahan baku.",
      );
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

    finishFormAfterSave(
      reportToUpdate
        ? formData.status === "draft"
          ? "Catatan pemakaian bahan baku berhasil diperbarui."
          : "Laporan pemakaian bahan baku berhasil dikirim ulang."
        : formData.status === "draft"
          ? "Draft pemakaian bahan baku berhasil disimpan."
          : "Laporan pemakaian bahan baku berhasil dikirim.",
    );
  };

  const saveProductionWeighing = async (
    formData: ProductionWeighingFormData,
    dailyReport?: OperationsReport,
  ) => {
    if (editing && dailyReport && editing.id !== dailyReport.id) {
      throw new Error(
        "Tanggal tersebut sudah memiliki laporan timbangan produksi.",
      );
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

    finishFormAfterSave(
      reportToUpdate
        ? formData.status === "draft"
          ? "Laporan timbangan hasil produksi berhasil diperbarui."
          : "Laporan timbangan hasil produksi berhasil dikirim ulang."
        : formData.status === "draft"
          ? "Draft timbangan hasil produksi berhasil disimpan."
          : "Laporan timbangan hasil produksi berhasil dikirim.",
    );
  };

  const saveSiftingReport = async (formData: SiftingReportFormData) => {
    const reportData = {
      reportName: "Laporan Ayakan",
      department: departmentName.production,
      divisionId: "production" as const,
      reportTypeSlug: "laporan-ayakan",
      reportDate: formData.reportDate,
      submittedBy: accountReporter,
      status: formData.status,
      siftingReport: formData.siftingReport,
    } satisfies Omit<OperationsReport, "id" | "reportNumber" | "createdAt">;

    if (editing) {
      await updateReport(editing.id, reportData);
    } else {
      await saveReport(reportData);
    }

    const successMessage = editing
      ? formData.status === "draft"
        ? "Laporan ayakan berhasil diperbarui."
        : "Laporan ayakan berhasil dikirim ulang."
      : formData.status === "draft"
        ? "Draft laporan ayakan berhasil disimpan."
        : "Laporan ayakan berhasil dikirim.";
    if (isUnifiedSiftingWastePage) {
      setSiftingSaveNotice(successMessage);
      setSiftingFormSeq((seq) => seq + 1);
      return;
    }
    finishFormAfterSave(successMessage);
  };

  if ((formOpen || isProductionFormMode) && !ready) {
    return (
      <Card className="p-6 text-sm text-slate-500">Memuat data form...</Card>
    );
  }

  const handleCloseForm = () => {
    if (isProductionFormMode) {
      router.push("/divisions/production");
      return;
    }
    setFormOpen(false);
    setEditing(null);
    if (typeof window !== "undefined" && window.location.search) {
      router.replace(window.location.pathname, { scroll: false });
    }
  };

  const activeSwitcherKey = normalizeSwitcherKeyFromSlug(slug);

  const renderBackToListButton = () => (
    <div className="mb-4 space-y-3">
      <button
        type="button"
        onClick={handleCloseForm}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-brand-700"
      >
        <ArrowLeft size={14} />{" "}
        {isProductionFormMode
          ? "Kembali ke Produksi"
          : "Kembali ke daftar laporan"}
      </button>
      {!editing && activeSwitcherKey && (
        <ProductionQuickSwitcherBar activeKey={activeSwitcherKey} />
      )}
      {notice && (
        <Alert tone={noticeIsError ? "danger" : "success"}>{notice}</Alert>
      )}
    </div>
  );

  const shouldShowForm =
    formOpen ||
    (isProductionFormMode &&
      (editableReportSlugs.includes(slug) ||
        (Boolean(editing) && editableExistingReportSlugs.includes(slug))));

  const formInstanceKey = `${slug}:${editing?.id ?? "new"}`;

  if (shouldShowForm && slug === "pemakaian-benang") {
    return (
      <div>
        {renderBackToListButton()}
        <MachineUsageForm
          key={formInstanceKey}
          initialReport={editing ?? undefined}
          itemName="benang"
          unitLabel="roll/cone"
          showColors
          onSave={saveThreadReport}
        />
      </div>
    );
  }
  if (shouldShowForm && slug === "pemakaian-karung") {
    return (
      <div>
        {renderBackToListButton()}
        <MachineUsageForm
          key={formInstanceKey}
          initialReport={editing ?? undefined}
          itemName="karung"
          unitLabel="karung"
          onSave={saveBagReport}
        />
      </div>
    );
  }
  if (shouldShowForm && slug === "serah-terima-hasil-produksi") {
    return (
      <div>
        {renderBackToListButton()}
        <ProductionHandoverForm
          key={formInstanceKey}
          initialReport={editing ?? undefined}
          onSave={saveProductionHandover}
        />
      </div>
    );
  }
  if (isProductionFormMode && slug === "perbaikan-kanji" && !editing) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Alert
          tone="info"
          title="Laporan Kanji Perbaikan telah digabung ke Laporan Produksi Tapioka"
        >
          <p className="mt-1">
            Pengisian total hasil kanji perbaikan sekarang mengikuti varian produksi langsung di dalam form Laporan Produksi Tepung Tapioka.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                router.push("/divisions/production/tapioka-1kg/reports/new")
              }
            >
              Buka Laporan Produksi Tapioka
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => router.push("/reports/perbaikan-kanji")}
            >
              Lihat Riwayat Lama
            </Button>
          </div>
        </Alert>
      </div>
    );
  }

  if (shouldShowForm && slug === "perbaikan-kanji") {
    return (
      <div>
        {renderBackToListButton()}
        <KanjiReworkHandoverForm
          key={formInstanceKey}
          initialReport={editing ?? undefined}
          onSave={saveKanjiReworkHandover}
        />
      </div>
    );
  }
  if (isUnifiedSiftingWastePage) {
    const todayDate = getLocalDateString();
    const siftingTodayReports = data.reports.filter(
      (r) => r.reportTypeSlug === "laporan-ayakan" && r.reportDate === todayDate,
    );
    const wasteTodayReports = data.reports.filter(
      (r) =>
        r.reportTypeSlug === "laporan-plastik-kardus-bekas" &&
        r.reportDate === todayDate,
    );
    const siftingDoneToday = siftingTodayReports.some(
      (r) => r.status !== "draft" && r.status !== "revision_requested",
    );
    const siftingNeedsRevision = siftingTodayReports.some(
      (r) => r.status === "revision_requested",
    );
    const wasteDoneToday = wasteTodayReports.some(
      (r) => r.status !== "draft" && r.status !== "revision_requested",
    );
    const wasteNeedsRevision = wasteTodayReports.some(
      (r) => r.status === "revision_requested",
    );

    return (
      <div className="space-y-6">
        {renderBackToListButton()}

        {/* Quick Jump Header for the 2 Independent Forms */}
        <div className="mx-auto max-w-5xl rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Waste
              </h2>
              <p className="text-xs text-slate-500">
                Laporan Ayakan &amp; Plastik / Kardus Bekas — dua form terpisah dalam satu halaman dengan tombol Simpan Draft dan Submit masing-masing.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById("section-laporan-ayakan")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100"
              >
                <Filter size={13} aria-hidden="true" />
                <span>1. Laporan Ayakan</span>
                {siftingDoneToday && (
                  <CheckCircle2 size={13} className="text-emerald-600" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById("section-plastik-kardus-bekas")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100"
              >
                <Recycle size={13} aria-hidden="true" />
                <span>2. Plastik / Kardus Bekas</span>
                {wasteDoneToday && (
                  <CheckCircle2 size={13} className="text-emerald-600" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Form 1: Laporan Ayakan (Independent) */}
        <section id="section-laporan-ayakan" className="scroll-mt-4 space-y-3">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 border-b border-emerald-200 pb-2">
            <div className="flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
                <Filter size={15} aria-hidden="true" />
              </span>
              <h3 className="text-base font-semibold text-slate-900">
                1. Form Laporan Ayakan
              </h3>
            </div>
            <span className="text-xs text-slate-500">
              {siftingDoneToday
                ? "Sudah disubmit hari ini"
                : siftingNeedsRevision
                  ? "Perlu revisi hari ini"
                  : siftingTodayReports.length > 0
                    ? "Draft hari ini tersimpan"
                    : "Belum diisi hari ini"}
            </span>
          </div>
          {siftingSaveNotice && (
            <div className="mx-auto max-w-5xl">
              <Alert tone="success">{siftingSaveNotice}</Alert>
            </div>
          )}
          <SiftingReportForm
            key={`laporan-ayakan:unified:${siftingFormSeq}`}
            onSave={saveSiftingReport}
            onCancel={handleCloseForm}
          />
        </section>

        {/* Form 2: Plastik / Kardus Bekas (Independent) */}
        <section
          id="section-plastik-kardus-bekas"
          className="scroll-mt-4 space-y-3 border-t-2 border-dashed border-slate-200 pt-6"
        >
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 border-b border-amber-200 pb-2">
            <div className="flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-amber-50 text-amber-700">
                <Recycle size={15} aria-hidden="true" />
              </span>
              <h3 className="text-base font-semibold text-slate-900">
                2. Form Laporan Plastik / Kardus Bekas
              </h3>
            </div>
            <span className="text-xs text-slate-500">
              {wasteDoneToday
                ? "Sudah disubmit hari ini"
                : wasteNeedsRevision
                  ? "Perlu revisi hari ini"
                  : wasteTodayReports.length > 0
                    ? "Draft hari ini tersimpan"
                    : "Belum diisi hari ini"}
            </span>
          </div>
          {wasteSaveNotice && (
            <div className="mx-auto max-w-5xl">
              <Alert tone="success">{wasteSaveNotice}</Alert>
            </div>
          )}
          <WasteMaterialForm
            key={`laporan-plastik-kardus-bekas:unified:${wasteFormSeq}`}
            onSuccess={saveWasteReport}
            onCancel={handleCloseForm}
          />
        </section>
      </div>
    );
  }

  if (shouldShowForm && slug === "laporan-plastik-kardus-bekas") {
    return (
      <div className="space-y-4">
        {!editing && activeSwitcherKey && (
          <ProductionQuickSwitcherBar activeKey={activeSwitcherKey} />
        )}
        <WasteMaterialForm
          key={formInstanceKey}
          initialReport={editing ?? undefined}
          onSuccess={saveWasteReport}
          onCancel={handleCloseForm}
        />
      </div>
    );
  }
  if (shouldShowForm && slug === "pemakaian-bahan-baku-produksi") {
    return (
      <div className="space-y-4">
        {!editing && activeSwitcherKey && (
          <ProductionQuickSwitcherBar activeKey={activeSwitcherKey} />
        )}
        <ProductionMaterialUsageForm
          key={formInstanceKey}
          initialReport={editing ?? undefined}
          onSave={saveProductionMaterialUsage}
          onCancel={handleCloseForm}
        />
      </div>
    );
  }
  if (shouldShowForm && slug === "timbangan-hasil-produksi") {
    return (
      <div className="space-y-4">
        {!editing && activeSwitcherKey && (
          <ProductionQuickSwitcherBar activeKey={activeSwitcherKey} />
        )}
        <ProductionWeighingForm
          key={formInstanceKey}
          initialReport={editing ?? undefined}
          onSave={saveProductionWeighing}
          onCancel={handleCloseForm}
        />
      </div>
    );
  }
  if (shouldShowForm && slug === "laporan-ayakan") {
    return (
      <div>
        {renderBackToListButton()}
        <SiftingReportForm
          key={formInstanceKey}
          initialReport={editing ?? undefined}
          onSave={saveSiftingReport}
          onCancel={handleCloseForm}
        />
      </div>
    );
  }

  const hasExistingForm = editableReportSlugs.includes(slug);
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
        "laporan-ayakan",
        "serah-terima-hasil-produksi",
        "perbaikan-kanji",
      ].includes(slug) &&
        !selected.id.startsWith("legacy-waste-")));

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = rows.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );
  const hasFilters =
    search.trim() !== "" ||
    date !== "" ||
    status !== "all" ||
    itemType !== "all";

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`${division?.name ?? "Divisi"} · Riwayat Laporan`}
        title={category.title}
        description="Riwayat, pencarian, dan status persetujuan laporan yang sudah dibuat untuk kategori ini."
        backHref="/reports"
        backLabel="Kembali ke Semua Laporan"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExportActionBar
              module={resolveExportModuleFromSlug(slug)}
              filters={{
                date,
                status,
                search,
                itemType,
                slug,
              }}
            />
            {hasExistingForm ? (
              <Button
                variant="primary"
                size="md"
                onClick={() => {
                  router.push(`/divisions/production/forms/${slug}`);
                }}
              >
                <Plus size={16} /> Buat di Produksi
              </Button>
            ) : (
              <span className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
                Form khusus belum tersedia
              </span>
            )}
          </div>
        }
      />

      {notice && (
        <Alert tone={noticeIsError ? "danger" : "success"}>{notice}</Alert>
      )}

      {!hasExistingForm && (
        <Alert tone="info">
          Kategori ini tetap tersedia di workspace. Form bisnis spesifik belum ditambahkan karena field yang dibutuhkan belum didefinisikan.
        </Alert>
      )}

      <Card>
        <div className="border-b border-slate-100 p-4">
          <div
            className={`grid gap-3 ${
              slug === "laporan-plastik-kardus-bekas"
                ? "md:grid-cols-[minmax(200px,1fr)_165px_175px_200px_auto]"
                : "md:grid-cols-[minmax(220px,1fr)_180px_190px_auto]"
            }`}
          >
            <SearchInput
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Cari laporan, nomor, atau pelapor..."
              aria-label="Cari laporan kategori"
            />
            <input
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                setPage(1);
              }}
              aria-label="Filter tanggal"
              className={`${controlBaseClass} min-h-10`}
            />
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              aria-label="Filter status"
              className={`${controlBaseClass} min-h-10`}
            >
              <option value="all">Semua status</option>
              <option value="draft">Draft</option>
              <option value="submitted">Disubmit</option>
              <option value="under_review">Dalam Tinjauan</option>
              <option value="revision_requested">Perlu Revisi</option>
              <option value="approved">Disetujui</option>
              <option value="collected">Diterima</option>
            </select>
            {slug === "laporan-plastik-kardus-bekas" && (
              <select
                value={itemType}
                onChange={(event) => {
                  setItemType(event.target.value);
                  setPage(1);
                }}
                aria-label="Filter jenis barang"
                className={`${controlBaseClass} min-h-10`}
              >
                <option value="all">Semua jenis barang</option>
                {wasteMaterialTypes.map((material) => (
                  <option key={material} value={material}>
                    {material}
                  </option>
                ))}
              </select>
            )}
            {hasFilters && (
              <Button
                variant="ghost"
                size="md"
                onClick={() => {
                  setSearch("");
                  setDate("");
                  setStatus("all");
                  setItemType("all");
                  setPage(1);
                }}
              >
                <RotateCcw size={14} /> Reset
              </Button>
            )}
          </div>
        </div>

        <CardHeader
          title="Daftar Laporan"
          description={
            ready ? `${rows.length} laporan sesuai filter` : "Memuat data..."
          }
          className="py-3.5"
        />

        <div className="overflow-x-auto">
          <table
            className={`w-full ${
              slug === "laporan-plastik-kardus-bekas"
                ? "min-w-[800px]"
                : "min-w-[700px]"
            } text-left text-sm`}
          >
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Nomor / laporan</th>
                <th className="px-4 py-3">Pelapor</th>
                <th className="px-4 py-3">Tanggal</th>
                {slug === "laporan-plastik-kardus-bekas" && (
                  <th className="px-4 py-3">Jenis barang</th>
                )}
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!ready ? (
                <TableLoadingRow
                  colSpan={slug === "laporan-plastik-kardus-bekas" ? 6 : 5}
                />
              ) : paginatedRows.length ? (
                paginatedRows.map((report) => (
                  <tr
                    key={report.id}
                    className="transition-colors hover:bg-slate-50/80"
                  >
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => setSelected(report)}
                        className="text-left font-medium text-slate-900 transition-colors hover:text-brand-700"
                      >
                        {report.reportName}
                      </button>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {report.reportNumber}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {report.submittedBy}
                    </td>
                    <td className="tabular px-4 py-3.5 text-slate-600">
                      {report.reportDate}
                    </td>
                    {slug === "laporan-plastik-kardus-bekas" && (
                      <td className="tabular px-4 py-3.5 text-slate-600">
                        {report.materials?.length ?? 0} jenis
                      </td>
                    )}
                    <td className="px-4 py-3.5">
                      <ReportStatusBadge
                        status={report.status}
                        approvals={report.approvals}
                      />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelected(report)}
                        aria-label={`Lihat ${report.reportName}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Eye size={16} />
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <TableEmptyRow
                  colSpan={slug === "laporan-plastik-kardus-bekas" ? 6 : 5}
                  title="Belum ada laporan untuk kategori ini"
                  description={
                    hasFilters
                      ? "Ubah atau reset filter untuk melihat laporan lain."
                      : "Buat laporan baru dari halaman Produksi."
                  }
                />
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={safePage}
          pageSize={PAGE_SIZE}
          totalItems={rows.length}
          onPageChange={setPage}
        />
      </Card>

      <ReportDetail
        report={selected}
        onClose={() => setSelected(null)}
        onEdit={
          selectedIsEditable
            ? () => {
                setEditing(selected);
                setSelected(null);
                setFormOpen(true);
                router.replace(
                  `${window.location.pathname}?edit=${encodeURIComponent(selected.id)}`,
                  { scroll: false },
                );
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
