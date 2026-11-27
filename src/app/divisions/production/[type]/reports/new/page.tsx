"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import ProductionReportForm from "@/components/operations/ProductionReportForm";
import { productionTypes } from "@/data/mockOperations";

export default function NewProductionReportPage() {
  const { type: typeId } = useParams<{ type: string }>();
  const type = productionTypes.find((item) => item.id === typeId);
  if (!type) return <p className="rounded-xl bg-white p-6 text-sm text-slate-600">Tipe produksi tidak ditemukan.</p>;

  if (type.id === "maizena") {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <h2 className="font-bold text-amber-950">Form produksi Maizena terpisah sudah tidak digunakan</h2>
        <p className="mt-2 text-sm text-amber-900">
          Gunakan form Produksi Maizena RK untuk mencatat produksi Maizena.
        </p>
        <Link
          href="/divisions/production/maizena-rk/reports/new"
          className="mt-4 inline-flex rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          Buka Form Produksi Maizena RK
        </Link>
      </div>
    );
  }

  return <ProductionReportForm type={type} />;
}
