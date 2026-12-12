"use client";

import { CheckCircle2, Database, ShieldCheck, XCircle } from "lucide-react";
import LoginAuditLogCard from "@/components/operations/LoginAuditLogCard";
import { useOperations } from "@/components/operations/OperationsProvider";
import { Badge, Card, CardContent, CardHeader, PageHeader } from "@/components/ui";

export default function SettingsPage() {
  const { data, ready, persistenceError } = useOperations();

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        eyebrow="Preferensi Sistem"
        title="Pengaturan"
        description="Status koneksi penyimpanan data dan informasi akses internal PGA Operations."
      />

      <Card>
        <CardHeader
          title="Database Operasional"
          description="Penyimpanan terpusat PostgreSQL untuk absensi dan laporan divisi."
          icon={
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
              <Database size={18} />
            </span>
          }
          action={
            !ready ? (
              <Badge tone="neutral">Memeriksa...</Badge>
            ) : persistenceError ? (
              <Badge tone="danger" dot>
                Terputus
              </Badge>
            ) : (
              <Badge tone="success" dot>
                Terhubung
              </Badge>
            )
          }
        />
        <CardContent className="space-y-4">
          <p className="text-sm leading-6 text-slate-600">
            Seluruh data absensi terminal, laporan harian, dan arsip Vault disimpan di server database. Kredensial koneksi hanya dikelola oleh sisi server aplikasi.
          </p>
          <div
            role={persistenceError ? "alert" : "status"}
            className={`flex items-center gap-2.5 rounded-lg border px-4 py-3 text-sm font-medium ${
              !ready
                ? "border-slate-200 bg-slate-50 text-slate-600"
                : persistenceError
                  ? "border-red-200 bg-red-50 text-red-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            {persistenceError ? (
              <XCircle size={17} className="shrink-0 text-red-600" />
            ) : (
              <CheckCircle2 size={17} className="shrink-0 text-emerald-600" />
            )}
            <span className="tabular">
              {!ready
                ? "Memeriksa koneksi database..."
                : persistenceError
                  ? persistenceError
                  : `Terhubung · ${data.employees.length} pegawai · ${data.terminals.length} terminal aktif`}
            </span>
          </div>
        </CardContent>
      </Card>

      <LoginAuditLogCard />

      <Card>
        <CardContent className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600">
            <ShieldCheck size={18} />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Keamanan Akses</h3>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Akses aplikasi dilindungi sesi login bersama internal. Gunakan tombol Keluar pada header setelah selesai bertugas di perangkat bersama.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
