"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import ProductionReportForm from "@/components/operations/ProductionReportForm";
import { Alert, buttonClasses, Card } from "@/components/ui";
import { productionTypes } from "@/data/mockOperations";

function NewProductionReportContent() {
  const { type: typeId } = useParams<{ type: string }>();
  const searchParams = useSearchParams();
  const fromHistory = searchParams.get("from") === "history";
  const type = productionTypes.find((item) => item.id === typeId);
  if (!type) {
    return (
      <Card className="p-6 text-sm text-slate-600">
        Tipe produksi tidak ditemukan.
      </Card>
    );
  }

  if (type.id === "maizena") {
    return (
      <Alert tone="warning" title="Form produksi Maizena terpisah sudah tidak digunakan">
        <p className="mt-1">
          Gunakan form Produksi Maizena RK untuk mencatat produksi Maizena.
        </p>
        <Link
          href="/divisions/production/maizena-rk/reports/new"
          className={`${buttonClasses({ variant: "primary", size: "sm" })} mt-3`}
        >
          Buka Form Produksi Maizena RK
        </Link>
      </Alert>
    );
  }

  return (
    <ProductionReportForm
      key={type.id}
      type={type}
      backHref={
        fromHistory
          ? `/divisions/production/${type.id}/reports`
          : "/divisions/production"
      }
      backLabel={fromHistory ? "Kembali ke riwayat" : "Kembali ke Produksi"}
    />
  );
}

export default function NewProductionReportPage() {
  return (
    <Suspense fallback={<Card className="p-6 text-sm text-slate-500">Memuat form...</Card>}>
      <NewProductionReportContent />
    </Suspense>
  );
}
