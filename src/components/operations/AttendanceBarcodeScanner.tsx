"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import { Barcode, Camera } from "lucide-react";
import BarcodeGraphic from "@/components/operations/BarcodeGraphic";
import DownloadBarcodeButton from "@/components/operations/DownloadBarcodeButton";
import { useOperations } from "@/components/operations/OperationsProvider";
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
  attendanceRoleOptions,
  usesAttendanceRole,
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

export default function AttendanceBarcodeScanner({
  terminal,
  testEmployee,
  onSaved,
}: {
  terminal: AttendanceTerminal;
  testEmployee?: Employee;
  onSaved?: (record: AttendanceRecord) => void;
}) {
  const { ready, persistenceError, recordAttendance } = useOperations();
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerControlsRef = useRef<IScannerControls | null>(null);
  const scanInProgressRef = useRef(false);
  const cameraResultHandledRef = useRef(false);
  const [barcode, setBarcode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [attendanceRole, setAttendanceRole] = useState<AttendanceRole | "">("");
  const [feedback, setFeedback] = useState<{
    success: boolean;
    message: string;
    record?: AttendanceRecord;
  } | null>(null);
  const categorizedAttendance = usesAttendanceRole(terminal.productionTypeId);

  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
  }, []);

  const submitBarcode = useCallback(
    async (value: string, focusInput = true) => {
      if (categorizedAttendance && !attendanceRole) {
        setFeedback({
          success: false,
          message: "Pilih kategori absensi sebelum memindai barcode.",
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
        const result = await recordAttendance(
          scannedBarcode,
          terminal.id,
          categorizedAttendance ? attendanceRole || undefined : undefined,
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
      attendanceRole,
      categorizedAttendance,
      onSaved,
      recordAttendance,
      terminal.id,
    ],
  );

  const submitScan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await submitBarcode(barcode);
  };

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
    if (categorizedAttendance && !attendanceRole) {
      setFeedback({
        success: false,
        message: "Pilih kategori absensi sebelum membuka kamera.",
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

  return (
    <Card>
      <CardHeader
        title="Scan Barcode Pegawai"
        description={`Pindai barcode Code 128 menggunakan scanner USB atau kamera perangkat di ${terminal.location}.`}
        icon={
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-brand-100 bg-brand-50 text-brand-700">
            <Barcode size={20} />
          </span>
        }
      />

      <CardContent className="space-y-4">
        <form onSubmit={submitScan} className="space-y-3.5">
          {categorizedAttendance && (
            <FieldLabel label="Kategori absensi" required>
              <select
                value={attendanceRole}
                onChange={(event) => {
                  const selectedRole = attendanceRoleOptions.find(
                    (option) => option.value === event.target.value,
                  );
                  setAttendanceRole(selectedRole?.value ?? "");
                }}
                disabled={
                  !ready || Boolean(persistenceError) || scanning || cameraActive
                }
                className={`${controlBaseClass} min-h-11`}
              >
                <option value="">Pilih kategori untuk scan ini</option>
                {attendanceRoleOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </FieldLabel>
          )}

          <input
            ref={inputRef}
            autoComplete="off"
            value={barcode}
            onChange={(event) => setBarcode(event.target.value)}
            disabled={
              !ready || Boolean(persistenceError) || scanning || cameraActive
            }
            placeholder="Siap menerima barcode USB..."
            aria-label="Input barcode pegawai"
            className="w-full rounded-xl border-2 border-brand-200 bg-white px-4 py-4 font-mono text-lg font-semibold tracking-wide text-slate-900 transition-colors placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:bg-slate-50 sm:text-xl"
          />

          <div className="grid gap-2.5 sm:grid-cols-2">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              disabled={
                !ready || Boolean(persistenceError) || scanning || cameraActive
              }
            >
              <Barcode size={17} />
              {scanning ? "Menyimpan scan..." : "Catat Hasil Scan"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="lg"
              fullWidth
              onClick={openCamera}
              disabled={
                !ready || Boolean(persistenceError) || scanning || cameraActive
              }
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
              Arahkan kamera ke barcode Code 128 pegawai.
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
                {feedback.record.workDate} ·{" "}
                {formatTime(feedback.record.scannedAt)} · {terminal.id}
                {feedback.record.attendanceRole
                  ? ` · ${getAttendanceRoleLabel(feedback.record.attendanceRole)}`
                  : ""}
              </p>
            )}
          </Alert>
        )}

        <p className="rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs leading-5 text-slate-500">
          Scan barcode hanya mencatat kehadiran operasional dan bukan verifikasi identitas fisik. Kamera memerlukan izin browser dan koneksi HTTPS.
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
