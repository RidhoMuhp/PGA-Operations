"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import ProductionReportForm from "@/components/operations/ProductionReportForm";
import { Alert, buttonClasses, Card } from "@/components/ui";
import { productionTypes } from "@/data/mockOperations";

export default function NewProductionReportPage() {
  const { type: typeId } = useParams<{ type: string }>();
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

  return <ProductionReportForm type={type} />;
}
