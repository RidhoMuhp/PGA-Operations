"use client";

import { useState } from "react";
import { FileSpreadsheet, Loader2, Pencil, Trash2 } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import { Report } from "@/types/report";
import { ThreadUsageReport } from "@/types/threadUsage";
import type { MachineStockUsage } from "@/types/threadUsage";
import { WasteMaterialReport } from "@/types/wasteMaterial";
import type { ProductionHandover } from "@/types/productionHandover";
import type { KanjiReworkHandover } from "@/types/kanjiReworkHandover";
import type { SiftingReport } from "@/types/siftingReport";
import type { OperationsReport } from "@/types/operations";
import { tapiocaStaffTaskOptions } from "@/types/tapiocaProduction";
import {
  productionMaterialTypes,
  productionMaterialVariantOptions,
  type ProductionMaterialType,
} from "@/types/productionMaterialUsage";
import {
  parseKanjiReworkHandover,
  parseProductionHandover,
  parseSiftingReport,
} from "@/lib/operationsValidation";
import { Alert, Button, Modal, type ModalSize } from "@/components/ui";
import ReportStatusBadge from "./ReportStatusBadge";

type BagUsageReport = Report & { bagUsage: MachineStockUsage[] };
type ProductionHandoverRecord = Report & {
  productionHandover: ProductionHandover;
};
type KanjiReworkHandoverRecord = Report & {
  kanjiReworkHandover: KanjiReworkHandover;
};
type SiftingReportRecord = Report & {
  siftingReport: SiftingReport;
};
type ReportDetailData =
  | Report
  | ThreadUsageReport
  | WasteMaterialReport
  | OperationsReport;

function hasBagUsage(report: ReportDetailData): report is BagUsageReport {
  return "bagUsage" in report && Array.isArray(report.bagUsage);
}

function hasProductionHandover(
  report: ReportDetailData,
): report is ProductionHandoverRecord {
  return (
    "productionHandover" in report &&
    parseProductionHandover(report.productionHandover) !== null
  );
}

function hasKanjiReworkHandover(
  report: ReportDetailData,
): report is KanjiReworkHandoverRecord {
  return (
    "kanjiReworkHandover" in report &&
    parseKanjiReworkHandover(report.kanjiReworkHandover) !== null
  );
}

function hasSiftingReport(
  report: ReportDetailData,
): report is SiftingReportRecord {
  return (
    "siftingReport" in report &&
    parseSiftingReport(report.siftingReport) !== null
  );
}

export default function ReportDetail({
  report,
  onClose,
  onEdit,
  onDelete,
}: {
  report: ReportDetailData | null;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => Promise<void>;
}) {
  const { authenticated, role } = useAuthSession();
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  if (!report) return null;

  const canExportDetail = Boolean(authenticated && role);

  const exportDetailExcel = async () => {
    if (!canExportDetail || exporting) return;
    setExporting(true);
    setExportError("");
    try {
      const url = `/api/operations/export?module=all-reports&format=xlsx&reportId=${encodeURIComponent(report.id)}`;
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) {
        let message = "Gagal mengekspor detail laporan ke Excel.";
        try {
          const data: unknown = await response.json();
          if (
            typeof data === "object" &&
            data !== null &&
            "error" in data &&
            typeof data.error === "string"
          ) {
            message = data.error;
          }
        } catch {
          // ignore JSON parse error
        }
        throw new Error(message);
      }

      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition");
      const filenameMatch = disposition
        ? /filename="?([^";]+)"?/i.exec(disposition)
        : null;
      const safeReportNumber = report.reportNumber.replace(/[^a-zA-Z0-9-_]/g, "-");
      const filename =
        filenameMatch?.[1] || `pga-detail-${safeReportNumber}.xlsx`;

      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(objectUrl);
    } catch (error) {
      setExportError(
        error instanceof Error
          ? error.message
          : "Gagal mengekspor detail laporan ke Excel.",
      );
    } finally {
      setExporting(false);
    }
  };

  const productionTypeId =
    "productionTypeId" in report && typeof report.productionTypeId === "string"
      ? report.productionTypeId
      : undefined;
  const machineUsage = "machineUsage" in report ? report.machineUsage : undefined;
  const bagUsage = hasBagUsage(report) ? report.bagUsage : undefined;
  const maizenaProduction =
    "maizenaProduction" in report ? report.maizenaProduction : undefined;
  const saguProduction =
    "saguProduction" in report ? report.saguProduction : undefined;
  const cinnamonProduction =
    "cinnamonProduction" in report ? report.cinnamonProduction : undefined;
  const tapiocaProduction =
    "tapiocaProduction" in report ? report.tapiocaProduction : undefined;
  const productionMaterialUsage =
    "productionMaterialUsage" in report
      ? report.productionMaterialUsage
      : undefined;
  const productionWeighing =
    "productionWeighing" in report ? report.productionWeighing : undefined;
  const productionHandover = hasProductionHandover(report)
    ? report.productionHandover
    : undefined;
  const kanjiReworkHandover = hasKanjiReworkHandover(report)
    ? report.kanjiReworkHandover
    : undefined;
  const siftingReport = hasSiftingReport(report)
    ? report.siftingReport
    : undefined;

  const modalSize: ModalSize =
    productionMaterialUsage || productionHandover
      ? "2xl"
      : machineUsage ||
          bagUsage ||
          maizenaProduction ||
          saguProduction ||
          cinnamonProduction ||
          tapiocaProduction ||
          kanjiReworkHandover ||
          productionWeighing ||
          siftingReport
        ? "xl"
        : "lg";

  const threadTotals = machineUsage?.reduce(
    (totals, machine) => ({
      openingStock: totals.openingStock + machine.openingStock,
      added: totals.added + machine.added,
      used: totals.used + machine.used,
      remaining: totals.remaining + machine.remaining,
      shortage: totals.shortage + (machine.shortage ?? 0),
      surplus: totals.surplus + (machine.surplus ?? 0),
    }),
    { openingStock: 0, added: 0, used: 0, remaining: 0, shortage: 0, surplus: 0 },
  );

  const bagTotals = bagUsage?.reduce(
    (totals, machine) => ({
      openingStock: totals.openingStock + machine.openingStock,
      added: totals.added + machine.added,
      used: totals.used + machine.used,
      remaining: totals.remaining + machine.remaining,
      shortage: totals.shortage + (machine.shortage ?? 0),
      surplus: totals.surplus + (machine.surplus ?? 0),
    }),
    { openingStock: 0, added: 0, used: 0, remaining: 0, shortage: 0, surplus: 0 },
  );

  const deleteReport = async () => {
    if (
      !onDelete ||
      deleting ||
      !window.confirm(
        "Pindahkan laporan ini ke Vault? Laporan dapat dipulihkan selama 30 hari.",
      )
    ) {
      return;
    }

    setDeleting(true);
    setDeleteError("");
    try {
      await onDelete();
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : "Laporan gagal dihapus. Silakan coba kembali.",
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      open={Boolean(report)}
      onClose={onClose}
      title={report.reportName}
      subtitle={`${report.reportNumber} · ${report.department}`}
      size={modalSize}
      headerExtra={<ReportStatusBadge status={report.status} />}
      closeLabel="Tutup detail laporan"
      footer={
        <div className="space-y-3">
          {deleteError && <Alert tone="danger">{deleteError}</Alert>}
          {exportError && <Alert tone="danger">{exportError}</Alert>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              {canExportDetail && (
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => void exportDetailExcel()}
                  disabled={exporting || deleting}
                >
                  {exporting ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <FileSpreadsheet size={15} className="text-emerald-700" />
                  )}
                  {exporting ? "Mengekspor Excel..." : "Export Excel"}
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button variant="secondary" size="md" onClick={onClose} disabled={deleting}>
                Tutup
              </Button>
              {onDelete && (
                <Button
                  variant="danger-outline"
                  size="md"
                  onClick={() => void deleteReport()}
                  disabled={deleting}
                >
                  <Trash2 size={15} />
                  {deleting ? "Menghapus..." : "Hapus Laporan"}
                </Button>
              )}
              {onEdit && (
                <Button variant="primary" size="md" onClick={onEdit} disabled={deleting}>
                  <Pencil size={15} />
                  Edit Laporan
                </Button>
              )}
            </div>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Report Metadata */}
        <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs font-medium text-slate-500">Nomor Laporan</dt>
            <dd className="mt-1 font-mono text-xs font-semibold text-slate-900">
              {report.reportNumber}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Departemen</dt>
            <dd className="mt-1 font-medium text-slate-900">{report.department}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Dibuat oleh</dt>
            <dd className="mt-1 font-medium text-slate-900">{report.submittedBy}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Tanggal Laporan</dt>
            <dd className="tabular mt-1 font-medium text-slate-900">
              {report.reportDate}
            </dd>
          </div>
          {productionTypeId && (
            <div className="sm:col-span-2 lg:col-span-4">
              <dt className="text-xs font-medium text-slate-500">Lini Produksi</dt>
              <dd className="mt-1 font-medium capitalize text-brand-700">
                {tapiocaProduction
                  ? "Tepung Tapioka"
                  : productionTypeId.replaceAll("-", " ")}
              </dd>
            </div>
          )}
        </dl>

        {report.notes && (
          <Alert
            tone={report.status === "revision_requested" ? "danger" : "warning"}
            title={
              report.status === "revision_requested"
                ? "Catatan Revisi Penanggung Jawab"
                : "Catatan Laporan"
            }
          >
            {report.notes}
          </Alert>
        )}

        {/* Production Handover */}
        {productionHandover && (
          <section className="space-y-3">
            {!productionHandover.recordings && (
              <dl className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Nama pemberi</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {productionHandover.giver}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Nama penerima</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {productionHandover.receiver}
                  </dd>
                </div>
              </dl>
            )}
            <h3 className="text-sm font-semibold text-slate-900">
              Rincian Hasil Produksi
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5 text-left font-semibold">
                      Jenis produk
                    </th>
                    {Array.from(
                      { length: productionHandover.quantityColumnCount },
                      (_, index) => {
                        const recording = productionHandover.recordings?.[index];
                        return (
                          <th
                            key={index}
                            className="min-w-36 px-3.5 py-2.5 text-left align-top"
                          >
                            <div className="space-y-0.5">
                              <p className="tabular text-right font-semibold text-slate-800">
                                {recording?.time
                                  ? `Jam ${recording.time}`
                                  : `Pencatatan ${index + 1}`}
                              </p>
                              <p className="font-normal text-slate-500">
                                Pemberi:{" "}
                                {recording?.giver ||
                                  (productionHandover.recordings
                                    ? "—"
                                    : productionHandover.giver)}
                              </p>
                              <p className="font-normal text-slate-500">
                                Penerima:{" "}
                                {recording?.receiver ||
                                  (productionHandover.recordings
                                    ? "—"
                                    : productionHandover.receiver)}
                              </p>
                              <p className="text-right text-[11px] font-medium uppercase tracking-wide text-slate-500">
                                Qty
                              </p>
                            </div>
                          </th>
                        );
                      },
                    )}
                    <th className="px-3.5 py-2.5 text-left font-semibold">
                      Keterangan
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {productionHandover.items.map((item) => (
                    <tr key={item.productType} className="hover:bg-slate-50/70">
                      <td className="px-3.5 py-2.5 font-medium text-slate-800">
                        {item.productType}
                      </td>
                      {item.quantities.map((quantity, index) => (
                        <td
                          key={index}
                          className="tabular px-3.5 py-2.5 text-right text-slate-700"
                        >
                          {quantity?.toLocaleString("id-ID") ?? "—"}
                        </td>
                      ))}
                      <td className="px-3.5 py-2.5 text-slate-600">
                        {item.notes || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Kanji Rework Handover */}
        {kanjiReworkHandover && (
          <section className="space-y-3">
            <dl className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-slate-500">Diserahkan oleh Produksi</dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {kanjiReworkHandover.giver}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">
                  Diterima oleh Gudang Barang Jadi
                </dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {kanjiReworkHandover.receiver}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Konfirmasi penerimaan</dt>
                <dd
                  className={`mt-1 font-semibold ${
                    kanjiReworkHandover.receiverConfirmed
                      ? "text-emerald-700"
                      : "text-amber-700"
                  }`}
                >
                  {kanjiReworkHandover.receiverConfirmed
                    ? "Sudah dikonfirmasi"
                    : "Belum dikonfirmasi"}
                </dd>
              </div>
            </dl>
            <h3 className="text-sm font-semibold text-slate-900">
              Rincian Kanji Perbaikan
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[600px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5 text-left font-semibold">
                      Nama barang
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Quantity
                    </th>
                    <th className="px-3.5 py-2.5 text-left font-semibold">
                      Satuan
                    </th>
                    <th className="px-3.5 py-2.5 text-left font-semibold">
                      Keterangan
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {kanjiReworkHandover.items.map((item, index) => (
                    <tr
                      key={`${item.itemName}-${index}`}
                      className="hover:bg-slate-50/70"
                    >
                      <td className="px-3.5 py-2.5 font-medium text-slate-800">
                        {item.itemName}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right text-slate-700">
                        {item.quantity.toLocaleString("id-ID")}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600">
                        {item.quantityUnit}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600">
                        {item.notes || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {kanjiReworkHandover.notes && (
              <Alert tone="info" title="Keterangan serah terima">
                {kanjiReworkHandover.notes}
              </Alert>
            )}
          </section>
        )}

        {/* Laporan Ayakan */}
        {siftingReport && (
          <section className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm">
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Nama staff di bagian ayakan ({siftingReport.staffNames.length})
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {siftingReport.staffNames.map((name) => (
                  <span
                    key={name}
                    className="inline-flex rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-900"
                  >
                    {name}
                  </span>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              {(() => {
                const hasLegacyBrandOrKanji = siftingReport.items.some(
                  (item) => item.brand.trim() !== "" || item.kanjiSacks > 0,
                );
                return (
                  <table className="w-full min-w-[540px] text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="w-12 px-3 py-2.5 text-center font-semibold">
                          No
                        </th>
                        {hasLegacyBrandOrKanji && (
                          <>
                            <th className="px-3.5 py-2.5 text-left font-semibold">
                              Merek
                            </th>
                            <th className="px-3.5 py-2.5 text-right font-semibold">
                              Kanji / Zak
                            </th>
                          </>
                        )}
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Jenis
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Hasil
                        </th>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Keterangan
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {siftingReport.items.map((item, index) => (
                        <tr
                          key={`${item.brand}-${item.outputBrand}-${index}`}
                          className="hover:bg-slate-50/70"
                        >
                          <td className="tabular px-3 py-2.5 text-center text-slate-500">
                            {index + 1}
                          </td>
                          {hasLegacyBrandOrKanji && (
                            <>
                              <td className="px-3.5 py-2.5 font-medium text-slate-800">
                                {item.brand || "—"}
                              </td>
                              <td className="tabular px-3.5 py-2.5 text-right text-slate-700">
                                {item.kanjiSacks > 0
                                  ? `${item.kanjiSacks.toLocaleString("id-ID")} zak`
                                  : "—"}
                              </td>
                            </>
                          )}
                          <td className="px-3.5 py-2.5 font-medium text-slate-800">
                            {item.outputBrand}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right font-semibold text-emerald-700">
                            {item.siftedOutput.toLocaleString("id-ID")}{" "}
                            {item.outputUnit}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-600">
                            {item.notes || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t border-slate-200 bg-slate-50/80 font-semibold text-slate-800">
                      <tr>
                        <td
                          className="px-3.5 py-2.5"
                          colSpan={hasLegacyBrandOrKanji ? 2 : 2}
                        >
                          Total
                        </td>
                        {hasLegacyBrandOrKanji && (
                          <>
                            <td className="tabular px-3.5 py-2.5 text-right">
                              {siftingReport.items
                                .reduce((sum, item) => sum + item.kanjiSacks, 0)
                                .toLocaleString("id-ID")}{" "}
                              zak
                            </td>
                            <td className="px-3.5 py-2.5" />
                          </>
                        )}
                        <td className="tabular px-3.5 py-2.5 text-right text-emerald-800">
                          {(() => {
                            const zak = siftingReport.items
                              .filter((i) => i.outputUnit === "zak")
                              .reduce((s, i) => s + i.siftedOutput, 0);
                            const dus = siftingReport.items
                              .filter((i) => i.outputUnit === "dus")
                              .reduce((s, i) => s + i.siftedOutput, 0);
                            const parts: string[] = [];
                            if (zak > 0 || dus === 0)
                              parts.push(`${zak.toLocaleString("id-ID")} zak`);
                            if (dus > 0)
                              parts.push(`${dus.toLocaleString("id-ID")} dus`);
                            return parts.join(" · ");
                          })()}
                        </td>
                        <td className="px-3.5 py-2.5" />
                      </tr>
                    </tfoot>
                  </table>
                );
              })()}
            </div>
            {siftingReport.notes && (
              <Alert tone="info" title="Catatan ayakan">
                {siftingReport.notes}
              </Alert>
            )}
          </section>
        )}

        {/* Thread Usage */}
        {machineUsage && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Catatan Pemakaian Benang (roll/cone)
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5 text-left font-semibold">Mesin</th>
                    <th className="px-3.5 py-2.5 text-left font-semibold">
                      Warna benang
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Stok awal
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Tambahan
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Kurang
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Lebih
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Sisa benang
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Terpakai
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {machineUsage.map((machine, idx) => (
                    <tr
                      key={`${machine.variant ?? "legacy"}-${machine.machine}-${idx}`}
                      className="hover:bg-slate-50/70"
                    >
                      <td className="px-3.5 py-2.5 font-medium text-slate-800">
                        M{machine.machine}
                        {machine.variant && (
                          <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                            {machine.variant}
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600">
                        {machine.color ?? "—"}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {machine.openingStock.toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {machine.added.toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {(machine.shortage ?? 0).toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {(machine.surplus ?? 0).toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {machine.remaining.toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right font-semibold text-emerald-700">
                        {machine.used.toLocaleString("id-ID")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {threadTotals && (
              <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total stok awal</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {threadTotals.openingStock.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total tambahan</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {threadTotals.added.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total kurang</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {threadTotals.shortage.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total lebih</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {threadTotals.surplus.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total sisa benang</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {threadTotals.remaining.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs">
                  <p className="text-emerald-700">Total terpakai</p>
                  <p className="tabular mt-1 text-base font-semibold text-emerald-900">
                    {threadTotals.used.toLocaleString("id-ID")}
                  </p>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Bag Usage */}
        {bagUsage && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Catatan Pemakaian Karung (karung)
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[540px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5 text-left font-semibold">Mesin</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Stok awal
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Tambahan
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Kurang
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Lebih
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Sisa karung
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Terpakai
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bagUsage.map((machine, idx) => (
                    <tr
                      key={`${machine.variant ?? "legacy"}-${machine.machine}-${idx}`}
                      className="hover:bg-slate-50/70"
                    >
                      <td className="px-3.5 py-2.5 font-medium text-slate-800">
                        M{machine.machine}
                        {machine.variant && (
                          <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                            {machine.variant}
                          </span>
                        )}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {machine.openingStock.toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {machine.added.toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {(machine.shortage ?? 0).toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {(machine.surplus ?? 0).toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {machine.remaining.toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right font-semibold text-emerald-700">
                        {machine.used.toLocaleString("id-ID")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {bagTotals && (
              <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total stok awal</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {bagTotals.openingStock.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total tambahan</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {bagTotals.added.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total kurang</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {bagTotals.shortage.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total lebih</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {bagTotals.surplus.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total sisa karung</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {bagTotals.remaining.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs">
                  <p className="text-emerald-700">Total terpakai</p>
                  <p className="tabular mt-1 text-base font-semibold text-emerald-900">
                    {bagTotals.used.toLocaleString("id-ID")}
                  </p>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Maizena RK Production */}
        {maizenaProduction && (
          <div className="space-y-4">
            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Data Produksi Maizena RK
              </h3>
              <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {maizenaProduction.selectedProductTypes?.length ? (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <dt className="text-xs text-slate-500">Varian produksi</dt>
                    <dd className="mt-1 flex flex-wrap gap-1.5">
                      {maizenaProduction.selectedProductTypes.map((variant) => (
                        <span
                          key={variant}
                          className="rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-800"
                        >
                          {variant}
                        </span>
                      ))}
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-xs text-slate-500">Operator mesin</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {maizenaProduction.operatorName || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Teknisi</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {maizenaProduction.technicianName || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Roll Maizena</dt>
                  <dd className="tabular mt-1 font-medium text-slate-900">
                    {maizenaProduction.maizenaRoll?.toLocaleString("id-ID") ?? "—"}{" "}
                    roll
                    {maizenaProduction.maizenaRollKilograms !== null &&
                      maizenaProduction.maizenaRollKilograms !== undefined && (
                        <span className="text-slate-600">
                          {" "}
                          ·{" "}
                          {maizenaProduction.maizenaRollKilograms.toLocaleString(
                            "id-ID",
                          )}{" "}
                          kg
                        </span>
                      )}
                    {maizenaProduction.rollEntries &&
                      maizenaProduction.rollEntries.length > 0 && (
                        <p className="mt-0.5 text-[11px] font-normal text-slate-500">
                          {maizenaProduction.rollEntries
                            .map((entry, idx) => {
                              const prefix = entry.variant || `#${idx + 1}`;
                              const weightText = `${entry.kilograms?.toLocaleString("id-ID") ?? "—"} kg`;
                              return entry.rollCount !== null &&
                                entry.rollCount !== undefined
                                ? `${prefix}: ${entry.rollCount.toLocaleString("id-ID")} roll (${weightText})`
                                : `${prefix}: ${weightText}`;
                            })
                            .join(" · ")}
                        </p>
                      )}
                  </dd>
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="text-xs text-slate-500">Staf produksi</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {maizenaProduction.productionStaffNames?.length
                      ? maizenaProduction.productionStaffNames.join(", ")
                      : maizenaProduction.productionStaffName || "—"}
                  </dd>
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="text-xs text-slate-500">Counter mesin terpakai</dt>
                  <dd className="tabular mt-1 font-medium text-slate-900">
                    {maizenaProduction.machineCounters?.length ? (
                      <div className="flex flex-wrap gap-2">
                        {maizenaProduction.machineCounters.map((row, index) => (
                          <span
                            key={`${row.machineNumber ?? "unknown"}-${index}`}
                            className={`rounded-md border px-2.5 py-1 text-xs ${
                              row.isError
                                ? "border-red-300 bg-red-50 text-red-900"
                                : "border-slate-200 bg-white"
                            }`}
                          >
                            {row.machineNumber === null
                              ? "Mesin belum dipilih"
                              : `M${row.machineNumber}`}
                            :{" "}
                            {row.isError ? (
                              <>
                                {row.counter !== null ? (
                                  <>
                                    <strong>
                                      {row.counter.toLocaleString("id-ID")}
                                    </strong>{" "}
                                    ·{" "}
                                  </>
                                ) : null}
                                <strong className="text-red-700">Error</strong>
                              </>
                            ) : (
                              <strong>
                                {row.counter?.toLocaleString("id-ID") ?? "—"}
                              </strong>
                            )}
                          </span>
                        ))}
                      </div>
                    ) : maizenaProduction.machineCounter !== null &&
                      maizenaProduction.machineCounter !== undefined ? (
                      maizenaProduction.machineCounter.toLocaleString("id-ID")
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
              </dl>
            </section>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Hasil Produksi</h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  {(() => {
                    const visibleProducts = maizenaProduction.selectedProductTypes?.length
                      ? maizenaProduction.products.filter((product) =>
                          maizenaProduction.selectedProductTypes?.includes(
                            product.productType,
                          ),
                        )
                      : maizenaProduction.products;
                    const hasLegacyKg = visibleProducts.some(
                      (product) =>
                        product.kilograms !== null &&
                        product.kilograms !== undefined,
                    );
                    return (
                      <table className="w-full text-sm">
                        <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                          <tr>
                            <th className="px-3.5 py-2.5 text-left font-semibold">
                              Jenis produk
                            </th>
                            {hasLegacyKg && (
                              <th className="px-3.5 py-2.5 text-right font-semibold">
                                Qty (kg)
                              </th>
                            )}
                            <th className="px-3.5 py-2.5 text-right font-semibold">
                              Qty (dus)
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {visibleProducts.map((product) => (
                            <tr key={product.productType}>
                              <td className="px-3.5 py-2.5 text-slate-800">
                                {product.productType}
                              </td>
                              {hasLegacyKg && (
                                <td className="tabular px-3.5 py-2.5 text-right">
                                  {product.kilograms?.toLocaleString("id-ID") ??
                                    "—"}
                                </td>
                              )}
                              <td className="tabular px-3.5 py-2.5 text-right">
                                {product.dus?.toLocaleString("id-ID") ?? "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    );
                  })()}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Bahan Baku Terpakai
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Bahan baku
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (kg)
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (karung)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {maizenaProduction.rawMaterials.map((material) => (
                        <tr key={material.materialType}>
                          <td className="px-3.5 py-2.5 text-slate-800">
                            {material.materialType}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {material.kilograms?.toLocaleString("id-ID") ?? "—"}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {material.sacks?.toLocaleString("id-ID") ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Sagu Production */}
        {saguProduction && (
          <div className="space-y-4">
            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Data Produksi Tepung Sagu
              </h3>
              <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-slate-500">Operator mesin</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {saguProduction.operatorNames.join(", ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Teknisi</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {saguProduction.technicianNames.join(", ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Staf produksi</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {saguProduction.productionStaffNames.join(", ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Penanggung jawab</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {saguProduction.responsibleName || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Counter mesin terpakai</dt>
                  <dd className="tabular mt-1 font-medium text-slate-900">
                    {saguProduction.machineCounters.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {saguProduction.machineCounters.map((row, index) => (
                          <span
                            key={`${row.machineNumber ?? "unknown"}-${index}`}
                            className={`rounded-md border px-2 py-0.5 text-xs ${
                              row.isError
                                ? "border-red-300 bg-red-50 text-red-900"
                                : "border-slate-200 bg-white"
                            }`}
                          >
                            {row.machineNumber === null
                              ? "Belum dipilih"
                              : `M${row.machineNumber}`}
                            :{" "}
                            {row.isError ? (
                              <>
                                {row.counter !== null ? (
                                  <>
                                    <strong>
                                      {row.counter.toLocaleString("id-ID")}
                                    </strong>{" "}
                                    ·{" "}
                                  </>
                                ) : null}
                                <strong className="text-red-700">Error</strong>
                              </>
                            ) : (
                              <strong>
                                {row.counter?.toLocaleString("id-ID") ?? "—"}
                              </strong>
                            )}
                          </span>
                        ))}
                      </div>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">
                    Pencatatan roll tepung sagu
                  </dt>
                  <dd className="tabular mt-1 font-medium text-slate-900">
                    {saguProduction.rollEntries?.length ? (
                      <div className="space-y-1">
                        <p className="text-xs text-slate-600">
                          {saguProduction.rollEntries
                            .map((entry, i) => {
                              const label = entry.variant
                                ? entry.variant.replace(/^Sagu Merpati /, "")
                                : `Baris ${i + 1}`;
                              const countText = `${(entry.rollCount ?? 1).toLocaleString("id-ID")} roll`;
                              const weightText =
                                entry.kilograms !== null &&
                                entry.kilograms !== undefined
                                  ? ` (${entry.kilograms.toLocaleString("id-ID")} kg)`
                                  : "";
                              return `${label}: ${countText}${weightText}`;
                            })
                            .join(" · ")}
                        </p>
                        <p className="text-sm font-semibold text-emerald-700">
                          Total:{" "}
                          {saguProduction.rollCounts
                            .reduce((total, count) => total + count, 0)
                            .toLocaleString("id-ID")}{" "}
                          roll
                          {saguProduction.rollWeightsKg?.some(
                            (w) => w !== null && w !== undefined,
                          ) && (
                            <>
                              {" "}
                              ·{" "}
                              {saguProduction.rollWeightsKg
                                .reduce<number>(
                                  (total, w) => total + (w ?? 0),
                                  0,
                                )
                                .toLocaleString("id-ID", {
                                  maximumFractionDigits: 2,
                                })}{" "}
                              kg
                            </>
                          )}
                        </p>
                      </div>
                    ) : saguProduction.rollCounts.length ? (
                      <div className="space-y-1">
                        <p className="text-xs text-slate-600">
                          {saguProduction.rollCounts
                            .map((count, i) => {
                              const weight = saguProduction.rollWeightsKg?.[i];
                              return `Baris ${i + 1}: ${count.toLocaleString("id-ID")} roll${weight !== null && weight !== undefined ? ` (${weight.toLocaleString("id-ID")} kg)` : ""}`;
                            })
                            .join(" · ")}
                        </p>
                        <p className="text-sm font-semibold text-emerald-700">
                          Total:{" "}
                          {saguProduction.rollCounts
                            .reduce((total, count) => total + count, 0)
                            .toLocaleString("id-ID")}{" "}
                          roll
                          {saguProduction.rollWeightsKg?.some(
                            (w) => w !== null && w !== undefined,
                          ) && (
                            <>
                              {" "}
                              ·{" "}
                              {saguProduction.rollWeightsKg
                                .reduce<number>(
                                  (total, w) => total + (w ?? 0),
                                  0,
                                )
                                .toLocaleString("id-ID", {
                                  maximumFractionDigits: 2,
                                })}{" "}
                              kg
                            </>
                          )}
                        </p>
                      </div>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
              </dl>
            </section>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Hasil Produksi</h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Jenis produk
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (dus)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {saguProduction.products.map((product) => (
                        <tr key={product.productType}>
                          <td className="px-3.5 py-2.5 text-slate-800">
                            {product.productType}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {product.dus?.toLocaleString("id-ID") ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Bahan Baku Terpakai
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Bahan baku
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (kg)
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (karung)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {saguProduction.rawMaterials.map((material) => (
                        <tr key={material.materialType}>
                          <td className="px-3.5 py-2.5 text-slate-800">
                            {material.materialType}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {material.kilograms?.toLocaleString("id-ID") ?? "—"}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {material.sacks?.toLocaleString("id-ID") ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Cinnamon Production */}
        {cinnamonProduction && (
          <div className="space-y-4">
            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Data Produksi Kayu Manis
              </h3>
              <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-slate-500">Operator mesin</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {cinnamonProduction.operatorNames.join(", ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Teknisi</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {cinnamonProduction.technicianNames.join(", ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Staf produksi</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {cinnamonProduction.productionStaffNames.join(", ") || "—"}
                  </dd>
                </div>
                {cinnamonProduction.responsibleName && (
                  <div>
                    <dt className="text-xs text-slate-500">Penanggung jawab</dt>
                    <dd className="mt-1 font-medium text-slate-900">
                      {cinnamonProduction.responsibleName}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="text-xs text-slate-500">Counter mesin terpakai</dt>
                  <dd className="tabular mt-1 font-medium text-slate-900">
                    {cinnamonProduction.machineCounters.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {cinnamonProduction.machineCounters.map((row, index) => (
                          <span
                            key={`${row.machineNumber ?? "unknown"}-${index}`}
                            className={`rounded-md border px-2 py-0.5 text-xs ${
                              row.isError
                                ? "border-red-300 bg-red-50 text-red-900"
                                : "border-slate-200 bg-white"
                            }`}
                          >
                            {row.machineNumber === null
                              ? "Belum dipilih"
                              : `M${row.machineNumber}`}
                            :{" "}
                            {row.isError ? (
                              <>
                                {row.counter !== null ? (
                                  <>
                                    <strong>
                                      {row.counter.toLocaleString("id-ID")}
                                    </strong>{" "}
                                    ·{" "}
                                  </>
                                ) : null}
                                <strong className="text-red-700">Error</strong>
                              </>
                            ) : (
                              <strong>
                                {row.counter?.toLocaleString("id-ID") ?? "—"}
                              </strong>
                            )}
                          </span>
                        ))}
                      </div>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">
                    Pencatatan roll (Qty &amp; Berat kg)
                  </dt>
                  <dd className="tabular mt-1 font-medium text-slate-900">
                    {cinnamonProduction.rollCounts.length ? (
                      <div className="space-y-1">
                        <p className="text-xs text-slate-600">
                          {cinnamonProduction.rollCounts
                            .map((count, i) => {
                              const weight = cinnamonProduction.rollWeightsKg?.[i];
                              return `Baris ${i + 1}: ${count.toLocaleString("id-ID")} roll${weight !== null && weight !== undefined ? ` (${weight.toLocaleString("id-ID")} kg)` : ""}`;
                            })
                            .join(" · ")}
                        </p>
                        <p className="text-sm font-semibold text-emerald-700">
                          Total:{" "}
                          {cinnamonProduction.rollCounts
                            .reduce((total, count) => total + count, 0)
                            .toLocaleString("id-ID")}{" "}
                          roll
                          {cinnamonProduction.rollWeightsKg?.some(
                            (w) => w !== null && w !== undefined,
                          ) && (
                            <>
                              {" "}
                              ·{" "}
                              {cinnamonProduction.rollWeightsKg
                                .reduce<number>(
                                  (total, w) => total + (w ?? 0),
                                  0,
                                )
                                .toLocaleString("id-ID", {
                                  maximumFractionDigits: 2,
                                })}{" "}
                              kg
                            </>
                          )}
                        </p>
                      </div>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
              </dl>
            </section>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Hasil Produksi</h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Merk / Jenis produk
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (dus)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cinnamonProduction.products.map((product) => (
                        <tr key={product.productType}>
                          <td className="px-3.5 py-2.5 text-slate-800">
                            {product.productType}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {product.dus?.toLocaleString("id-ID") ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Bahan Baku Terpakai
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Bahan baku
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (kg)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cinnamonProduction.rawMaterials.map((material) => (
                        <tr key={material.materialType}>
                          <td className="px-3.5 py-2.5 text-slate-800">
                            {material.materialType}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {material.kilograms?.toLocaleString("id-ID") ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tapioca Production */}
        {tapiocaProduction && (
          <div className="space-y-4">
            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Data Produksi Tepung Tapioka
              </h3>
              <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <dt className="text-xs text-slate-500">Operator mesin</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {tapiocaProduction.operatorNames.join(", ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Teknisi</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {tapiocaProduction.technicianNames.join(", ") || "—"}
                  </dd>
                </div>
                {tapiocaProduction.conveyorCounter !== null &&
                  tapiocaProduction.conveyorCounter !== undefined && (
                    <div>
                      <dt className="text-xs text-slate-500">Counter conveyor</dt>
                      <dd className="tabular mt-1 font-medium text-slate-900">
                        {tapiocaProduction.conveyorCounter.toLocaleString("id-ID")}
                        {tapiocaProduction.conveyorCounterEntries &&
                          tapiocaProduction.conveyorCounterEntries.length > 1 && (
                            <p className="mt-0.5 text-[11px] font-normal text-slate-500">
                              {tapiocaProduction.conveyorCounterEntries
                                .map(
                                  (entry, i) =>
                                    `#${i + 1}: ${entry.counter?.toLocaleString("id-ID") ?? "—"}`,
                                )
                                .join(" · ")}
                            </p>
                          )}
                      </dd>
                    </div>
                  )}
                {tapiocaProduction.counterDifference !== null &&
                  tapiocaProduction.counterDifference !== undefined && (
                    <div>
                      <dt className="text-xs text-slate-500">Selisih counter</dt>
                      <dd className="tabular mt-1 font-medium text-slate-900">
                        {tapiocaProduction.counterDifference.toLocaleString(
                          "id-ID",
                        )}
                      </dd>
                    </div>
                  )}
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">
                    Plastik roll (varian &amp; berat)
                  </dt>
                  <dd className="tabular mt-1 font-medium text-slate-900">
                    {tapiocaProduction.plasticRollCount !== null &&
                      tapiocaProduction.plasticRollCount !== undefined && (
                        <>
                          {tapiocaProduction.plasticRollCount.toLocaleString(
                            "id-ID",
                          )}{" "}
                          roll ·{" "}
                        </>
                      )}
                    {tapiocaProduction.plasticRollKilograms?.toLocaleString("id-ID") ??
                      "—"}{" "}
                    kg
                    {tapiocaProduction.plasticRollEntries &&
                      (tapiocaProduction.plasticRollEntries.length > 1 ||
                        tapiocaProduction.plasticRollEntries.some(
                          (entry) => Boolean(entry.rollType || entry.variant),
                        )) && (
                        <p className="mt-0.5 text-[11px] font-normal text-slate-500">
                          {tapiocaProduction.plasticRollEntries
                            .map((entry, i) => {
                              const labelParts = [
                                entry.rollType,
                                entry.variant,
                              ].filter(Boolean);
                              const prefix =
                                labelParts.length > 0
                                  ? labelParts.join(" · ")
                                  : `#${i + 1}`;
                              const weightText = `${entry.kilograms?.toLocaleString("id-ID") ?? "—"} kg`;
                              return entry.rollCount !== null &&
                                entry.rollCount !== undefined
                                ? `${prefix}: ${entry.rollCount.toLocaleString("id-ID")} roll (${weightText})`
                                : `${prefix}: ${weightText}`;
                            })
                            .join(" · ")}
                        </p>
                      )}
                  </dd>
                </div>
              </dl>
            </section>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Counter Mesin per Varian
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">Varian</th>
                        <th className="px-3.5 py-2.5 text-left font-semibold">Mesin</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">Counter</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tapiocaProduction.machineCounters.map((row, index) => (
                        <tr
                          key={`${row.productType}-${row.machineNumber}-${index}`}
                          className={row.isError ? "bg-red-50/60" : undefined}
                        >
                          <td className="px-3.5 py-2">{row.productType}</td>
                          <td className="px-3.5 py-2">
                            {row.machineNumber === null ? "—" : `M${row.machineNumber}`}
                          </td>
                          <td className="tabular px-3.5 py-2 text-right">
                            {row.isError ? (
                              <span className="inline-flex items-center gap-1.5">
                                {row.counter !== null && (
                                  <span>
                                    {row.counter.toLocaleString("id-ID")}
                                  </span>
                                )}
                                <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">
                                  Error
                                </span>
                              </span>
                            ) : (
                              row.counter?.toLocaleString("id-ID") ?? "—"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Staf Produksi dan Tugas
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">Nama</th>
                        <th className="px-3.5 py-2.5 text-left font-semibold">Tugas</th>
                        <th className="px-3.5 py-2.5 text-left font-semibold">Mesin</th>
                        <th className="px-3.5 py-2.5 text-left font-semibold">Warna</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tapiocaProduction.staffAssignments.map((row, index) => (
                        <tr key={`${row.name}-${row.task}-${index}`}>
                          <td className="px-3.5 py-2">{row.name || "—"}</td>
                          <td className="px-3.5 py-2">
                            {tapiocaStaffTaskOptions.find(
                              (option) => option.value === row.task,
                            )?.label ?? row.task}
                          </td>
                          <td className="px-3.5 py-2">
                            {row.task === "packing"
                              ? row.sewingMachineNumber === null
                                ? "—"
                                : `MJ${row.sewingMachineNumber}`
                              : row.task === "tumpah" && row.machineNumber !== null
                                ? `M${row.machineNumber}`
                                : "—"}
                          </td>
                          <td className="px-3.5 py-2">{row.color || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Waste Daun Bekas dan PE per Mesin
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">Mesin</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Daun bekas (kg)
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Waste PE (lbr)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tapiocaProduction.wasteRecords.map((row, index) => (
                        <tr key={`${row.machineNumber}-${index}`}>
                          <td className="px-3.5 py-2">
                            {row.machineNumber === null ? "—" : `M${row.machineNumber}`}
                          </td>
                          <td className="tabular px-3.5 py-2 text-right">
                            {row.usedLeavesKg?.toLocaleString("id-ID") ?? "—"}
                          </td>
                          <td className="tabular px-3.5 py-2 text-right">
                            {row.peSheets?.toLocaleString("id-ID") ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Total Waste Laporan
                </h3>
                <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">Reject (lembar)</dt>
                    <dd className="tabular mt-1 font-semibold text-slate-900">
                      {tapiocaProduction.wasteTotals.rejectSheets?.toLocaleString("id-ID") ??
                        "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Waste PE (kg)</dt>
                    <dd className="tabular mt-1 font-semibold text-slate-900">
                      {tapiocaProduction.wasteTotals.wastePeKg?.toLocaleString("id-ID") ??
                        "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Waste cover roll (kg)</dt>
                    <dd className="tabular mt-1 font-semibold text-slate-900">
                      {tapiocaProduction.wasteTotals.wasteCoverRollKg?.toLocaleString(
                        "id-ID",
                      ) ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Waste kardus roll (kg)</dt>
                    <dd className="tabular mt-1 font-semibold text-slate-900">
                      {tapiocaProduction.wasteTotals.wasteCardboardRollKg?.toLocaleString(
                        "id-ID",
                      ) ?? "—"}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Hasil Produksi</h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Varian produk
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (zak)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tapiocaProduction.products.map((row) => (
                        <tr key={row.productType}>
                          <td className="px-3.5 py-2">{row.productType}</td>
                          <td className="tabular px-3.5 py-2 text-right font-medium">
                            {row.sacks?.toLocaleString("id-ID") ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {tapiocaProduction.kanjiReworkProducts?.some(
                  (row) => row.totalResult !== null && row.totalResult !== undefined,
                ) && (
                  <div className="space-y-2 pt-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Total Hasil Kanji Perbaikan
                    </h3>
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-sm">
                        <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                          <tr>
                            <th className="px-3.5 py-2.5 text-left font-semibold">
                              Varian produk
                            </th>
                            <th className="px-3.5 py-2.5 text-right font-semibold">
                              Total hasil (zak)
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {tapiocaProduction.kanjiReworkProducts.map((row) => (
                            <tr key={row.productType}>
                              <td className="px-3.5 py-2">{row.productType}</td>
                              <td className="tabular px-3.5 py-2 text-right font-medium">
                                {row.totalResult?.toLocaleString("id-ID") ?? "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Bahan Baku Terpakai
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        {tapiocaProduction.rawMaterialsByVariant?.length ? (
                          <th className="px-3.5 py-2.5 text-left font-semibold">
                            Varian
                          </th>
                        ) : null}
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Bahan baku
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (kg)
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (karung)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tapiocaProduction.rawMaterialsByVariant?.length ? (
                        <>
                          {tapiocaProduction.rawMaterialsByVariant.flatMap(
                            (variantEntry) =>
                              variantEntry.materials
                                .filter(
                                  (m) => m.kilograms !== null || m.sacks !== null,
                                )
                                .map((row) => (
                                  <tr
                                    key={`${variantEntry.productType}-${row.materialType}`}
                                  >
                                    <td className="px-3.5 py-2 font-medium text-slate-700">
                                      {variantEntry.productType.replace(
                                        "Tepung Tapioka ",
                                        "Tapioka ",
                                      )}
                                    </td>
                                    <td className="px-3.5 py-2">
                                      {row.materialType}
                                    </td>
                                    <td className="tabular px-3.5 py-2 text-right">
                                      {row.kilograms?.toLocaleString("id-ID") ??
                                        "—"}
                                    </td>
                                    <td className="tabular px-3.5 py-2 text-right">
                                      {row.sacks?.toLocaleString("id-ID") ?? "—"}
                                    </td>
                                  </tr>
                                )),
                          )}
                          {tapiocaProduction.rawMaterials.map((row) => (
                            <tr
                              key={`total-${row.materialType}`}
                              className="bg-slate-50/80 font-semibold"
                            >
                              <td className="px-3.5 py-2 text-slate-700">
                                Total
                              </td>
                              <td className="px-3.5 py-2">{row.materialType}</td>
                              <td className="tabular px-3.5 py-2 text-right">
                                {row.kilograms?.toLocaleString("id-ID") ?? "—"}
                              </td>
                              <td className="tabular px-3.5 py-2 text-right">
                                {row.sacks?.toLocaleString("id-ID") ?? "—"}
                              </td>
                            </tr>
                          ))}
                        </>
                      ) : (
                        tapiocaProduction.rawMaterials.map((row) => (
                          <tr key={row.materialType}>
                            <td className="px-3.5 py-2">{row.materialType}</td>
                            <td className="tabular px-3.5 py-2 text-right">
                              {row.kilograms?.toLocaleString("id-ID") ?? "—"}
                            </td>
                            <td className="tabular px-3.5 py-2 text-right">
                              {row.sacks?.toLocaleString("id-ID") ?? "—"}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Production Material Usage */}
        {productionMaterialUsage && (
          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Catatan Pemakaian Bahan Baku Produksi (zak)
            </h3>
            {productionMaterialUsage.materials.map((material) => (
              <div key={material.materialType} className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  {material.materialType}
                </h4>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full min-w-[1160px] border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                        <th className="sticky left-0 z-10 min-w-32 bg-slate-50 px-3 py-2 text-left font-semibold">
                          Keterangan
                        </th>
                        {material.machines.map((machine) => (
                          <th
                            key={machine.machineNumber}
                            className="min-w-20 px-2 py-2 text-right font-semibold"
                          >
                            M{machine.machineNumber}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {material.machines.some((m) => m.productVariant) && (
                        <tr className="bg-brand-50/30">
                          <th className="sticky left-0 z-10 bg-brand-50/60 px-3 py-2 text-left font-medium text-brand-900">
                            Varian
                          </th>
                          {material.machines.map((machine) => (
                            <td
                              key={machine.machineNumber}
                              className="px-2 py-2 text-right text-xs font-medium text-brand-800"
                            >
                              {machine.productVariant || "—"}
                            </td>
                          ))}
                        </tr>
                      )}
                      <tr>
                        <th className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-medium text-slate-700">
                          Stok awal
                        </th>
                        {material.machines.map((machine) => (
                          <td
                            key={machine.machineNumber}
                            className="tabular px-2 py-2 text-right"
                          >
                            {machine.openingStock.toLocaleString("id-ID")}
                          </td>
                        ))}
                      </tr>
                      {Array.from({ length: 20 }, (_, palletIndex) => (
                        <tr key={`pallet-${palletIndex + 1}`}>
                          <th className="sticky left-0 z-10 bg-white px-3 py-1.5 text-left font-normal text-slate-600">
                            Palet {palletIndex + 1}
                          </th>
                          {material.machines.map((machine) => (
                            <td
                              key={machine.machineNumber}
                              className="tabular px-2 py-1.5 text-right text-slate-600"
                            >
                              {machine.palletQuantities[palletIndex].toLocaleString("id-ID")}
                            </td>
                          ))}
                        </tr>
                      ))}
                      <tr>
                        <th className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-medium text-slate-700">
                          Terpakai
                        </th>
                        {material.machines.map((machine) => (
                          <td
                            key={machine.machineNumber}
                            className="tabular px-2 py-2 text-right"
                          >
                            {machine.used.toLocaleString("id-ID")}
                          </td>
                        ))}
                      </tr>
                      <tr className="bg-emerald-50/80">
                        <th className="sticky left-0 z-10 bg-emerald-50 px-3 py-2 text-left font-semibold text-emerald-900">
                          Sisa
                        </th>
                        {material.machines.map((machine) => (
                          <td
                            key={machine.machineNumber}
                            className="tabular px-2 py-2 text-right font-semibold text-emerald-800"
                          >
                            {machine.remaining.toLocaleString("id-ID")}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            ))}

            {(Boolean(productionMaterialUsage.variantEntries?.length) ||
              productionMaterialUsage.materials.some((material) =>
                material.machines.some((m) => m.productVariant),
              )) && (
              <div className="space-y-2 pt-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Total Bahan Baku Terpakai per Varian (zak)
                </h4>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full min-w-[620px] border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Varian
                        </th>
                        {productionMaterialTypes.map((mt) => (
                          <th
                            key={mt}
                            className="px-2.5 py-2.5 text-right font-semibold"
                          >
                            {mt}
                          </th>
                        ))}
                        <th className="px-3.5 py-2.5 text-right font-semibold text-emerald-800">
                          Total (zak)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(() => {
                        const entries = productionMaterialUsage.variantEntries;
                        if (entries && entries.length > 0) {
                          return productionMaterialVariantOptions.map((opt) => {
                            const entry = entries.find(
                              (e) => e.variant === opt.value,
                            );
                            const byMat: Record<ProductionMaterialType, number> = {
                              SPM: 0,
                              CAM: 0,
                              "Mekar Mas": 0,
                              Sagu: 0,
                              Tereos: 0,
                              Terong: 0,
                              Mayora: 0,
                              BMN: 0,
                            };
                            let total = 0;
                            if (entry) {
                              for (const mat of entry.materials) {
                                const sumUsed = mat.machines.reduce(
                                  (s, m) => s + m.used,
                                  0,
                                );
                                byMat[mat.materialType] = sumUsed;
                                total += sumUsed;
                              }
                            }
                            return (
                              <tr key={opt.value}>
                                <td className="px-3.5 py-2 font-medium text-slate-800">
                                  {opt.label}
                                </td>
                                {productionMaterialTypes.map((mt) => (
                                  <td
                                    key={mt}
                                    className="tabular px-2.5 py-2 text-right text-slate-700"
                                  >
                                    {byMat[mt] > 0
                                      ? byMat[mt].toLocaleString("id-ID")
                                      : "—"}
                                  </td>
                                ))}
                                <td className="tabular px-3.5 py-2 text-right font-semibold text-emerald-800">
                                  {total > 0
                                    ? total.toLocaleString("id-ID")
                                    : "—"}
                                </td>
                              </tr>
                            );
                          });
                        }

                        const rows = [
                          ...productionMaterialVariantOptions.map((opt) => ({
                            key: opt.value,
                            label: opt.label,
                          })),
                          { key: "__unassigned__", label: "Belum pilih varian" },
                        ]
                          .map((item) => {
                            const byMat: Record<ProductionMaterialType, number> = {
                              SPM: 0,
                              CAM: 0,
                              "Mekar Mas": 0,
                              Sagu: 0,
                              Tereos: 0,
                              Terong: 0,
                              Mayora: 0,
                              BMN: 0,
                            };
                            let total = 0;
                            for (const mat of productionMaterialUsage.materials) {
                              for (const m of mat.machines) {
                                const key = m.productVariant || "__unassigned__";
                                if (key === item.key && m.used > 0) {
                                  byMat[mat.materialType] += m.used;
                                  total += m.used;
                                }
                              }
                            }
                            return { ...item, byMat, total };
                          })
                          .filter(
                            (row) =>
                              row.key !== "__unassigned__" || row.total > 0,
                          );

                        return rows.map((row) => (
                          <tr key={row.key}>
                            <td className="px-3.5 py-2 font-medium text-slate-800">
                              {row.label}
                            </td>
                            {productionMaterialTypes.map((mt) => (
                              <td
                                key={mt}
                                className="tabular px-2.5 py-2 text-right text-slate-700"
                              >
                                {row.byMat[mt] > 0
                                  ? row.byMat[mt].toLocaleString("id-ID")
                                  : "—"}
                              </td>
                            ))}
                            <td className="tabular px-3.5 py-2 text-right font-semibold text-emerald-800">
                              {row.total > 0
                                ? row.total.toLocaleString("id-ID")
                                : "—"}
                            </td>
                          </tr>
                        ));
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Production Weighing */}
        {productionWeighing && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Timbangan Hasil Produksi (zak per palet)
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Nama produk</th>
                    <th className="px-3.5 py-2.5 font-semibold">Palet</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Timbangan (zak)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {productionWeighing.products.map((product) =>
                    product.palletRecords.length ? (
                      product.palletRecords.map((record, index) => (
                        <tr key={`${product.productType}-${record.palletLabel}`}>
                          {index === 0 && (
                            <th
                              rowSpan={product.palletRecords.length}
                              className="px-3.5 py-2.5 text-left align-top font-medium text-slate-800"
                            >
                              {product.productType}
                            </th>
                          )}
                          <td className="px-3.5 py-2.5 text-slate-600">
                            {record.palletLabel}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right font-medium text-slate-900">
                            {record.quantityZak.toLocaleString("id-ID")}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr key={product.productType}>
                        <th className="px-3.5 py-2.5 text-left font-medium text-slate-800">
                          {product.productType}
                        </th>
                        <td className="px-3.5 py-2.5 text-slate-400">—</td>
                        <td className="px-3.5 py-2.5 text-right text-slate-400">—</td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Waste Material */}
        {"materials" in report && (
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900">
              Daftar Plastik/Kardus Bekas
            </h3>
            <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
              {(report.materials ?? []).map((material, index) => (
                <div
                  key={`${material.itemName}-${index}`}
                  className="flex items-center justify-between bg-white px-4 py-2.5 text-sm"
                >
                  <span className="text-slate-700">{material.itemName}</span>
                  <span className="tabular font-semibold text-slate-900">
                    {new Intl.NumberFormat("id-ID", {
                      maximumFractionDigits: 2,
                    }).format(material.quantity)}{" "}
                    <span className="font-normal text-slate-500">
                      {material.quantityUnit}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}
