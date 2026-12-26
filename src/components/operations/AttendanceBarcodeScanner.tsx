"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import {
  Barcode,
  Camera,
  ChevronDown,
  LogIn,
  LogOut,
  Nfc,
  UserCheck,
  X,
} from "lucide-react";
import BarcodeGraphic from "@/components/operations/BarcodeGraphic";
import DownloadBarcodeButton from "@/components/operations/DownloadBarcodeButton";
import { useOperations } from "@/components/operations/OperationsProvider";
import {
  formatWorkDuration,
  getAttendanceCheckInAt,
  getAttendanceDurationMinutes,
  getAttendanceUnitShortCode,
  workMachineOptionsForRole,
} from "@/lib/attendance";
import {
  GENERAL_ATTENDANCE_TERMINAL_ID,
  getLocalDateString,
  isGeneralAttendanceTerminal,
  isOperationalWorkUnitTerminal,
} from "@/data/mockOperations";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  controlBaseClass,
  FieldLabel,
} from "@/components/ui";
import {
  activeAttendanceRoleOptions,
  attendanceEventOptions,
  attendanceRoleOptions,
  usesAttendanceRole,
  type AttendanceEventType,
  type AttendanceRecord,
  type AttendanceRole,
  type AttendanceTerminal,
  type Employee,
} from "@/types/operations";

function formatTime(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(value));
}

function getAttendanceRoleLabel(role?: AttendanceRole) {
  return (
    attendanceRoleOptions.find((option) => option.value === role)?.label ?? "—"
  );
}

function getCameraErrorMessage(error: unknown) {
  if (error instanceof DOMException) {
    if (
      error.name === "NotAllowedError" ||
      error.name === "PermissionDeniedError"
    ) {
      return "Izin kamera ditolak. Izinkan kamera di browser dan buka halaman melalui HTTPS.";
    }
    if (error.name === "NotFoundError") {
      return "Kamera tidak ditemukan di perangkat ini.";
    }
    if (error.name === "NotReadableError") {
      return "Kamera sedang digunakan aplikasi lain. Tutup aplikasi tersebut lalu coba lagi.";
    }
  }
  return "Kamera gagal dibuka. Pastikan browser mendukung kamera, izin telah diberikan, dan halaman menggunakan HTTPS.";
}

export interface ScannerPositionOption {
  terminal: AttendanceTerminal;
  label: string;
  code: string;
  group?: string;
  disabled?: boolean;
}

export default function AttendanceBarcodeScanner({
  terminal,
  testEmployee,
  onSaved,
  positionOptions,
  onSelectTerminal,
}: {
  terminal: AttendanceTerminal;
  testEmployee?: Employee;
  onSaved?: (record: AttendanceRecord) => void;
  positionOptions?: ScannerPositionOption[];
  onSelectTerminal?: (terminalId: string) => void;
}) {
  const { data, ready, persistenceError, recordAttendance } = useOperations();
  const inputRef = useRef<HTMLInputElement>(null);
  const comboboxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerControlsRef = useRef<IScannerControls | null>(null);
  const scanInProgressRef = useRef(false);
  const cameraResultHandledRef = useRef(false);
  const wedgeBufferRef = useRef("");
  const wedgeLastKeyAtRef = useRef(0);
  const [barcode, setBarcode] = useState("");
  const [selectedEmployee, setSelectedEmployee] = useState<{
    id: string;
    name: string;
    barcode: string;
    statusLabel: string;
  } | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [scanning, setScanning] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [attendanceRole, setAttendanceRole] = useState<AttendanceRole | "">("");
  const [workMachine, setWorkMachine] = useState("");
  const [attendanceType, setAttendanceType] =
    useState<AttendanceEventType>("check_in");
  const [feedback, setFeedback] = useState<{
    success: boolean;
    message: string;
    record?: AttendanceRecord;
  } | null>(null);

  const isProductionTerminal = terminal.divisionId === "production";
  const isGeneralTerminal = isGeneralAttendanceTerminal(terminal);
  const isOperationalWorkUnit = isOperationalWorkUnitTerminal(terminal);
  const supportsCheckInOut =
    isProductionTerminal || isGeneralTerminal || isOperationalWorkUnit;
  const isCheckOutMode = supportsCheckInOut && attendanceType === "check_out";
  // Combobox ketik nama / ID pegawai + dropdown untuk Absensi Awal, Absensi Produksi, dan Unit Kerja
  const enableNameSearch = supportsCheckInOut;
  const today = getLocalDateString();

  // Build eligible employee list based on terminal & mode:
  // - Absensi Awal (check_in): active real employees who have NOT done Absensi Awal today yet
  // - Absensi Awal (check_out) & Absensi Produksi: active real employees who ALREADY did Absensi Awal today & haven't checked out
  const {
    eligibleMorningEmployees,
    checkedOutEmployeeIds,
    morningAttendedEmployeeIds,
    allRealEmployees,
  } = useMemo(() => {
    if (!enableNameSearch) {
      return {
        eligibleMorningEmployees: [] as {
          employee: Employee;
          isUnassigned: boolean;
          statusLabel: string;
          activeUnitCode: string | null;
        }[],
        checkedOutEmployeeIds: new Set<string>(),
        morningAttendedEmployeeIds: new Set<string>(),
        allRealEmployees: [] as Employee[],
      };
    }

    const realEmployees = data.employees.filter((emp) => !emp.isTestRecord);
    const todayRecordsByEmployee = new Map<string, AttendanceRecord[]>();
    for (const rec of data.attendance) {
      if (rec.workDate !== today) continue;
      if (rec.divisionId !== "production" && rec.divisionId !== "operations") {
        continue;
      }
      const list = todayRecordsByEmployee.get(rec.employeeId) ?? [];
      list.push(rec);
      todayRecordsByEmployee.set(rec.employeeId, list);
    }

    const eligible: {
      employee: Employee;
      isUnassigned: boolean;
      statusLabel: string;
      activeUnitCode: string | null;
    }[] = [];
    const checkedOut = new Set<string>();
    const morningAttended = new Set<string>();

    for (const employee of realEmployees) {
      const records = todayRecordsByEmployee.get(employee.id) ?? [];
      const hasMorning = records.some(
        (rec) =>
          rec.terminalId === GENERAL_ATTENDANCE_TERMINAL_ID ||
          (rec.divisionId === "operations" && !rec.terminalId),
      );
      if (hasMorning) {
        morningAttended.add(employee.id);
      }

      const openSessions = records.filter((rec) => !rec.checkOutAt);
      if (hasMorning && openSessions.length === 0) {
        checkedOut.add(employee.id);
      }

      if (isGeneralTerminal && !isCheckOutMode) {
        // Absensi Awal Masuk: tampilkan pegawai yang BELUM melakukan Absensi Awal hari ini
        if (hasMorning) continue;
        eligible.push({
          employee,
          isUnassigned: true,
          statusLabel: "Belum absen awal",
          activeUnitCode: null,
        });
        continue;
      }

      // Absensi Produksi / Unit Kerja / Absen Pulang: wajib sudah Absensi Awal & belum pulang
      if (!hasMorning || openSessions.length === 0) continue;

      const openWorkUnit = openSessions.find(
        (rec) =>
          rec.terminalId !== GENERAL_ATTENDANCE_TERMINAL_ID &&
          !(rec.divisionId === "operations" && !rec.terminalId),
      );

      if (openWorkUnit) {
        const unitCode = getAttendanceUnitShortCode(openWorkUnit);
        const roleText = openWorkUnit.attendanceRole
          ? ` · ${getAttendanceRoleLabel(openWorkUnit.attendanceRole)}`
          : "";
        eligible.push({
          employee,
          isUnassigned: false,
          statusLabel: `Aktif di ${unitCode}${roleText}`,
          activeUnitCode: unitCode,
        });
      } else {
        eligible.push({
          employee,
          isUnassigned: true,
          statusLabel: isGeneralTerminal ? "Sudah absen awal" : "Belum dibagi",
          activeUnitCode: null,
        });
      }
    }

    // Sort: unassigned first, then alphabetically by name
    eligible.sort((a, b) => {
      if (a.isUnassigned !== b.isUnassigned) {
        return a.isUnassigned ? -1 : 1;
      }
      return a.employee.name.localeCompare(b.employee.name, "id-ID");
    });

    return {
      eligibleMorningEmployees: eligible,
      checkedOutEmployeeIds: checkedOut,
      morningAttendedEmployeeIds: morningAttended,
      allRealEmployees: realEmployees,
    };
  }, [data.attendance, data.employees, enableNameSearch, isCheckOutMode, isGeneralTerminal, today]);

  const normalizedSearchQuery = barcode.trim().toLocaleLowerCase();
  const filteredNameSuggestions = useMemo(() => {
    if (!enableNameSearch) return [];
    if (!normalizedSearchQuery) return eligibleMorningEmployees;
    return eligibleMorningEmployees.filter(({ employee, statusLabel }) => {
      const haystack = `${employee.name} ${employee.id} ${employee.barcode} ${statusLabel}`
        .toLocaleLowerCase();
      return haystack.includes(normalizedSearchQuery);
    });
  }, [eligibleMorningEmployees, enableNameSearch, normalizedSearchQuery]);

  // Helpful diagnostic hint when typed name/ID matches a real employee who is not eligible in current mode
  const blockedNameHint = useMemo(() => {
    if (
      !enableNameSearch ||
      !normalizedSearchQuery ||
      filteredNameSuggestions.length > 0
    ) {
      return null;
    }
    const matchedReal = allRealEmployees.find(
      (emp) =>
        emp.name.toLocaleLowerCase().includes(normalizedSearchQuery) ||
        emp.id.toLocaleLowerCase().includes(normalizedSearchQuery) ||
        emp.barcode.toLocaleLowerCase().includes(normalizedSearchQuery),
    );
    if (!matchedReal) return null;
    if (checkedOutEmployeeIds.has(matchedReal.id)) {
      return `${matchedReal.name} (${matchedReal.id}) sudah melakukan Absen Pulang hari ini.`;
    }
    if (isGeneralTerminal && !isCheckOutMode && morningAttendedEmployeeIds.has(matchedReal.id)) {
      return `${matchedReal.name} (${matchedReal.id}) sudah melakukan Absensi Awal hari ini.`;
    }
    return `${matchedReal.name} (${matchedReal.id}) belum melakukan Absensi Awal hari ini.`;
  }, [
    allRealEmployees,
    checkedOutEmployeeIds,
    enableNameSearch,
    filteredNameSuggestions.length,
    isCheckOutMode,
    isGeneralTerminal,
    morningAttendedEmployeeIds,
    normalizedSearchQuery,
  ]);

  // Close suggestions dropdown on outside click
  useEffect(() => {
    if (!dropdownOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        comboboxRef.current &&
        event.target instanceof Node &&
        !comboboxRef.current.contains(event.target)
      ) {
        setDropdownOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [dropdownOpen]);

  const selectEmployeeFromList = useCallback(
    (item: (typeof eligibleMorningEmployees)[number]) => {
      setSelectedEmployee({
        id: item.employee.id,
        name: item.employee.name,
        barcode: item.employee.barcode,
        statusLabel: item.statusLabel,
      });
      setBarcode(item.employee.name);
      setDropdownOpen(false);
      setHighlightedIndex(-1);
      setFeedback(null);
    },
    [],
  );
  const hasPositionSelector = Boolean(
    positionOptions && positionOptions.length > 0 && onSelectTerminal,
  );
  const categorizedAttendance = usesAttendanceRole(terminal.productionTypeId);
  const controlsDisabled =
    !ready || Boolean(persistenceError) || scanning || cameraActive;

  const productionLineOptions = (positionOptions ?? []).filter((option) =>
    usesAttendanceRole(option.terminal.productionTypeId),
  );
  const otherJobOptions = (positionOptions ?? []).filter(
    (option) => !usesAttendanceRole(option.terminal.productionTypeId),
  );
  const selectedProductionLineId =
    hasPositionSelector && categorizedAttendance ? terminal.id : "";
  const activePositionOption = positionOptions?.find(
    (option) => option.terminal.id === terminal.id,
  );
  const isActivePositionDisabled = Boolean(activePositionOption?.disabled);
  const productionJobOrder: AttendanceRole[] = [
    "packing",
    "tumpah",
    "pallet_output",
    "machine_operator",
  ];
  const orderedProductionRoles = productionJobOrder
    .map((roleValue) =>
      attendanceRoleOptions.find((option) => option.value === roleValue),
    )
    .filter(
      (
        option,
      ): option is (typeof attendanceRoleOptions)[number] => Boolean(option),
    );
  const selectedJobValue = hasPositionSelector
    ? selectedProductionLineId
      ? attendanceRole
        ? `role:${attendanceRole}`
        : ""
      : activePositionOption && !activePositionOption.disabled
        ? `term:${activePositionOption.terminal.id}`
        : ""
    : "";

  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
  }, []);

  const submitBarcode = useCallback(
    async (value: string, focusInput = true) => {
      if (isActivePositionDisabled && !isCheckOutMode) {
        setFeedback({
          success: false,
          message:
            "Terminal posisi ini belum aktif di database. Jalankan migrasi SQL terlebih dahulu.",
        });
        return;
      }
      if (categorizedAttendance && !isCheckOutMode && !attendanceRole) {
        setFeedback({
          success: false,
          message: hasPositionSelector
            ? "Pilih pekerjaan (Packing / Tumpah / Pallet hasil / Operator mesin) sebelum memindai barcode."
            : "Pilih kategori absensi sebelum memindai barcode.",
        });
        return;
      }
      const scannedBarcode = value.trim();
      if (!scannedBarcode || scanInProgressRef.current) {
        setFeedback({
          success: false,
          message: "Pindai barcode pegawai terlebih dahulu.",
        });
        if (focusInput) inputRef.current?.focus();
        return;
      }

      scanInProgressRef.current = true;
      setScanning(true);
      try {
        const effectiveTerminalId =
          isCheckOutMode && isActivePositionDisabled
            ? (positionOptions?.find((opt) => !opt.disabled)?.terminal.id ??
              terminal.id)
            : terminal.id;
        const result = await recordAttendance(
          scannedBarcode,
          effectiveTerminalId,
          categorizedAttendance && !isCheckOutMode
            ? attendanceRole || undefined
            : undefined,
          supportsCheckInOut ? attendanceType : undefined,
          categorizedAttendance && !isCheckOutMode && workMachine.trim()
            ? workMachine.trim()
            : undefined,
        );
        setFeedback(result);
        if (result.success) {
          setBarcode("");
          setSelectedEmployee(null);
          setDropdownOpen(false);
          setHighlightedIndex(-1);
          if (result.record) onSaved?.(result.record);
        }
      } catch (error) {
        setFeedback({
          success: false,
          message:
            error instanceof Error ? error.message : "Scan gagal disimpan.",
        });
      } finally {
        scanInProgressRef.current = false;
        setScanning(false);
        if (focusInput) inputRef.current?.focus();
      }
    },
    [
      isActivePositionDisabled,
      attendanceRole,
      attendanceType,
      categorizedAttendance,
      hasPositionSelector,
      isCheckOutMode,
      supportsCheckInOut,
      onSaved,
      positionOptions,
      recordAttendance,
      terminal.id,
      workMachine,
    ],
  );

  const submitScan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const rawValue = (inputRef.current?.value ?? barcode).trim();
    if (enableNameSearch) {
      // Option B (2-click safe): if user selected an employee from the combobox, submit their barcode
      if (
        selectedEmployee &&
        (rawValue.toLocaleLowerCase() ===
          selectedEmployee.name.toLocaleLowerCase() ||
          rawValue.toLocaleUpperCase() ===
            selectedEmployee.id.toLocaleUpperCase() ||
          rawValue.toLocaleUpperCase() ===
            selectedEmployee.barcode.toLocaleUpperCase())
      ) {
        await submitBarcode(selectedEmployee.barcode);
        return;
      }
      // If user typed an exact employee name or employee ID directly, resolve cleanly to their barcode
      const exactMatch =
        eligibleMorningEmployees.find(
          (item) =>
            item.employee.name.toLocaleLowerCase() ===
              rawValue.toLocaleLowerCase() ||
            item.employee.id.toLocaleLowerCase() ===
              rawValue.toLocaleLowerCase(),
        ) ??
        allRealEmployees
          .filter(
            (emp) =>
              emp.name.toLocaleLowerCase() === rawValue.toLocaleLowerCase() ||
              emp.id.toLocaleLowerCase() === rawValue.toLocaleLowerCase(),
          )
          .map((employee) => ({ employee }))[0];
      if (exactMatch) {
        await submitBarcode(exactMatch.employee.barcode);
        return;
      }
    }
    await submitBarcode(rawValue);
  };

  // Global passive USB HID Keyboard Wedge capture (BioFinger NFC reader & USB barcode scanner)
  // Allows instant card tap on Samsung Galaxy Tab A9 or Desktop even when input box is not focused
  useEffect(() => {
    if (controlsDisabled) return;

    const handleGlobalWedgeKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() ?? "";
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const now = Date.now();
      if (wedgeBufferRef.current && now - wedgeLastKeyAtRef.current > 600) {
        wedgeBufferRef.current = "";
      }

      if (event.key === "Enter" || event.key === "Tab") {
        const buffered = wedgeBufferRef.current.trim();
        wedgeBufferRef.current = "";
        if (buffered.length >= 6) {
          event.preventDefault();
          void submitBarcode(buffered, false);
        }
        return;
      }

      if (event.key.length === 1 && /^[0-9a-zA-Z:;\-_]$/.test(event.key)) {
        wedgeBufferRef.current += event.key;
        wedgeLastKeyAtRef.current = now;
      }
    };

    window.addEventListener("keydown", handleGlobalWedgeKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalWedgeKeyDown);
  }, [controlsDisabled, submitBarcode]);

  useEffect(() => {
    if (!cameraActive) return;

    let active = true;
    let controls: IScannerControls | null = null;
    const startCameraReader = async () => {
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        if (!active) return;
        if (!videoRef.current)
          throw new Error("Pratinjau kamera tidak tersedia.");

        const reader = new BrowserMultiFormatReader();
        controls = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current,
          (result, _error, scanControls) => {
            if (!result || !active || cameraResultHandledRef.current) return;
            cameraResultHandledRef.current = true;
            scanControls.stop();
            scannerControlsRef.current = null;
            setCameraActive(false);
            void submitBarcode(result.getText(), false).finally(() => {
              cameraResultHandledRef.current = false;
            });
          },
        );
        scannerControlsRef.current = controls;
        if (!active) {
          controls.stop();
          scannerControlsRef.current = null;
        }
      } catch (error) {
        if (!active) return;
        setCameraError(getCameraErrorMessage(error));
        setCameraActive(false);
      }
    };

    void startCameraReader();
    return () => {
      active = false;
      controls?.stop();
      scannerControlsRef.current?.stop();
      scannerControlsRef.current = null;
    };
  }, [cameraActive, submitBarcode]);

  const openCamera = () => {
    setCameraError("");
    if (activePositionOption?.disabled && !isCheckOutMode) {
      setFeedback({
        success: false,
        message:
          "Terminal posisi ini belum aktif di database. Jalankan migrasi SQL terlebih dahulu.",
      });
      return;
    }
    if (categorizedAttendance && !isCheckOutMode && !attendanceRole) {
      setFeedback({
        success: false,
        message: hasPositionSelector
          ? "Pilih pekerjaan (Packing / Tumpah / Pallet hasil / Operator mesin) sebelum membuka kamera."
          : "Pilih kategori absensi sebelum membuka kamera.",
      });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        "Browser ini tidak mendukung kamera atau halaman tidak dibuka melalui HTTPS.",
      );
      return;
    }
    cameraResultHandledRef.current = false;
    setCameraActive(true);
  };

  const closeCamera = () => {
    scannerControlsRef.current?.stop();
    scannerControlsRef.current = null;
    setCameraActive(false);
  };

  const feedbackDuration = feedback?.record
    ? getAttendanceDurationMinutes(feedback.record)
    : null;

  return (
    <Card>
      <CardHeader
        title="Scan Barcode / Tap Kartu NFC"
        description={`Pindai barcode Code 128 atau tap kartu NFC BioFinger di ${terminal.location}.`}
        icon={
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-brand-100 bg-brand-50 text-brand-700">
            <Barcode size={20} />
          </span>
        }
        action={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="brand">
              <Nfc size={12} aria-hidden="true" />
              NFC Siap
            </Badge>
            {supportsCheckInOut && (
              <Badge tone={isCheckOutMode ? "info" : "success"} dot>
                {isCheckOutMode
                  ? "Mode Pulang"
                  : isGeneralTerminal
                    ? "Absensi Awal"
                    : "Mode Masuk"}
              </Badge>
            )}
          </div>
        }
      />

      <CardContent className="space-y-4">
        <form onSubmit={submitScan} className="space-y-4">
          {/* 1. Jenis Absensi (terminal Produksi & Absensi Awal) */}
          {supportsCheckInOut && (
            <fieldset disabled={controlsDisabled} className="space-y-1.5">
              <legend className="flex items-center gap-1 text-[13px] font-medium text-slate-700">
                <span>Jenis Absensi</span>
                <span className="text-red-600" aria-hidden="true">
                  *
                </span>
              </legend>
              <div
                role="radiogroup"
                aria-label="Jenis Absensi"
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
              >
                {attendanceEventOptions.map((option) => {
                  const selected = attendanceType === option.value;
                  const isCheckInOption = option.value === "check_in";
                  const Icon = isCheckInOption ? LogIn : LogOut;

                  return (
                    <label
                      key={option.value}
                      className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                        selected
                          ? isCheckInOption
                            ? "border-emerald-500 bg-emerald-50/80 text-emerald-950 ring-2 ring-emerald-100"
                            : "border-blue-500 bg-blue-50/80 text-blue-950 ring-2 ring-blue-100"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                      } ${controlsDisabled ? "cursor-not-allowed opacity-60" : ""}`}
                    >
                      <input
                        type="radio"
                        name={`attendance-type-${terminal.id}`}
                        value={option.value}
                        checked={selected}
                        disabled={controlsDisabled}
                        onChange={() => {
                          setAttendanceType(option.value);
                          setFeedback(null);
                          if (window.matchMedia("(pointer: fine)").matches) {
                            inputRef.current?.focus();
                          }
                        }}
                        className="sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border-2 transition-colors ${
                          selected
                            ? isCheckInOption
                              ? "border-emerald-600"
                              : "border-blue-600"
                            : "border-slate-300"
                        }`}
                      >
                        {selected && (
                          <span
                            className={`h-2 w-2 rounded-full ${
                              isCheckInOption ? "bg-emerald-600" : "bg-blue-600"
                            }`}
                          />
                        )}
                      </span>
                      <Icon
                        size={16}
                        aria-hidden="true"
                        className={`shrink-0 ${
                          selected
                            ? isCheckInOption
                              ? "text-emerald-700"
                              : "text-blue-700"
                            : "text-slate-400"
                        }`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold leading-tight">
                          {isCheckInOption ? "Masuk" : "Pulang"}
                        </span>
                        <span
                          className={`block text-[11px] leading-tight ${
                            selected
                              ? isCheckInOption
                                ? "text-emerald-700"
                                : "text-blue-700"
                              : "text-slate-500"
                          }`}
                        >
                          {isCheckInOption
                            ? isGeneralTerminal
                              ? "Check In · Absensi pagi sebelum 08:00"
                              : "Check In · Catat jam masuk"
                            : "Check Out · 1× scan semua produksi"}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          {/* 2 & 3. Mode Absen Produksi Terpadu: Dropdown 1 = Lini Produksi, Dropdown 2 = Pekerjaan */}
          {hasPositionSelector && onSelectTerminal && !isCheckOutMode ? (
            <>
              <FieldLabel label="Lini Produksi">
                <select
                  value={selectedProductionLineId}
                  onChange={(event) => {
                    const nextLineId = event.target.value;
                    setFeedback(null);
                    if (!nextLineId) {
                      setAttendanceRole("");
                      const firstOther =
                        otherJobOptions.find((opt) => !opt.disabled) ??
                        otherJobOptions[0];
                      if (firstOther) onSelectTerminal(firstOther.terminal.id);
                    } else {
                      if (!selectedProductionLineId) {
                        setAttendanceRole("");
                      }
                      onSelectTerminal(nextLineId);
                    }
                    if (window.matchMedia("(pointer: fine)").matches) {
                      inputRef.current?.focus();
                    }
                  }}
                  disabled={controlsDisabled}
                  className={`${controlBaseClass} min-h-11`}
                >
                  <option value="">
                    Tanpa lini produksi (Pekerjaan Lainnya)
                  </option>
                  {productionLineOptions.map((option) => (
                    <option
                      key={option.terminal.id}
                      value={option.terminal.id}
                      disabled={option.disabled}
                    >
                      {option.label} ({option.code})
                      {option.disabled ? " — perlu migrasi DB" : ""}
                    </option>
                  ))}
                </select>
              </FieldLabel>

              <FieldLabel label="Pekerjaan" required>
                <select
                  value={selectedJobValue}
                  onChange={(event) => {
                    const nextVal = event.target.value;
                    setFeedback(null);
                    if (nextVal.startsWith("role:")) {
                      const nextRole = nextVal.slice(5) as AttendanceRole;
                      setAttendanceRole(nextRole);
                    } else if (nextVal.startsWith("term:")) {
                      setAttendanceRole("");
                      onSelectTerminal(nextVal.slice(5));
                    } else {
                      setAttendanceRole("");
                    }
                    if (window.matchMedia("(pointer: fine)").matches) {
                      inputRef.current?.focus();
                    }
                  }}
                  disabled={controlsDisabled}
                  className={`${controlBaseClass} min-h-11`}
                >
                  <option
                    value=""
                    disabled={
                      !selectedProductionLineId &&
                      Boolean(activePositionOption && !activePositionOption.disabled)
                    }
                  >
                    {selectedProductionLineId
                      ? "Pilih pekerjaan produksi"
                      : "Pilih pekerjaan"}
                  </option>
                  <optgroup label="Pekerjaan Produksi">
                    {orderedProductionRoles.map((roleOption) => (
                      <option
                        key={roleOption.value}
                        value={`role:${roleOption.value}`}
                        disabled={!selectedProductionLineId}
                      >
                        {roleOption.label}
                        {!selectedProductionLineId
                          ? " — pilih lini produksi dulu"
                          : ""}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Pekerjaan Lainnya">
                    {otherJobOptions.map((option) => (
                      <option
                        key={option.terminal.id}
                        value={`term:${option.terminal.id}`}
                        disabled={
                          Boolean(option.disabled) ||
                          Boolean(selectedProductionLineId)
                        }
                      >
                        {option.label} ({option.code})
                        {option.disabled ? " — perlu migrasi DB" : ""}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </FieldLabel>
            </>
          ) : (
            categorizedAttendance &&
            !isCheckOutMode && (
              <FieldLabel label="Kategori absensi" required>
                <select
                  value={attendanceRole}
                  onChange={(event) => {
                    const selectedRole = attendanceRoleOptions.find(
                      (option) => option.value === event.target.value,
                    );
                    setAttendanceRole(selectedRole?.value ?? "");
                  }}
                  disabled={controlsDisabled}
                  className={`${controlBaseClass} min-h-11`}
                >
                  <option value="">Pilih kategori untuk scan ini</option>
                  {activeAttendanceRoleOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </FieldLabel>
            )
          )}

          {categorizedAttendance &&
            !isCheckOutMode &&
            attendanceRole &&
            attendanceRole !== "pallet_output" &&
            attendanceRole !== "pallet_material" && (
            <FieldLabel label="Mesin Kerja (Opsional — fleksibel, bisa diedit di laporan)">
              <div className="flex flex-col gap-2 sm:flex-row">
                <select
                  aria-label="Pilih mesin kerja opsional"
                  value={
                    workMachineOptionsForRole(attendanceRole).some(
                      (opt) => opt.value === workMachine,
                    )
                      ? workMachine
                      : ""
                  }
                  onChange={(event) => setWorkMachine(event.target.value)}
                  disabled={controlsDisabled}
                  className={`${controlBaseClass} min-h-10 sm:w-56`}
                >
                  <option value="">Belum ditentukan (fleksibel)</option>
                  {workMachineOptionsForRole(attendanceRole).map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  maxLength={40}
                  value={workMachine}
                  onChange={(event) => setWorkMachine(event.target.value)}
                  disabled={controlsDisabled}
                  placeholder={
                    attendanceRole === "packing"
                      ? "Atau ketik manual (mis. MJ1, MJ2)"
                      : "Atau ketik manual (mis. M1, M2)"
                  }
                  className={`${controlBaseClass} min-h-10 flex-1`}
                />
              </div>
            </FieldLabel>
          )}

          {isGeneralTerminal && !isCheckOutMode && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
              <strong>Absensi Awal — Seluruh Pegawai (Sebelum 08:00 WITA):</strong>{" "}
              pindai barcode, tap kartu NFC, atau{" "}
              <strong>ketik nama / ID pegawai</strong> secara manual saat tiba
              sebelum dibagi ke lini produksi. Ketepatan waktu (batas 08:15)
              otomatis dihitung dari absen ini.
            </div>
          )}

          {isCheckOutMode && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900">
              <strong>Absen Pulang 1× untuk Semua Produksi:</strong> pegawai
              cukup scan pulang sekali di terminal produksi mana saja (atau
              terminal Absensi Awal), dan seluruh sesi aktif hari ini otomatis
              tercatat keluar.
            </div>
          )}

          {/* 3. Input / Scanner Barcode, Kartu NFC & Pilih Nama Pegawai (Sudah Absensi Awal) */}
          <div ref={comboboxRef} className="relative space-y-2">
            <div className="relative flex items-center">
              <input
                ref={inputRef}
                autoComplete="off"
                value={barcode}
                onClick={() => {
                  if (enableNameSearch) {
                    setDropdownOpen(true);
                  }
                }}
                onChange={(event) => {
                  const nextVal = event.target.value;
                  setBarcode(nextVal);
                  setSelectedEmployee(null);
                  if (enableNameSearch) {
                    setDropdownOpen(true);
                    setHighlightedIndex(-1);
                  }
                }}
                onKeyDown={(event) => {
                  if (!enableNameSearch) return;
                  if (event.key === "Escape") {
                    setDropdownOpen(false);
                    setHighlightedIndex(-1);
                    return;
                  }
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setDropdownOpen(true);
                    if (filteredNameSuggestions.length > 0) {
                      setHighlightedIndex((prev) =>
                        prev < filteredNameSuggestions.length - 1 ? prev + 1 : 0,
                      );
                    }
                    return;
                  }
                  if (event.key === "ArrowUp") {
                    event.preventDefault();
                    if (filteredNameSuggestions.length > 0) {
                      setHighlightedIndex((prev) =>
                        prev > 0 ? prev - 1 : filteredNameSuggestions.length - 1,
                      );
                    }
                    return;
                  }
                  if (
                    event.key === "Enter" &&
                    dropdownOpen &&
                    highlightedIndex >= 0 &&
                    filteredNameSuggestions[highlightedIndex]
                  ) {
                    // Option B: Enter on highlighted dropdown item selects it first (user confirms with Catat Absen)
                    event.preventDefault();
                    selectEmployeeFromList(
                      filteredNameSuggestions[highlightedIndex],
                    );
                  }
                }}
                disabled={controlsDisabled}
                placeholder={
                  supportsCheckInOut
                    ? isCheckOutMode
                      ? "Ketik nama / ID pegawai, pilih dari daftar, scan barcode, atau tap NFC untuk PULANG..."
                      : isGeneralTerminal
                        ? "Ketik nama / ID pegawai, scan barcode, atau tap NFC untuk ABSENSI AWAL..."
                        : "Ketik nama / ID pegawai, pilih pegawai, scan barcode, atau tap NFC..."
                    : "Siap menerima scan barcode USB atau tap kartu NFC..."
                }
                aria-label={
                  enableNameSearch
                    ? "Ketik nama atau ID pegawai, scan barcode, atau tap kartu NFC"
                    : "Input barcode atau kartu NFC pegawai"
                }
                className={`w-full rounded-xl border-2 bg-white py-4 pl-4 font-mono text-lg font-semibold tracking-wide text-slate-900 transition-colors placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-4 disabled:bg-slate-50 sm:text-xl ${
                  enableNameSearch ? "pr-20" : "pr-4"
                } ${
                  supportsCheckInOut
                    ? isCheckOutMode
                      ? "border-blue-300 focus:border-blue-600 focus:ring-blue-100"
                      : "border-emerald-300 focus:border-emerald-600 focus:ring-emerald-100"
                    : "border-brand-200 focus:border-brand-600 focus:ring-brand-100"
                }`}
              />

              {enableNameSearch && (
                <div className="absolute right-2.5 flex items-center gap-1">
                  {barcode && (
                    <button
                      type="button"
                      disabled={controlsDisabled}
                      onClick={() => {
                        setBarcode("");
                        setSelectedEmployee(null);
                        setHighlightedIndex(-1);
                        inputRef.current?.focus();
                      }}
                      aria-label="Hapus input"
                      className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X size={16} />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={controlsDisabled}
                    onClick={() => {
                      setDropdownOpen((prev) => !prev);
                      setHighlightedIndex(-1);
                    }}
                    aria-label={
                      isGeneralTerminal && !isCheckOutMode
                        ? "Tampilkan daftar pegawai yang belum Absensi Awal"
                        : "Tampilkan daftar pegawai yang sudah Absensi Awal"
                    }
                    title={
                      isGeneralTerminal && !isCheckOutMode
                        ? "Pilih pegawai untuk Absensi Awal hari ini"
                        : "Pilih pegawai yang sudah Absensi Awal hari ini"
                    }
                    className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                  >
                    <ChevronDown
                      size={17}
                      className={`transition-transform ${
                        dropdownOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                </div>
              )}
            </div>

            {enableNameSearch && selectedEmployee && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <UserCheck size={14} className="text-emerald-600" />
                  Pegawai terpilih:{" "}
                  <strong>{selectedEmployee.name}</strong> (
                  <span className="font-mono">{selectedEmployee.id}</span> ·{" "}
                  {selectedEmployee.statusLabel}) — klik{" "}
                  <strong>
                    {isCheckOutMode
                      ? "Catat Absen Pulang"
                      : isGeneralTerminal
                        ? "Catat Absensi Awal"
                        : "Catat Absen Masuk"}
                  </strong>{" "}
                  untuk menyimpan.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedEmployee(null);
                    setBarcode("");
                    setDropdownOpen(true);
                    inputRef.current?.focus();
                  }}
                  className="font-semibold text-emerald-800 underline underline-offset-2 hover:text-emerald-950"
                >
                  Ganti
                </button>
              </div>
            )}

            {enableNameSearch && dropdownOpen && !controlsDisabled && (
              <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/90 px-3.5 py-2 text-[11px] font-semibold text-slate-500">
                  <span>
                    {isGeneralTerminal && !isCheckOutMode
                      ? `Pegawai belum Absensi Awal hari ini (${filteredNameSuggestions.length} dari ${eligibleMorningEmployees.length})`
                      : `Pegawai sudah Absensi Awal hari ini (${filteredNameSuggestions.length} dari ${eligibleMorningEmployees.length})`}
                  </span>
                  <span className="hidden sm:inline">
                    Klik nama lalu konfirmasi
                  </span>
                </div>

                {filteredNameSuggestions.length > 0 ? (
                  <ul
                    role="listbox"
                    aria-label="Daftar pegawai yang sudah Absensi Awal hari ini"
                    className="max-h-64 divide-y divide-slate-100 overflow-y-auto"
                  >
                    {filteredNameSuggestions.map((item, idx) => {
                      const isHighlighted = idx === highlightedIndex;
                      const isSelected =
                        selectedEmployee?.id === item.employee.id;
                      return (
                        <li key={item.employee.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onMouseEnter={() => setHighlightedIndex(idx)}
                            onClick={() => selectEmployeeFromList(item)}
                            className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                              isSelected
                                ? "bg-emerald-50/90"
                                : isHighlighted
                                  ? "bg-brand-50/70"
                                  : "hover:bg-slate-50"
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {item.employee.name}
                              </p>
                              <p className="truncate font-mono text-[11px] text-slate-500">
                                {item.employee.id} · {item.employee.role}
                              </p>
                            </div>
                            <Badge
                              tone={item.isUnassigned ? "warning" : "success"}
                              dot
                            >
                              {item.statusLabel}
                            </Badge>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="px-4 py-5 text-center text-xs text-slate-500">
                    {blockedNameHint ? (
                      <p className="font-semibold text-amber-800">
                        {blockedNameHint}
                      </p>
                    ) : eligibleMorningEmployees.length === 0 ? (
                      <p>
                        {isGeneralTerminal && !isCheckOutMode ? (
                          <>
                            Seluruh pegawai aktif sudah melakukan{" "}
                            <strong>Absensi Awal</strong> hari ini.
                          </>
                        ) : (
                          <>
                            Belum ada pegawai yang melakukan{" "}
                            <strong>Absensi Awal</strong> (atau semua sudah
                            pulang) hari ini.
                          </>
                        )}
                      </p>
                    ) : (
                      <p>
                        {isGeneralTerminal && !isCheckOutMode
                          ? `Tidak ada pegawai (belum Absensi Awal) cocok dengan "${barcode}".`
                          : `Tidak ada pegawai (yang sudah Absensi Awal) cocok dengan "${barcode}".`}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {supportsCheckInOut ? (
              <Button
                type="submit"
                variant={isCheckOutMode ? "primary" : "success"}
                size="lg"
                fullWidth
                disabled={controlsDisabled}
                className={
                  isCheckOutMode
                    ? "bg-blue-600 hover:bg-blue-700 active:bg-blue-800"
                    : undefined
                }
              >
                {isCheckOutMode ? <LogOut size={17} /> : <LogIn size={17} />}
                {scanning
                  ? "Menyimpan scan..."
                  : isCheckOutMode
                    ? "Catat Absen Pulang"
                    : isGeneralTerminal
                      ? "Catat Absensi Awal"
                      : "Catat Absen Masuk"}
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                disabled={controlsDisabled}
              >
                <Barcode size={17} />
                {scanning ? "Menyimpan scan..." : "Catat Hasil Scan"}
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              size="lg"
              fullWidth
              onClick={openCamera}
              disabled={controlsDisabled}
            >
              <Camera size={17} /> Scan dengan Kamera
            </Button>
          </div>
        </form>

        {cameraActive && (
          <div className="rounded-xl border border-slate-200 bg-slate-950 p-3">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              aria-label="Pratinjau kamera untuk scan barcode"
              className="max-h-[60vh] w-full rounded-lg bg-black object-contain"
            />
            <p className="mt-3 text-center text-xs text-slate-200">
              Arahkan kamera ke barcode Code 128 pegawai
              {isProductionTerminal
                ? ` (${isCheckOutMode ? "Mode Pulang / Check Out" : "Mode Masuk / Check In"})`
                : ""}
              .
            </p>
            <Button
              variant="secondary"
              size="md"
              fullWidth
              onClick={closeCamera}
              className="mt-3"
            >
              Tutup Kamera
            </Button>
          </div>
        )}

        {cameraError && <Alert tone="warning">{cameraError}</Alert>}
        {persistenceError && <Alert tone="danger">{persistenceError}</Alert>}

        {feedback && (
          <Alert tone={feedback.success ? "success" : "warning"}>
            <p className="font-semibold">{feedback.message}</p>
            {feedback.record && (
              <p className="tabular mt-0.5 text-xs">
                {feedback.record.workDate} · Masuk{" "}
                {formatTime(getAttendanceCheckInAt(feedback.record))}
                {feedback.record.checkOutAt
                  ? ` · Pulang ${formatTime(feedback.record.checkOutAt)}`
                  : ""}
                {feedbackDuration !== null
                  ? ` · Durasi ${formatWorkDuration(feedbackDuration)}`
                  : ""}
                {` · ${terminal.id}`}
                {feedback.record.attendanceRole
                  ? ` · ${getAttendanceRoleLabel(feedback.record.attendanceRole)}`
                  : ""}
              </p>
            )}
          </Alert>
        )}

        <p className="rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs leading-5 text-slate-500">
          Mendukung scan barcode Code 128 maupun tap kartu NFC BioFinger (10 digit UID) yang sudah terdaftar di PGA NFC Studio. Scan hanya mencatat kehadiran operasional.
        </p>

        {testEmployee && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Badge tone="neutral">Barcode Uji Coba</Badge>
                <p className="mt-1.5 text-sm font-semibold text-slate-900">
                  {testEmployee.name} ·{" "}
                  <span className="font-mono text-xs text-slate-600">
                    {testEmployee.barcode}
                  </span>
                </p>
              </div>
              <DownloadBarcodeButton
                compact
                value={testEmployee.barcode}
                fileName={`${testEmployee.id}-${testEmployee.barcode}`}
              />
            </div>
            <div className="mt-3 max-w-xs rounded-lg border border-slate-200 bg-white p-2.5">
              <BarcodeGraphic value={testEmployee.barcode} />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
