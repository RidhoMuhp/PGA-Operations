"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface StoredDraftEnvelope<T> {
  version: 1;
  savedAt: string;
  data: T;
}

const DRAFT_KEY_PREFIX = "pga_form_draft_v1:";

export function formatDraftClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.valueOf())) return "";
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function readRawDraft<T>(
  fullKey: string,
  isValidDraft?: (value: unknown) => value is T,
): StoredDraftEnvelope<T> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(fullKey);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("version" in parsed) ||
      (parsed as { version: unknown }).version !== 1 ||
      !("savedAt" in parsed) ||
      typeof (parsed as { savedAt: unknown }).savedAt !== "string" ||
      !("data" in parsed)
    ) {
      return null;
    }
    const candidate = (parsed as { data: unknown }).data;
    if (isValidDraft && !isValidDraft(candidate)) {
      return null;
    }
    return parsed as StoredDraftEnvelope<T>;
  } catch {
    return null;
  }
}

function writeRawDraft<T>(fullKey: string, data: T): string | null {
  if (typeof window === "undefined") return null;
  const savedAt = new Date().toISOString();
  const envelope: StoredDraftEnvelope<T> = {
    version: 1,
    savedAt,
    data,
  };
  try {
    window.localStorage.setItem(fullKey, JSON.stringify(envelope));
    return savedAt;
  } catch {
    return null;
  }
}

function removeRawDraft(fullKey: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(fullKey);
  } catch {
    // Ignore storage access errors
  }
}

export interface UseFormDraftAutoSaveOptions<T> {
  /** Unique draft key per form type & report id (e.g. "production:maizena-rk:new"). */
  storageKey: string;
  /** Current serializable form snapshot. */
  state: T;
  /** True once the user has modified any field in this session. */
  dirty: boolean;
  /** Called once on mount if a previously auto-saved draft exists in localStorage. */
  onRestore: (draft: T) => void;
  /** Optional runtime guard to reject incompatible stale drafts. */
  isValidDraft?: (value: unknown) => value is T;
  /** Debounce duration in milliseconds (default: 350ms). */
  debounceMs?: number;
}

export interface UseFormDraftAutoSaveResult {
  /** ISO timestamp of the latest auto-saved draft, or null if none. */
  savedAt: string | null;
  /** True when this session restored values from a previously auto-saved draft. */
  restored: boolean;
  /** Immediately flush current state into localStorage (e.g. before clicking Kembali). */
  flushDraft: () => void;
  /** Remove the local auto-saved draft (e.g. after DB save/submit or Reset Draft). */
  clearDraft: () => void;
}

/**
 * Automatically saves form state to browser localStorage as a local draft on edits
 * and flushes immediately on unmount / pagehide (including when clicking Kembali),
 * without submitting the report to the server.
 */
export function useFormDraftAutoSave<T>({
  storageKey,
  state,
  dirty,
  onRestore,
  isValidDraft,
  debounceMs = 350,
}: UseFormDraftAutoSaveOptions<T>): UseFormDraftAutoSaveResult {
  const fullKey = `${DRAFT_KEY_PREFIX}${storageKey}`;
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);

  const hydratedRef = useRef(false);
  const clearedRef = useRef(false);
  const latestStateRef = useRef(state);
  const dirtyRef = useRef(dirty);
  const hasSavedDraftRef = useRef(false);
  const onRestoreRef = useRef(onRestore);
  const isValidDraftRef = useRef(isValidDraft);

  useEffect(() => {
    latestStateRef.current = state;
    dirtyRef.current = dirty;
    onRestoreRef.current = onRestore;
    isValidDraftRef.current = isValidDraft;
    if (dirty) {
      clearedRef.current = false;
    }
  }, [dirty, isValidDraft, onRestore, state]);

  // Hydrate once per storageKey on client mount
  useEffect(() => {
    hydratedRef.current = false;
    clearedRef.current = false;
    const existing = readRawDraft<T>(fullKey, isValidDraftRef.current);
    if (existing) {
      hasSavedDraftRef.current = true;
      onRestoreRef.current(existing.data);
      queueMicrotask(() => {
        setSavedAt(existing.savedAt);
        setRestored(true);
      });
    } else {
      hasSavedDraftRef.current = false;
      queueMicrotask(() => {
        setSavedAt(null);
        setRestored(false);
      });
    }
    hydratedRef.current = true;
  }, [fullKey]);

  const flushDraft = useCallback(() => {
    if (!hydratedRef.current || clearedRef.current) return;
    if (!dirtyRef.current && !hasSavedDraftRef.current) return;
    const nextSavedAt = writeRawDraft(fullKey, latestStateRef.current);
    if (nextSavedAt) {
      hasSavedDraftRef.current = true;
      setSavedAt(nextSavedAt);
    }
  }, [fullKey]);

  const clearDraft = useCallback(() => {
    clearedRef.current = true;
    hasSavedDraftRef.current = false;
    removeRawDraft(fullKey);
    setSavedAt(null);
    setRestored(false);
  }, [fullKey]);

  // Debounced auto-save whenever form state changes and user has made edits
  useEffect(() => {
    if (!hydratedRef.current || clearedRef.current) return;
    if (!dirty && !hasSavedDraftRef.current) return;
    const timer = window.setTimeout(() => {
      const nextSavedAt = writeRawDraft(fullKey, latestStateRef.current);
      if (nextSavedAt) {
        hasSavedDraftRef.current = true;
        setSavedAt(nextSavedAt);
      }
    }, debounceMs);
    return () => window.clearTimeout(timer);
  }, [debounceMs, dirty, fullKey, state]);

  // Flush synchronously on pagehide / beforeunload and component unmount (e.g. clicking Kembali)
  useEffect(() => {
    const flushNow = () => {
      if (!hydratedRef.current || clearedRef.current) return;
      if (!dirtyRef.current && !hasSavedDraftRef.current) return;
      writeRawDraft(fullKey, latestStateRef.current);
    };
    window.addEventListener("pagehide", flushNow);
    window.addEventListener("beforeunload", flushNow);
    return () => {
      window.removeEventListener("pagehide", flushNow);
      window.removeEventListener("beforeunload", flushNow);
      flushNow();
    };
  }, [fullKey]);

  return { savedAt, restored, flushDraft, clearDraft };
}
