"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

export interface StoredDraftEnvelope<T> {
  version: 1;
  savedAt: string;
  data: T;
}

export const DRAFT_KEY_PREFIX = "pga_form_draft_v1:";
const LOCAL_DRAFT_CHANGE_EVENT = "pga:form-draft-change";

function emitLocalDraftChange(): void {
  if (typeof window === "undefined") return;
  queueMicrotask(() => {
    try {
      window.dispatchEvent(new Event(LOCAL_DRAFT_CHANGE_EVENT));
    } catch {
      // Ignore event dispatch errors
    }
  });
}

export function formatDraftClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.valueOf())) return "";
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "";
  }
}

export function readStoredFormDraft<T>(
  storageKey: string,
  isValidDraft?: (value: unknown) => value is T,
  storage?: Pick<Storage, "getItem">,
): StoredDraftEnvelope<T> | null {
  const store =
    storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!store) return null;
  const fullKey = storageKey.startsWith(DRAFT_KEY_PREFIX)
    ? storageKey
    : `${DRAFT_KEY_PREFIX}${storageKey}`;
  try {
    const raw = store.getItem(fullKey);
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

export function writeStoredFormDraft<T>(
  storageKey: string,
  data: T,
  storage?: Pick<Storage, "setItem">,
): string | null {
  const store =
    storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!store) return null;
  const fullKey = storageKey.startsWith(DRAFT_KEY_PREFIX)
    ? storageKey
    : `${DRAFT_KEY_PREFIX}${storageKey}`;
  const savedAt = new Date().toISOString();
  const envelope: StoredDraftEnvelope<T> = {
    version: 1,
    savedAt,
    data,
  };
  try {
    store.setItem(fullKey, JSON.stringify(envelope));
    if (!storage) emitLocalDraftChange();
    return savedAt;
  } catch {
    return null;
  }
}

export function removeStoredFormDraft(
  storageKey: string,
  storage?: Pick<Storage, "removeItem">,
): void {
  const store =
    storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!store) return;
  const fullKey = storageKey.startsWith(DRAFT_KEY_PREFIX)
    ? storageKey
    : `${DRAFT_KEY_PREFIX}${storageKey}`;
  try {
    store.removeItem(fullKey);
    if (!storage) emitLocalDraftChange();
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Lists all valid auto-saved draft storage keys (without prefix) currently stored
 * in localStorage (e.g. "production:maizena-rk:new", "material-usage:new").
 */
export function listStoredFormDraftKeys(
  storage?: Pick<Storage, "length" | "key" | "getItem">,
): Set<string> {
  const result = new Set<string>();
  const store =
    storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!store) return result;
  try {
    for (let i = 0; i < store.length; i += 1) {
      const fullKey = store.key(i);
      if (!fullKey || !fullKey.startsWith(DRAFT_KEY_PREFIX)) continue;
      if (readStoredFormDraft(fullKey, undefined, store)) {
        result.add(fullKey.slice(DRAFT_KEY_PREFIX.length));
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return result;
}

const EMPTY_DRAFT_KEYS: ReadonlySet<string> = new Set();
let cachedDraftKeysFingerprint = "";
let cachedDraftKeysSet: ReadonlySet<string> = EMPTY_DRAFT_KEYS;

function getClientDraftKeysSnapshot(): ReadonlySet<string> {
  if (typeof window === "undefined") return EMPTY_DRAFT_KEYS;
  const keys = listStoredFormDraftKeys();
  const sorted = Array.from(keys).sort();
  const fingerprint = sorted.join("\u0000");
  if (fingerprint !== cachedDraftKeysFingerprint) {
    cachedDraftKeysFingerprint = fingerprint;
    cachedDraftKeysSet = sorted.length > 0 ? new Set(sorted) : EMPTY_DRAFT_KEYS;
  }
  return cachedDraftKeysSet;
}

function getServerDraftKeysSnapshot(): ReadonlySet<string> {
  return EMPTY_DRAFT_KEYS;
}

function subscribeLocalDraftKeys(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleVisibility = () => {
    if (document.visibilityState === "visible") onStoreChange();
  };
  window.addEventListener(LOCAL_DRAFT_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("focus", onStoreChange);
  document.addEventListener("visibilitychange", handleVisibility);
  return () => {
    window.removeEventListener(LOCAL_DRAFT_CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("focus", onStoreChange);
    document.removeEventListener("visibilitychange", handleVisibility);
  };
}

/**
 * Hydration-safe hook that reactively returns the set of active local draft
 * storageKeys (without prefix) in this browser.
 */
export function useLocalFormDraftKeys(): ReadonlySet<string> {
  return useSyncExternalStore(
    subscribeLocalDraftKeys,
    getClientDraftKeysSnapshot,
    getServerDraftKeysSnapshot,
  );
}

export interface UseFormDraftAutoSaveOptions<T> {
  /** Unique draft key per form type & report id (e.g. "production:maizena-rk:new"). */
  storageKey: string;
  /** Current serializable form snapshot. */
  state: T;
  /**
   * Optional hint that the user modified a field.
   * The hook also detects any diff against the initial baseline automatically,
   * so buttons/dropdowns that do not toggle `dirty` are still auto-saved.
   */
  dirty?: boolean;
  /** Called once on mount if a previously auto-saved draft exists in localStorage. */
  onRestore: (draft: T) => void;
  /** Optional runtime guard to reject incompatible stale drafts. */
  isValidDraft?: (value: unknown) => value is T;
}

export interface ClearDraftOptions {
  /**
   * Set to true when resetting the form in place ("Hapus Draft Lokal") so the
   * reset state becomes the clean baseline and future edits auto-save again.
   * Leave false/omitted after DB save/submit so unmount never re-saves.
   */
  resetBaseline?: boolean;
}

export interface UseFormDraftAutoSaveResult {
  /** ISO timestamp of the latest auto-saved draft, or null if none. */
  savedAt: string | null;
  /** True when this session restored values from a previously auto-saved draft. */
  restored: boolean;
  /** Immediately flush current state into localStorage (e.g. before clicking Kembali). */
  flushDraft: () => void;
  /** Remove the local auto-saved draft (e.g. after DB save/submit or Reset Draft). */
  clearDraft: (options?: ClearDraftOptions) => void;
  /**
   * Call immediately before a programmatic non-user state update (such as
   * attendance auto-fill) so that update becomes the clean baseline and is not
   * persisted as a user draft edit.
   */
  markSystemUpdate: () => void;
}

/**
 * Automatically persists form state to browser localStorage on every user edit
 * (synchronously on commit, with zero debounce loss) and restores it when the
 * user navigates back from another form or clicks Kembali — without submitting
 * the report to the server.
 */
export function useFormDraftAutoSave<T>({
  storageKey,
  state,
  dirty = false,
  onRestore,
  isValidDraft,
}: UseFormDraftAutoSaveOptions<T>): UseFormDraftAutoSaveResult {
  const fullKey = `${DRAFT_KEY_PREFIX}${storageKey}`;
  const stateJson = useMemo(() => safeStringify(state), [state]);

  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);

  const hydratedKeyRef = useRef<string | null>(null);
  const baselineJsonRef = useRef<string>("");
  const lastPersistedJsonRef = useRef<string | null>(null);
  const pendingRestoreRef = useRef(false);
  const pendingSystemUpdateRef = useRef(false);
  const systemUpdateFromJsonRef = useRef<string | null>(null);
  const clearedRef = useRef(false);

  const latestStateRef = useRef(state);
  const latestJsonRef = useRef(stateJson);
  const dirtyRef = useRef(dirty);
  const onRestoreRef = useRef(onRestore);
  const isValidDraftRef = useRef(isValidDraft);

  useEffect(() => {
    latestStateRef.current = state;
    latestJsonRef.current = stateJson;
    dirtyRef.current = dirty;
    onRestoreRef.current = onRestore;
    isValidDraftRef.current = isValidDraft;
  }, [dirty, isValidDraft, onRestore, state, stateJson]);

  // Hydrate once per storageKey on mount
  useEffect(() => {
    hydratedKeyRef.current = null;
    baselineJsonRef.current = latestJsonRef.current;
    clearedRef.current = false;
    pendingSystemUpdateRef.current = false;
    systemUpdateFromJsonRef.current = null;

    const existing = readStoredFormDraft<T>(fullKey, isValidDraftRef.current);
    if (existing) {
      const existingJson = safeStringify(existing.data);
      // If restored draft is already identical to initial baseline, no state diff commit will follow.
      pendingRestoreRef.current = existingJson !== baselineJsonRef.current;
      lastPersistedJsonRef.current = existingJson;
      onRestoreRef.current(existing.data);
      queueMicrotask(() => {
        setSavedAt(existing.savedAt);
        setRestored(true);
      });
    } else {
      pendingRestoreRef.current = false;
      lastPersistedJsonRef.current = null;
      queueMicrotask(() => {
        setSavedAt(null);
        setRestored(false);
      });
    }

    hydratedKeyRef.current = fullKey;
  }, [fullKey]);

  const markSystemUpdate = useCallback(() => {
    pendingSystemUpdateRef.current = true;
    systemUpdateFromJsonRef.current = latestJsonRef.current;
  }, []);

  const flushDraft = useCallback(() => {
    if (hydratedKeyRef.current !== fullKey) return;
    if (clearedRef.current || pendingRestoreRef.current) return;
    const currentJson = latestJsonRef.current;
    if (!currentJson || currentJson === lastPersistedJsonRef.current) return;
    if (
      lastPersistedJsonRef.current === null &&
      currentJson === baselineJsonRef.current &&
      !dirtyRef.current
    ) {
      return;
    }
    const nextSavedAt = writeStoredFormDraft(fullKey, latestStateRef.current);
    if (nextSavedAt) {
      lastPersistedJsonRef.current = currentJson;
      setSavedAt(nextSavedAt);
      setRestored(false);
    }
  }, [fullKey]);

  const clearDraft = useCallback(
    (options?: ClearDraftOptions) => {
      removeStoredFormDraft(fullKey);
      lastPersistedJsonRef.current = null;
      pendingRestoreRef.current = false;
      if (options?.resetBaseline) {
        clearedRef.current = false;
        pendingSystemUpdateRef.current = true;
        systemUpdateFromJsonRef.current = latestJsonRef.current;
      } else {
        clearedRef.current = true;
        pendingSystemUpdateRef.current = false;
        systemUpdateFromJsonRef.current = null;
      }
      setSavedAt(null);
      setRestored(false);
    },
    [fullKey],
  );

  // Synchronously persist whenever form state diverges from baseline (0ms delay)
  useEffect(() => {
    if (hydratedKeyRef.current !== fullKey) return;
    if (!stateJson) return;

    // Programmatic non-user update (e.g. attendance auto-fill or Hapus Draft Lokal)
    if (pendingSystemUpdateRef.current) {
      if (dirty) {
        pendingSystemUpdateRef.current = false;
        systemUpdateFromJsonRef.current = null;
      } else if (stateJson !== systemUpdateFromJsonRef.current) {
        pendingSystemUpdateRef.current = false;
        systemUpdateFromJsonRef.current = null;
        if (lastPersistedJsonRef.current === null) {
          baselineJsonRef.current = stateJson;
          return;
        }
      } else {
        return;
      }
    }

    // Wait for the restored state render to commit before allowing any write.
    // Prevents React StrictMode / fast-unmount from overwriting localStorage with empty initial state.
    if (pendingRestoreRef.current) {
      if (stateJson === baselineJsonRef.current && !dirty) {
        return;
      }
      pendingRestoreRef.current = false;
      lastPersistedJsonRef.current = stateJson;
      return;
    }

    // Stay cleared after DB save/submit so unmount never resurrects submitted data
    if (clearedRef.current) {
      return;
    }

    // Already persisted in localStorage
    if (stateJson === lastPersistedJsonRef.current) {
      return;
    }

    // Untouched form matching baseline (no prior draft)
    if (
      lastPersistedJsonRef.current === null &&
      stateJson === baselineJsonRef.current &&
      !dirty
    ) {
      return;
    }

    // User manually erased all edits back to clean baseline -> remove stale draft
    if (
      lastPersistedJsonRef.current !== null &&
      stateJson === baselineJsonRef.current
    ) {
      removeStoredFormDraft(fullKey);
      lastPersistedJsonRef.current = null;
      queueMicrotask(() => {
        setSavedAt(null);
        setRestored(false);
      });
      return;
    }

    const nextSavedAt = writeStoredFormDraft(fullKey, state);
    if (nextSavedAt) {
      lastPersistedJsonRef.current = stateJson;
      queueMicrotask(() => {
        setSavedAt(nextSavedAt);
        setRestored(false);
      });
    }
  }, [dirty, fullKey, state, stateJson]);

  // Safety-net flush on pagehide / beforeunload / unmount
  useEffect(() => {
    const flushNow = () => {
      if (hydratedKeyRef.current !== fullKey) return;
      if (clearedRef.current || pendingRestoreRef.current) return;
      if (pendingSystemUpdateRef.current && !dirtyRef.current) return;
      const currentJson = latestJsonRef.current;
      if (!currentJson || currentJson === lastPersistedJsonRef.current) return;
      if (
        lastPersistedJsonRef.current === null &&
        currentJson === baselineJsonRef.current &&
        !dirtyRef.current
      ) {
        return;
      }
      const nextSavedAt = writeStoredFormDraft(fullKey, latestStateRef.current);
      if (nextSavedAt) {
        lastPersistedJsonRef.current = currentJson;
      }
    };

    window.addEventListener("pagehide", flushNow);
    window.addEventListener("beforeunload", flushNow);
    return () => {
      window.removeEventListener("pagehide", flushNow);
      window.removeEventListener("beforeunload", flushNow);
      flushNow();
    };
  }, [fullKey]);

  return { savedAt, restored, flushDraft, clearDraft, markSystemUpdate };
}
