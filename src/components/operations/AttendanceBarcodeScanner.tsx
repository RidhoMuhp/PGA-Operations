"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import { Barcode, Camera, LogIn, LogOut, Nfc } from "lucide-react";
import BarcodeGraphic from "@/components/operations/BarcodeGraphic";
import DownloadBarcodeButton from "@/components/operations/DownloadBarcodeButton";
import { useOperations } from "@/components/operations/OperationsProvider";
import {
  formatWorkDuration,
  getAttendanceCheckInAt,
  getAttendanceDurationMinutes,
  workMachineOptionsForRole,
} from "@/lib/attendance";
import {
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
  const { ready, persistenceError, recordAttendance } = useOperations();
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerControlsRef = useRef<IScannerControls | null>(null);
  const scanInProgressRef = useRef(false);
  const cameraResultHandledRef = useRef(false);
  const wedgeBufferRef = useRef("");
  const wedgeLastKeyAtRef = useRef(0);
  const [barcode, setBarcode] = useState("");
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
  const hasPositionSelector = Boolean(
    positionOptions && positionOptions.length > 0 && onSelectTerminal,
  );
  const categorizedAttendance = usesAttendanceRole(terminal.productionTypeId);
  const isCheckOutMode = supportsCheckInOut && attendanceType === "check_out";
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
    "pallet_material",
    "machine_operator",
    "technician",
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
            ? "Pilih pekerjaan (Packing / Tumpah / Pallet hasil / Pallet bahan baku / Operator mesin / Teknisi) sebelum memindai barcode."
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
          ? "Pilih pekerjaan (Staf produksi / Operator mesin / Teknisi) sebelum membuka kamera."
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
              pindai barcode seluruh pegawai saat tiba sebelum dibagi ke lini
              produksi. Ketepatan waktu (batas 08:15) otomatis dihitung dari
              scan ini.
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

          {/* 3. Input / Scanner Barcode & Kartu NFC Pekerja */}
          <input
            ref={inputRef}
            autoComplete="off"
            value={barcode}
            onChange={(event) => setBarcode(event.target.value)}
            disabled={controlsDisabled}
            placeholder={
              supportsCheckInOut
                ? isCheckOutMode
                  ? "Scan barcode atau tap kartu NFC untuk PULANG (Check Out)..."
                  : isGeneralTerminal
                    ? "Scan barcode atau tap kartu NFC untuk ABSENSI AWAL..."
                    : "Scan barcode atau tap kartu NFC untuk MASUK (Check In)..."
                : "Siap menerima scan barcode USB atau tap kartu NFC..."
            }
            aria-label="Input barcode atau kartu NFC pegawai"
            className={`w-full rounded-xl border-2 bg-white px-4 py-4 font-mono text-lg font-semibold tracking-wide text-slate-900 transition-colors placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-4 disabled:bg-slate-50 sm:text-xl ${
              supportsCheckInOut
                ? isCheckOutMode
                  ? "border-blue-300 focus:border-blue-600 focus:ring-blue-100"
                  : "border-emerald-300 focus:border-emerald-600 focus:ring-emerald-100"
                : "border-brand-200 focus:border-brand-600 focus:ring-brand-100"
            }`}
          />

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
