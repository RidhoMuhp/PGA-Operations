"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import { Barcode, Camera } from "lucide-react";
import BarcodeGraphic from "@/components/operations/BarcodeGraphic";
import DownloadBarcodeButton from "@/components/operations/DownloadBarcodeButton";
import { useOperations } from "@/components/operations/OperationsProvider";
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
  return attendanceRoleOptions.find((option) => option.value === role)?.label ?? "—";
}

function getCameraErrorMessage(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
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

  const submitBarcode = useCallback(async (value: string, focusInput = true) => {
    if (categorizedAttendance && !attendanceRole) {
      setFeedback({
        success: false,
        message: "Pilih kategori absensi sebelum memindai barcode.",
      });
      return;
    }
    const scannedBarcode = value.trim();
    if (!scannedBarcode || scanInProgressRef.current) {
      setFeedback({ success: false, message: "Pindai barcode pegawai terlebih dahulu." });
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
        message: error instanceof Error ? error.message : "Scan gagal disimpan.",
      });
    } finally {
      scanInProgressRef.current = false;
      setScanning(false);
      if (focusInput) inputRef.current?.focus();
    }
  }, [attendanceRole, categorizedAttendance, onSaved, recordAttendance, terminal.id]);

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
        if (!videoRef.current) throw new Error("Pratinjau kamera tidak tersedia.");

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
      setCameraError("Browser ini tidak mendukung kamera atau halaman tidak dibuka melalui HTTPS.");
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
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex items-start gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-800">
          <Barcode size={25} />
        </span>
        <div>
          <h3 className="text-lg font-bold text-slate-900">Scan barcode pegawai</h3>
          <p className="mt-1 text-sm leading-6 text-slate-500">
            Operator dapat memindai barcode Code 128 dengan kamera HP atau scanner USB.
            Hasil scan dicatat pada {terminal.location}.
          </p>
        </div>
      </div>

      <form onSubmit={submitScan} className="mt-6 space-y-3">
        {categorizedAttendance && (
          <label className="block text-sm font-semibold text-slate-700">
            Kategori absensi *
            <select
              value={attendanceRole}
              onChange={(event) => {
                const selectedRole = attendanceRoleOptions.find(
                  (option) => option.value === event.target.value,
                );
                setAttendanceRole(selectedRole?.value ?? "");
              }}
              disabled={!ready || Boolean(persistenceError) || scanning || cameraActive}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-3"
            >
              <option value="">Pilih kategori untuk scan ini</option>
              {attendanceRoleOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <input
          ref={inputRef}
          autoComplete="off"
          value={barcode}
          onChange={(event) => setBarcode(event.target.value)}
          disabled={!ready || Boolean(persistenceError) || scanning || cameraActive}
          placeholder="Siap menerima barcode USB..."
          aria-label="Input barcode pegawai"
          className="w-full rounded-2xl border-2 border-emerald-300 px-5 py-5 text-xl font-semibold tracking-wide text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100 disabled:bg-slate-50 sm:text-2xl"
        />
        <button
          type="submit"
          disabled={!ready || Boolean(persistenceError) || scanning || cameraActive}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3.5 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Barcode size={18} /> {scanning ? "Menyimpan scan..." : "Catat hasil scan"}
        </button>
        <button
          type="button"
          onClick={openCamera}
          disabled={!ready || Boolean(persistenceError) || scanning || cameraActive}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-3.5 text-sm font-bold text-emerald-900 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Camera size={18} /> Scan dengan kamera
        </button>
      </form>

      {cameraActive && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-950 p-3">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            aria-label="Pratinjau kamera untuk scan barcode"
            className="max-h-[60vh] w-full rounded-lg bg-black object-contain"
          />
          <p className="mt-3 text-center text-sm text-white">
            Arahkan kamera ke barcode pegawai.
          </p>
          <button
            type="button"
            onClick={closeCamera}
            className="mt-3 w-full rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-100"
          >
            Tutup kamera
          </button>
        </div>
      )}

      {cameraError && (
        <div role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {cameraError}
        </div>
      )}

      {persistenceError && (
        <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {persistenceError}
        </div>
      )}

      {feedback && (
        <div
          role={feedback.success ? "status" : "alert"}
          className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
            feedback.success
              ? "border-green-200 bg-green-50 text-green-950"
              : "border-amber-200 bg-amber-50 text-amber-950"
          }`}
        >
          <p className="font-semibold">{feedback.message}</p>
          {feedback.record && (
            <p className="mt-1 text-xs">
              {feedback.record.workDate} · {formatTime(feedback.record.scannedAt)} · {terminal.id}
              {feedback.record.attendanceRole
                ? ` · ${getAttendanceRoleLabel(feedback.record.attendanceRole)}`
                : ""}
            </p>
          )}
        </div>
      )}

      <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-500">
        Scan barcode hanya mencatat kehadiran dan bukan verifikasi identitas fisik. Kamera memerlukan izin browser dan koneksi HTTPS.
      </p>

      {testEmployee && (
        <div className="mt-4 rounded-xl border border-dashed border-emerald-300 bg-emerald-50 p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-emerald-900">Barcode uji coba</p>
          <p className="mt-1 text-sm font-semibold text-slate-800">
            {testEmployee.name} · {testEmployee.barcode}
          </p>
          <div className="mt-3 rounded-lg bg-white p-3">
            <BarcodeGraphic value={testEmployee.barcode} />
          </div>
          <div className="mt-3">
            <DownloadBarcodeButton
              value={testEmployee.barcode}
              fileName={`${testEmployee.id}-${testEmployee.barcode}`}
            />
          </div>
          <p className="mt-2 text-xs text-slate-600">
            Untuk mencoba kamera HP, cetak barcode atau tampilkan dari perangkat lain.
          </p>
        </div>
      )}
    </section>
  );
}
