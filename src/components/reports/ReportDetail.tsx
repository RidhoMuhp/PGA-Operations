"use client";
import { useState } from "react";
import { Trash2, X } from "lucide-react";
import { Report } from "@/types/report";
import { ThreadUsageReport } from "@/types/threadUsage";
import type { MachineStockUsage } from "@/types/threadUsage";
import { WasteMaterialReport } from "@/types/wasteMaterial";
import type { ProductionHandover } from "@/types/productionHandover";
import type { KanjiReworkHandover } from "@/types/kanjiReworkHandover";
import type { OperationsReport } from "@/types/operations";
import { tapiocaStaffTaskOptions } from "@/types/tapiocaProduction";
import {
  parseKanjiReworkHandover,
  parseProductionHandover,
} from "@/lib/operationsValidation";
import ReportStatusBadge from "./ReportStatusBadge";

type BagUsageReport = Report & { bagUsage: MachineStockUsage[] };
type ProductionHandoverRecord = Report & {
  productionHandover: ProductionHandover;
};
type KanjiReworkHandoverRecord = Report & {
  kanjiReworkHandover: KanjiReworkHandover;
};
type ReportDetailData =
  | Report
  | ThreadUsageReport
  | WasteMaterialReport
  | OperationsReport;

function hasBagUsage(
  report: ReportDetailData,
): report is BagUsageReport {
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
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  if (!report) return null;
  const productionTypeId = "productionTypeId" in report && typeof report.productionTypeId === "string"
    ? report.productionTypeId
    : undefined;
  const machineUsage = "machineUsage" in report ? report.machineUsage : undefined;
  const bagUsage = hasBagUsage(report) ? report.bagUsage : undefined;
  const maizenaProduction =
    "maizenaProduction" in report ? report.maizenaProduction : undefined;
  const saguProduction =
    "saguProduction" in report ? report.saguProduction : undefined;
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
  const threadTotals = machineUsage?.reduce(
    (totals, machine) => ({
      openingStock: totals.openingStock + machine.openingStock,
      added: totals.added + machine.added,
      used: totals.used + machine.used,
      remaining: totals.remaining + machine.remaining,
    }),
    { openingStock: 0, added: 0, used: 0, remaining: 0 },
  );
  const bagTotals = bagUsage?.reduce(
    (totals, machine) => ({
      openingStock: totals.openingStock + machine.openingStock,
      added: totals.added + machine.added,
      used: totals.used + machine.used,
      remaining: totals.remaining + machine.remaining,
    }),
    { openingStock: 0, added: 0, used: 0, remaining: 0 },
  );
  const deleteReport = async () => {
    if (
      !onDelete ||
      deleting ||
      !window.confirm("Pindahkan laporan ini ke Vault? Laporan dapat dipulihkan selama 30 hari.")
    ) {
      return;
    }

    setDeleting(true);
    setDeleteError("");
    try {
      await onDelete();
    } catch (error) {
      setDeleteError(
        error instanceof Error ? error.message : "Laporan gagal dihapus. Silakan coba kembali.",
      );
    } finally {
      setDeleting(false);
    }
  };
  return <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto p-4">
    <button className="absolute inset-0 bg-slate-950/40" onClick={onClose} aria-label="Tutup"/>
    <div className="relative flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-xl bg-white shadow-xl">
      <div className="flex shrink-0 items-center justify-between border-b px-5 py-4"><h2 className="font-bold">Detail Laporan</h2><button onClick={onClose} className="rounded p-1 hover:bg-slate-100"><X size={18}/></button></div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
        <div className="flex justify-between"><div><p className="text-xs text-slate-500">Nomor Laporan</p><p className="font-semibold">{report.reportNumber}</p></div><ReportStatusBadge status={report.status}/></div>
        <dl className="grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-4 text-sm"><div><dt className="text-xs text-slate-500">Nama Laporan</dt><dd className="mt-1 font-medium">{report.reportName}</dd></div><div><dt className="text-xs text-slate-500">Departemen</dt><dd className="mt-1 font-medium">{report.department}</dd></div><div><dt className="text-xs text-slate-500">Dibuat oleh</dt><dd className="mt-1 font-medium">{report.submittedBy}</dd></div><div><dt className="text-xs text-slate-500">Tanggal</dt><dd className="mt-1 font-medium">{report.reportDate}</dd></div></dl>
        {productionTypeId && <div className="rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm"><p className="text-xs font-semibold text-emerald-800">Tipe produksi</p><p className="mt-1 capitalize">{tapiocaProduction ? "Tepung Tapioka" : productionTypeId.replaceAll("-", " ")}</p></div>}
        {report.notes && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm"><p className="text-xs font-semibold text-amber-800">{report.status === "revision_requested" ? "Catatan revisi" : "Catatan laporan"}</p><p className="mt-1">{report.notes}</p></div>}
        {productionHandover && (
          <>
            {!productionHandover.recordings && (
              <dl className="grid grid-cols-2 gap-4 rounded-lg border border-emerald-100 bg-emerald-50 p-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Nama pemberi</dt>
                  <dd className="mt-1 font-medium">{productionHandover.giver}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Nama penerima</dt>
                  <dd className="mt-1 font-medium">{productionHandover.receiver}</dd>
                </div>
              </dl>
            )}
            <div className="space-y-3 overflow-x-auto">
              <h3 className="text-sm font-bold">Rincian Hasil Produksi</h3>
              <table className="w-full min-w-[720px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Jenis produk</th>
                    {Array.from({ length: productionHandover.quantityColumnCount }, (_, index) => {
                      const recording = productionHandover.recordings?.[index];
                      return (
                        <th key={index} className="min-w-36 px-3 py-2 text-left align-top">
                          <div className="space-y-1">
                            <p className="text-right font-semibold">
                              {recording?.time
                                ? `Jam ${recording.time}`
                                : `Pencatatan ${index + 1}`}
                            </p>
                            <p className="font-normal">
                              Pemberi: {recording?.giver || (productionHandover.recordings ? "—" : productionHandover.giver)}
                            </p>
                            <p className="font-normal">
                              Penerima: {recording?.receiver || (productionHandover.recordings ? "—" : productionHandover.receiver)}
                            </p>
                            <p className="text-right font-normal">Quantity</p>
                          </div>
                        </th>
                      );
                    })}
                    <th className="px-3 py-2 text-left">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {productionHandover.items.map((item) => (
                    <tr key={item.productType}>
                      <td className="px-3 py-2">{item.productType}</td>
                      {item.quantities.map((quantity, index) => (
                        <td key={index} className="px-3 py-2 text-right">
                          {quantity?.toLocaleString("id-ID") ?? "—"}
                        </td>
                      ))}
                      <td className="px-3 py-2">{item.notes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {kanjiReworkHandover && (
          <>
            <dl className="grid grid-cols-2 gap-4 rounded-lg border border-emerald-100 bg-emerald-50 p-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Diserahkan oleh Produksi</dt>
                <dd className="mt-1 font-medium">{kanjiReworkHandover.giver}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Diterima oleh Gudang Barang Jadi</dt>
                <dd className="mt-1 font-medium">{kanjiReworkHandover.receiver}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">Konfirmasi penerimaan</dt>
                <dd className="mt-1 font-medium">
                  {kanjiReworkHandover.receiverConfirmed ? "Sudah dikonfirmasi" : "Belum dikonfirmasi"}
                </dd>
              </div>
            </dl>
            <div className="space-y-3 overflow-x-auto">
              <h3 className="text-sm font-bold">Rincian Kanji Perbaikan</h3>
              <table className="w-full min-w-[620px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Nama barang</th>
                    <th className="px-3 py-2 text-right">Quantity</th>
                    <th className="px-3 py-2 text-left">Satuan</th>
                    <th className="px-3 py-2 text-left">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {kanjiReworkHandover.items.map((item, index) => (
                    <tr key={`${item.itemName}-${index}`}>
                      <td className="px-3 py-2">{item.itemName}</td>
                      <td className="px-3 py-2 text-right">{item.quantity.toLocaleString("id-ID")}</td>
                      <td className="px-3 py-2">{item.quantityUnit}</td>
                      <td className="px-3 py-2">{item.notes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {kanjiReworkHandover.notes && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
                <p className="text-xs font-semibold text-amber-800">Keterangan serah terima</p>
                <p className="mt-1">{kanjiReworkHandover.notes}</p>
              </div>
            )}
          </>
        )}
        {machineUsage && <div className="space-y-3 overflow-x-auto"><h3 className="text-sm font-bold">Catatan Pemakaian Benang (roll/cone)</h3><table className="w-full min-w-[560px] text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-3 py-2 text-left">Mesin</th><th className="px-3 py-2 text-left">Warna benang</th><th className="px-3 py-2 text-right">Stok awal</th><th className="px-3 py-2 text-right">Tambahan</th><th className="px-3 py-2 text-right">Terpakai</th><th className="px-3 py-2 text-right">Sisa benang</th></tr></thead><tbody className="divide-y">{machineUsage.map(machine=><tr key={machine.machine}><td className="px-3 py-2">M{machine.machine}</td><td className="px-3 py-2">{machine.color ?? "—"}</td><td className="px-3 py-2 text-right">{machine.openingStock.toLocaleString("id-ID")}</td><td className="px-3 py-2 text-right">{machine.added.toLocaleString("id-ID")}</td><td className="px-3 py-2 text-right">{machine.used.toLocaleString("id-ID")}</td><td className="px-3 py-2 text-right font-semibold">{machine.remaining.toLocaleString("id-ID")}</td></tr>)}</tbody></table>{threadTotals && <div className="grid gap-2 sm:grid-cols-2"><p className="rounded-lg bg-slate-50 p-3 text-xs">Total stok awal: <strong>{threadTotals.openingStock.toLocaleString("id-ID")}</strong></p><p className="rounded-lg bg-slate-50 p-3 text-xs">Total tambahan stok: <strong>{threadTotals.added.toLocaleString("id-ID")}</strong></p><p className="rounded-lg bg-slate-50 p-3 text-xs">Total terpakai: <strong>{threadTotals.used.toLocaleString("id-ID")}</strong></p><p className="rounded-lg bg-emerald-50 p-3 text-xs">Total sisa benang: <strong>{threadTotals.remaining.toLocaleString("id-ID")}</strong></p></div>}</div>}
        {bagUsage && (
          <div className="space-y-3 overflow-x-auto">
            <h3 className="text-sm font-bold">Catatan Pemakaian Karung (karung)</h3>
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-left">Mesin</th>
                  <th className="px-3 py-2 text-right">Stok awal</th>
                  <th className="px-3 py-2 text-right">Tambahan</th>
                  <th className="px-3 py-2 text-right">Terpakai</th>
                  <th className="px-3 py-2 text-right">Sisa karung</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {bagUsage.map((machine) => (
                  <tr key={machine.machine}>
                    <td className="px-3 py-2">M{machine.machine}</td>
                    <td className="px-3 py-2 text-right">{machine.openingStock.toLocaleString("id-ID")}</td>
                    <td className="px-3 py-2 text-right">{machine.added.toLocaleString("id-ID")}</td>
                    <td className="px-3 py-2 text-right">{machine.used.toLocaleString("id-ID")}</td>
                    <td className="px-3 py-2 text-right font-semibold">{machine.remaining.toLocaleString("id-ID")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {bagTotals && (
              <div className="grid gap-2 sm:grid-cols-2">
                <p className="rounded-lg bg-slate-50 p-3 text-xs">
                  Total stok awal: <strong>{bagTotals.openingStock.toLocaleString("id-ID")}</strong>
                </p>
                <p className="rounded-lg bg-slate-50 p-3 text-xs">
                  Total tambahan stok: <strong>{bagTotals.added.toLocaleString("id-ID")}</strong>
                </p>
                <p className="rounded-lg bg-slate-50 p-3 text-xs">
                  Total terpakai: <strong>{bagTotals.used.toLocaleString("id-ID")}</strong>
                </p>
                <p className="rounded-lg bg-emerald-50 p-3 text-xs">
                  Total sisa karung: <strong>{bagTotals.remaining.toLocaleString("id-ID")}</strong>
                </p>
              </div>
            )}
          </div>
        )}
        {maizenaProduction && (
          <>
            <section className="space-y-3">
              <h3 className="text-sm font-bold">Data Produksi Maizena RK</h3>
              <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Operator mesin</dt>
                  <dd className="mt-1 font-medium">{maizenaProduction.operatorName || "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Teknisi</dt>
                  <dd className="mt-1 font-medium">{maizenaProduction.technicianName || "—"}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-slate-500">Counter mesin terpakai</dt>
                  <dd className="mt-1 font-medium">
                    {maizenaProduction.machineCounters?.length ? (
                      <ul className="space-y-1">
                        {maizenaProduction.machineCounters.map((row, index) => (
                          <li key={`${row.machineNumber ?? "unknown"}-${index}`}>
                            {row.machineNumber === null
                              ? "Mesin belum dipilih"
                              : `M${row.machineNumber}`}
                            : {row.counter?.toLocaleString("id-ID") ?? "—"}
                          </li>
                        ))}
                      </ul>
                    ) : maizenaProduction.machineCounter !== null &&
                      maizenaProduction.machineCounter !== undefined ? (
                      maizenaProduction.machineCounter.toLocaleString("id-ID")
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-slate-500">Staf produksi</dt>
                  <dd className="mt-1 font-medium">
                    {maizenaProduction.productionStaffNames?.length
                      ? maizenaProduction.productionStaffNames.join(", ")
                      : maizenaProduction.productionStaffName || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Roll Maizena</dt>
                  <dd className="mt-1 font-medium">
                    {maizenaProduction.maizenaRoll?.toLocaleString("id-ID") ?? "—"}
                  </dd>
                </div>
              </dl>
            </section>
            <div className="space-y-2 overflow-x-auto">
              <h3 className="text-sm font-bold">Hasil Produksi</h3>
              <table className="w-full min-w-[480px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Jenis produk</th>
                    <th className="px-3 py-2 text-right">Quantity (kg)</th>
                    <th className="px-3 py-2 text-right">Quantity (dus)</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {maizenaProduction.products.map((product) => (
                    <tr key={product.productType}>
                      <td className="px-3 py-2">{product.productType}</td>
                      <td className="px-3 py-2 text-right">
                        {product.kilograms?.toLocaleString("id-ID") ?? "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {product.dus?.toLocaleString("id-ID") ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-2 overflow-x-auto">
              <h3 className="text-sm font-bold">Bahan Baku Terpakai</h3>
              <table className="w-full min-w-[480px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Jenis bahan baku</th>
                    <th className="px-3 py-2 text-right">Quantity (kg)</th>
                    <th className="px-3 py-2 text-right">Quantity (karung)</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {maizenaProduction.rawMaterials.map((material) => (
                    <tr key={material.materialType}>
                      <td className="px-3 py-2">{material.materialType}</td>
                      <td className="px-3 py-2 text-right">
                        {material.kilograms?.toLocaleString("id-ID") ?? "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {material.sacks?.toLocaleString("id-ID") ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {saguProduction && (
          <>
            <section className="space-y-3">
              <h3 className="text-sm font-bold">Data Produksi Tepung Sagu</h3>
              <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Operator mesin</dt>
                  <dd className="mt-1 font-medium">
                    {saguProduction.operatorNames.length
                      ? saguProduction.operatorNames.join(", ")
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Teknisi</dt>
                  <dd className="mt-1 font-medium">
                    {saguProduction.technicianNames.length
                      ? saguProduction.technicianNames.join(", ")
                      : "—"}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-slate-500">Counter mesin terpakai</dt>
                  <dd className="mt-1 font-medium">
                    {saguProduction.machineCounters.length ? (
                      <ul className="space-y-1">
                        {saguProduction.machineCounters.map((row, index) => (
                          <li key={`${row.machineNumber ?? "unknown"}-${index}`}>
                            {row.machineNumber === null
                              ? "Mesin belum dipilih"
                              : `M${row.machineNumber}`}
                            : {row.counter?.toLocaleString("id-ID") ?? "—"}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Staf produksi</dt>
                  <dd className="mt-1 font-medium">
                    {saguProduction.productionStaffNames.join(", ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Pencatatan roll tepung sagu</dt>
                  <dd className="mt-1 font-medium">
                    {saguProduction.rollCounts.length ? (
                      <>
                        <ul className="space-y-1">
                          {saguProduction.rollCounts.map((count, index) => (
                            <li key={index}>
                              Baris {index + 1}: {count.toLocaleString("id-ID")}
                            </li>
                          ))}
                        </ul>
                        <p className="mt-2">
                          Total:{" "}
                          {saguProduction.rollCounts
                            .reduce((total, count) => total + count, 0)
                            .toLocaleString("id-ID")}
                        </p>
                      </>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-slate-500">Penanggung jawab</dt>
                  <dd className="mt-1 font-medium">{saguProduction.responsibleName || "—"}</dd>
                </div>
              </dl>
            </section>
            <div className="space-y-2 overflow-x-auto">
              <h3 className="text-sm font-bold">Hasil Produksi</h3>
              <table className="w-full min-w-[380px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Jenis produk</th>
                    <th className="px-3 py-2 text-right">Quantity (dus)</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {saguProduction.products.map((product) => (
                    <tr key={product.productType}>
                      <td className="px-3 py-2">{product.productType}</td>
                      <td className="px-3 py-2 text-right">
                        {product.dus?.toLocaleString("id-ID") ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-2 overflow-x-auto">
              <h3 className="text-sm font-bold">Bahan Baku Terpakai</h3>
              <table className="w-full min-w-[480px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Jenis bahan baku</th>
                    <th className="px-3 py-2 text-right">Quantity (kg)</th>
                    <th className="px-3 py-2 text-right">Quantity (karung)</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {saguProduction.rawMaterials.map((material) => (
                    <tr key={material.materialType}>
                      <td className="px-3 py-2">{material.materialType}</td>
                      <td className="px-3 py-2 text-right">
                        {material.kilograms?.toLocaleString("id-ID") ?? "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {material.sacks?.toLocaleString("id-ID") ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {tapiocaProduction && (
          <>
            <section className="space-y-3">
              <h3 className="text-sm font-bold">Data Produksi Tepung Tapioka</h3>
              <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Operator mesin</dt>
                  <dd className="mt-1 font-medium">
                    {tapiocaProduction.operatorNames.join(", ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Teknisi</dt>
                  <dd className="mt-1 font-medium">
                    {tapiocaProduction.technicianNames.join(", ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Counter conveyor</dt>
                  <dd className="mt-1 font-medium">
                    {tapiocaProduction.conveyorCounter?.toLocaleString("id-ID") ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Selisih counter</dt>
                  <dd className="mt-1 font-medium">
                    {tapiocaProduction.counterDifference?.toLocaleString("id-ID") ?? "—"}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-slate-500">
                    Timbangan plastik roll 1 kg
                  </dt>
                  <dd className="mt-1 font-medium">
                    {tapiocaProduction.plasticRollKilograms?.toLocaleString("id-ID") ?? "—"} kg
                  </dd>
                </div>
              </dl>
            </section>
            <div className="space-y-2 overflow-x-auto">
              <h3 className="text-sm font-bold">Counter Mesin per Varian</h3>
              <table className="w-full min-w-[500px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Varian</th>
                    <th className="px-3 py-2 text-left">Mesin</th>
                    <th className="px-3 py-2 text-right">Counter</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tapiocaProduction.machineCounters.map((row, index) => (
                    <tr key={`${row.productType}-${row.machineNumber}-${index}`}>
                      <td className="px-3 py-2">{row.productType}</td>
                      <td className="px-3 py-2">
                        {row.machineNumber === null ? "—" : `M${row.machineNumber}`}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {row.counter?.toLocaleString("id-ID") ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-2 overflow-x-auto">
              <h3 className="text-sm font-bold">Staf Produksi dan Tugas</h3>
              <table className="w-full min-w-[560px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Nama</th>
                    <th className="px-3 py-2 text-left">Tugas</th>
                    <th className="px-3 py-2 text-left">Mesin</th>
                    <th className="px-3 py-2 text-left">Warna benang</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tapiocaProduction.staffAssignments.map((row, index) => (
                    <tr key={`${row.name}-${row.task}-${index}`}>
                      <td className="px-3 py-2">{row.name || "—"}</td>
                      <td className="px-3 py-2">
                        {tapiocaStaffTaskOptions.find(
                          (option) => option.value === row.task,
                        )?.label ?? row.task}
                      </td>
                      <td className="px-3 py-2">
                        {row.task === "packing"
                          ? row.sewingMachineNumber === null
                            ? "—"
                            : `MJ${row.sewingMachineNumber}`
                          : row.task === "tumpah" && row.machineNumber !== null
                            ? `M${row.machineNumber}`
                            : "—"}
                      </td>
                      <td className="px-3 py-2">{row.color || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-2 overflow-x-auto">
              <h3 className="text-sm font-bold">Waste Daun Bekas dan PE per Mesin</h3>
              <table className="w-full min-w-[520px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Mesin</th>
                    <th className="px-3 py-2 text-right">Daun bekas (kg)</th>
                    <th className="px-3 py-2 text-right">Waste PE (lembar)</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tapiocaProduction.wasteRecords.map((row, index) => (
                    <tr key={`${row.machineNumber}-${index}`}>
                      <td className="px-3 py-2">
                        {row.machineNumber === null ? "—" : `M${row.machineNumber}`}
                      </td>
                      <td className="px-3 py-2 text-right">{row.usedLeavesKg?.toLocaleString("id-ID") ?? "—"}</td>
                      <td className="px-3 py-2 text-right">{row.peSheets?.toLocaleString("id-ID") ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <section className="space-y-2">
              <h3 className="text-sm font-bold">Total Waste Laporan</h3>
              <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Reject (lembar)</dt>
                  <dd className="mt-1 font-medium">
                    {tapiocaProduction.wasteTotals.rejectSheets?.toLocaleString("id-ID") ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Waste PE (kg)</dt>
                  <dd className="mt-1 font-medium">
                    {tapiocaProduction.wasteTotals.wastePeKg?.toLocaleString("id-ID") ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Waste cover roll (kg)</dt>
                  <dd className="mt-1 font-medium">
                    {tapiocaProduction.wasteTotals.wasteCoverRollKg?.toLocaleString("id-ID") ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Waste kardus roll (kg)</dt>
                  <dd className="mt-1 font-medium">
                    {tapiocaProduction.wasteTotals.wasteCardboardRollKg?.toLocaleString("id-ID") ?? "—"}
                  </dd>
                </div>
              </dl>
            </section>
            <div className="space-y-2 overflow-x-auto">
              <h3 className="text-sm font-bold">Hasil Produksi</h3>
              <table className="w-full min-w-[480px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Varian produk</th>
                    <th className="px-3 py-2 text-right">Quantity (zak)</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tapiocaProduction.products.map((row) => (
                    <tr key={row.productType}>
                      <td className="px-3 py-2">{row.productType}</td>
                      <td className="px-3 py-2 text-right">
                        {row.sacks?.toLocaleString("id-ID") ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-2 overflow-x-auto">
              <h3 className="text-sm font-bold">Bahan Baku Terpakai</h3>
              <table className="w-full min-w-[480px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Jenis bahan baku</th>
                    <th className="px-3 py-2 text-right">Quantity (kg)</th>
                    <th className="px-3 py-2 text-right">Quantity (karung)</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tapiocaProduction.rawMaterials.map((row) => (
                    <tr key={row.materialType}>
                      <td className="px-3 py-2">{row.materialType}</td>
                      <td className="px-3 py-2 text-right">
                        {row.kilograms?.toLocaleString("id-ID") ?? "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {row.sacks?.toLocaleString("id-ID") ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {productionMaterialUsage && (
          <section className="space-y-4">
            <h3 className="text-sm font-bold">
              Catatan Pemakaian Bahan Baku Produksi (zak)
            </h3>
            {productionMaterialUsage.materials.map((material) => (
              <div
                key={material.materialType}
                className="space-y-2 overflow-x-auto"
              >
                <h4 className="text-sm font-semibold">{material.materialType}</h4>
                <table className="w-full min-w-[1320px] border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-xs text-slate-500">
                      <th className="sticky left-0 z-10 min-w-36 bg-slate-50 px-3 py-2 text-left">
                        Keterangan
                      </th>
                      {material.machines.map((machine) => (
                        <th key={machine.machineNumber} className="min-w-24 px-2 py-2 text-right">
                          M{machine.machineNumber}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    <tr>
                      <th className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-medium">
                        Stok awal
                      </th>
                      {material.machines.map((machine) => (
                        <td key={machine.machineNumber} className="px-2 py-2 text-right">
                          {machine.openingStock.toLocaleString("id-ID")}
                        </td>
                      ))}
                    </tr>
                    {Array.from({ length: 20 }, (_, palletIndex) => (
                      <tr key={`pallet-${palletIndex + 1}`}>
                        <th className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-medium">
                          Palet {palletIndex + 1}
                        </th>
                        {material.machines.map((machine) => (
                          <td key={machine.machineNumber} className="px-2 py-2 text-right">
                            {machine.palletQuantities[palletIndex].toLocaleString("id-ID")}
                          </td>
                        ))}
                      </tr>
                    ))}
                    <tr>
                      <th className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-medium">
                        Terpakai
                      </th>
                      {material.machines.map((machine) => (
                        <td key={machine.machineNumber} className="px-2 py-2 text-right">
                          {machine.used.toLocaleString("id-ID")}
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-emerald-50">
                      <th className="sticky left-0 z-10 bg-emerald-50 px-3 py-2 text-left font-semibold">
                        Sisa
                      </th>
                      {material.machines.map((machine) => (
                        <td key={machine.machineNumber} className="px-2 py-2 text-right font-semibold">
                          {machine.remaining.toLocaleString("id-ID")}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            ))}
          </section>
        )}
        {productionWeighing && (
          <section className="space-y-3">
            <h3 className="text-sm font-bold">
              Timbangan Hasil Produksi (zak per palet)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Nama produk</th>
                    <th className="px-3 py-2">Palet</th>
                    <th className="px-3 py-2 text-right">Timbangan (zak)</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {productionWeighing.products.map((product) =>
                    product.palletRecords.length ? (
                      product.palletRecords.map((record, index) => (
                        <tr key={`${product.productType}-${record.palletLabel}`}>
                          {index === 0 && (
                            <th
                              rowSpan={product.palletRecords.length}
                              className="px-3 py-2 text-left align-top font-medium"
                            >
                              {product.productType}
                            </th>
                          )}
                          <td className="px-3 py-2">{record.palletLabel}</td>
                          <td className="px-3 py-2 text-right">
                            {record.quantityZak.toLocaleString("id-ID")}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr key={product.productType}>
                        <th className="px-3 py-2 text-left font-medium">
                          {product.productType}
                        </th>
                        <td className="px-3 py-2 text-slate-500">—</td>
                        <td className="px-3 py-2 text-right text-slate-500">—</td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {"materials" in report && <div><h3 className="mb-2 text-sm font-bold">Daftar Plastik/Kardus Bekas</h3><div className="space-y-2">{(report.materials ?? []).map((material,index)=><div key={`${material.itemName}-${index}`} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"><span>{material.itemName}</span><span className="font-medium">{new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(material.quantity)} {material.quantityUnit}</span></div>)}</div></div>}
      </div>
      <div className="shrink-0 border-t px-5 py-3">
        {deleteError && <p role="alert" className="mb-3 text-sm text-red-700">{deleteError}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} disabled={deleting} className="rounded-lg border px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60">Tutup</button>
          {onDelete && (
            <button
              onClick={() => void deleteReport()}
              disabled={deleting}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
            >
              <Trash2 size={15} /> {deleting ? "Menghapus..." : "Hapus laporan"}
            </button>
          )}
          {onEdit && <button onClick={onEdit} disabled={deleting} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">Edit laporan</button>}
        </div>
      </div>
    </div>
  </div>;
}
