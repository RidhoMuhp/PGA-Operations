"use client";

import { useParams } from "next/navigation";
import TerminalAttendanceScreen from "@/components/operations/TerminalAttendanceScreen";
import { useOperations } from "@/components/operations/OperationsProvider";
import { GENERAL_ATTENDANCE_TERMINAL_ID } from "@/data/mockOperations";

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
    return <p className="rounded-xl bg-white p-6 text-sm text-slate-600">Terminal absensi tidak terdaftar.</p>;
  }

  return <TerminalAttendanceScreen terminal={terminal} />;
}
