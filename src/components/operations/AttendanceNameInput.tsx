"use client";

import { useState } from "react";
import { controlBaseClass, controlCompactClass } from "@/components/ui";

export interface AttendedEmployeeOption {
  id: string;
  name: string;
  workMachine?: string | null;
}

const MANUAL_OPTION_VALUE = "__pga_manual_input__";

/**
 * Reusable name input for Production reports:
 * - When attended employees exist for the date/category, renders a `<select>` dropdown
 *   populated with present employees plus a "+ Input manual..." fallback option.
 * - When no attended employees exist (or the user switches to manual mode, or an existing
 *   saved name is outside today's attendance list), renders a standard `<input type="text">`
 *   with a quick switch back to the attendance dropdown whenever attendance options exist.
 */
export default function AttendanceNameInput({
  value,
  onChange,
  attendedEmployees,
  placeholder = "Masukkan nama",
  selectPlaceholder = "Pilih dari absensi hadir",
  maxLength = 120,
  compact = true,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  attendedEmployees: AttendedEmployeeOption[];
  placeholder?: string;
  selectPlaceholder?: string;
  maxLength?: number;
  compact?: boolean;
  ariaLabel?: string;
}) {
  const [manualMode, setManualMode] = useState(false);

  const hasAttendanceOptions = attendedEmployees.length > 0;
  const trimmedValue = value.trim();
  const matchesAttendance =
    !trimmedValue ||
    attendedEmployees.some(
      (employee) =>
        employee.name.toLocaleLowerCase() === trimmedValue.toLocaleLowerCase(),
    );

  // Stay in manual text input if there are no attended employees yet,
  // if the user explicitly chose manual fallback, or if an existing saved name
  // is not present in today's attendance list.
  const showManualInput =
    !hasAttendanceOptions || manualMode || !matchesAttendance;

  const inputClass = compact
    ? `${controlCompactClass} min-h-9`
    : `${controlBaseClass} min-h-10`;

  if (!showManualInput) {
    const matchedEmployee = attendedEmployees.find(
      (employee) =>
        employee.name.toLocaleLowerCase() === trimmedValue.toLocaleLowerCase(),
    );

    return (
      <select
        value={matchedEmployee ? matchedEmployee.name : ""}
        aria-label={ariaLabel}
        onChange={(event) => {
          const next = event.target.value;
          if (next === MANUAL_OPTION_VALUE) {
            setManualMode(true);
            return;
          }
          onChange(next);
        }}
        className={inputClass}
      >
        <option value="">{selectPlaceholder}</option>
        {attendedEmployees.map((employee) => (
          <option key={employee.id} value={employee.name}>
            {employee.name} · {employee.id}
          </option>
        ))}
        <option value={MANUAL_OPTION_VALUE}>+ Input manual...</option>
      </select>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <input
        type="text"
        maxLength={maxLength}
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      />
      {hasAttendanceOptions && (
        <button
          type="button"
          onClick={() => {
            setManualMode(false);
            if (!matchesAttendance) onChange("");
          }}
          title="Kembali pilih dari daftar absensi hadir"
          className={`shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 ${
            compact ? "min-h-9" : "min-h-10"
          }`}
        >
          Absensi
        </button>
      )}
    </div>
  );
}
