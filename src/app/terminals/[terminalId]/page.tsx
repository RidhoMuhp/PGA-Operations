"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import TerminalAttendanceScreen from "@/components/operations/TerminalAttendanceScreen";
import { useOperations } from "@/components/operations/OperationsProvider";
import {
  GENERAL_ATTENDANCE_TERMINAL_ID,
  operationalWorkUnitTerminalIds,
} from "@/data/mockOperations";

export default function TerminalPage() {
  const { terminalId } = useParams<{ terminalId: string }>();
  const { data, ready, persistenceError } = useOperations();
  const terminal = data.terminals.find((item) => item.id === terminalId);

  if (!ready) {
    return <p className="rounded-xl bg-white p-6 text-sm text-slate-600">Memuat konfigurasi terminal...</p>;
  }
  if (persistenceError) {
    return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">{persistenceError}</p>;
  }

  if (!terminal) {
    if (terminalId === GENERAL_ATTENDANCE_TERMINAL_ID) {
      return (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          <p className="font-semibold">Terminal Absensi Awal belum diaktifkan di database.</p>
          <p className="mt-1">
            Jalankan migrasi <code className="font-mono">supabase/migrations/20261210_general_morning_attendance.sql</code> pada PostgreSQL lalu muat ulang halaman.
          </p>
        </div>
      );
    }
    if ((operationalWorkUnitTerminalIds as readonly string[]).includes(terminalId)) {
      return (
        <div role="alert" className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          <p className="font-semibold">Terminal unit kerja ({terminalId}) belum diaktifkan di database.</p>
          <p>
            Jalankan migrasi <code className="font-mono">supabase/migrations/20261212_attendance_center_terminals.sql</code> pada PostgreSQL lalu muat ulang halaman.
          </p>
          <Link href="/attendance" className="inline-block font-semibold text-amber-950 underline">
            ← Kembali ke Absensi Center
          </Link>
        </div>
      );
    }
    return <p className="rounded-xl bg-white p-6 text-sm text-slate-600">Terminal absensi tidak terdaftar.</p>;
  }

  return <TerminalAttendanceScreen terminal={terminal} />;
}
