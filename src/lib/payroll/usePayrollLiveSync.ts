"use client";

import { useEffect, useRef } from "react";

export const PAYROLL_AUTO_REFRESH_INTERVAL_MS = 30 * 60 * 1000; // 30 menit
const PAYROLL_SYNC_CHANNEL = "pga-payroll-sync";
const PAYROLL_SYNC_STORAGE_KEY = "pga_payroll_source_updated_at";
const FOCUS_REFRESH_COOLDOWN_MS = 5_000;

/**
 * Broadcasts a lightweight signal whenever Absensi Produksi or Production Reports
 * are created/updated/deleted so any open Penggajian tab refreshes immediately.
 */
export function notifyPayrollSourceUpdated(reason = "attendance_updated"): void {
  if (typeof window === "undefined") return;
  const payload = { reason, at: Date.now() };
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(PAYROLL_SYNC_CHANNEL);
      channel.postMessage(payload);
      channel.close();
    }
  } catch {
    // BroadcastChannel unavailable in this browser context
  }
  try {
    window.localStorage.setItem(
      PAYROLL_SYNC_STORAGE_KEY,
      JSON.stringify(payload),
    );
  } catch {
    // localStorage unavailable or quota restricted
  }
}

/**
 * Keeps Penggajian pages synchronized in realtime when pembagian kerja / absensi
 * changes in another tab or before switching back, plus auto-updates every 30 minutes.
 */
export function usePayrollRealtimeSync(
  onRefresh: () => void,
  enabled = true,
): void {
  const onRefreshRef = useRef(onRefresh);
  const lastFocusRefreshRef = useRef(0);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    const triggerImmediate = () => {
      lastFocusRefreshRef.current = Date.now();
      onRefreshRef.current();
    };

    const triggerThrottledFocus = () => {
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < FOCUS_REFRESH_COOLDOWN_MS) return;
      lastFocusRefreshRef.current = now;
      onRefreshRef.current();
    };

    // 1. Periodic auto-update every 30 minutes
    const intervalId = window.setInterval(() => {
      onRefreshRef.current();
    }, PAYROLL_AUTO_REFRESH_INTERVAL_MS);

    // 2. Realtime cross-tab broadcast from Absensi Produksi / Laporan Produksi
    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel(PAYROLL_SYNC_CHANNEL);
        channel.onmessage = () => {
          triggerImmediate();
        };
      }
    } catch {
      channel = null;
    }

    // 3. Fallback cross-tab listener via localStorage event
    const handleStorage = (event: StorageEvent) => {
      if (event.key === PAYROLL_SYNC_STORAGE_KEY) {
        triggerImmediate();
      }
    };

    // 4. Refresh when returning to the Payroll tab/window
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        triggerThrottledFocus();
      }
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", triggerThrottledFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      channel?.close();
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", triggerThrottledFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [enabled]);
}

export function formatSyncClockWita(isoTimestamp?: string | null): string {
  if (!isoTimestamp) return "—";
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.valueOf())) return "—";
  return `${new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Makassar",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(parsed)
    .replace(".", ":")} WITA`;
}
