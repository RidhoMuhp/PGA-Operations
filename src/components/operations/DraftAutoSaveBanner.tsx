"use client";

import { RotateCcw, Save } from "lucide-react";
import { formatDraftClock } from "@/lib/useFormDraftAutoSave";

export default function DraftAutoSaveBanner({
  savedAt,
  restored,
  onResetDraft,
}: {
  savedAt: string | null;
  restored: boolean;
  onResetDraft: () => void;
}) {
  if (!savedAt) return null;
  const clock = formatDraftClock(savedAt);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/75 px-3.5 py-2 text-xs text-emerald-900">
      <div className="flex items-center gap-2">
        <Save size={14} className="shrink-0 text-emerald-700" aria-hidden="true" />
        <span>
          {restored
            ? `Draft lokal dipulihkan otomatis${clock ? ` (tersimpan pukul ${clock})` : ""}. `
            : `Auto-save draft lokal aktif${clock ? ` · tersimpan pukul ${clock}` : ""}. `}
          <span className="text-emerald-800/80">
            Aman saat menekan Kembali — belum di-submit ke server.
          </span>
        </span>
      </div>
      <button
        type="button"
        onClick={onResetDraft}
        className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-100/70"
      >
        <RotateCcw size={12} aria-hidden="true" />
        Hapus Draft Lokal
      </button>
    </div>
  );
}
