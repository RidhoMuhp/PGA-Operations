import { describe, expect, it } from "vitest";
import {
  DRAFT_KEY_PREFIX,
  formatDraftClock,
  listStoredFormDraftKeys,
  readStoredFormDraft,
  removeStoredFormDraft,
  writeStoredFormDraft,
} from "@/lib/useFormDraftAutoSave";

function createMemoryStorage(): Pick<
  Storage,
  "length" | "key" | "getItem" | "setItem" | "removeItem"
> {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

describe("useFormDraftAutoSave storage helpers", () => {
  it("writes, reads, and removes drafts by storageKey without leaking across forms", () => {
    const storage = createMemoryStorage();

    const savedAtBenang = writeStoredFormDraft(
      "machine-usage:benang:new",
      { reportDate: "2026-12-29", used: "5" },
      storage,
    );
    const savedAtKarung = writeStoredFormDraft(
      "machine-usage:karung:new",
      { reportDate: "2026-12-29", used: "12" },
      storage,
    );

    expect(savedAtBenang).toBeTruthy();
    expect(savedAtKarung).toBeTruthy();

    const benang = readStoredFormDraft<{ reportDate: string; used: string }>(
      "machine-usage:benang:new",
      undefined,
      storage,
    );
    const karung = readStoredFormDraft<{ reportDate: string; used: string }>(
      "machine-usage:karung:new",
      undefined,
      storage,
    );

    expect(benang?.data).toEqual({ reportDate: "2026-12-29", used: "5" });
    expect(karung?.data).toEqual({ reportDate: "2026-12-29", used: "12" });

    removeStoredFormDraft("machine-usage:benang:new", storage);
    expect(
      readStoredFormDraft("machine-usage:benang:new", undefined, storage),
    ).toBeNull();
    expect(
      readStoredFormDraft("machine-usage:karung:new", undefined, storage)?.data,
    ).toEqual({ reportDate: "2026-12-29", used: "12" });
  });

  it("ignores corrupted JSON, wrong schema versions, and drafts failing isValidDraft", () => {
    const storage = createMemoryStorage();
    storage.setItem(`${DRAFT_KEY_PREFIX}broken`, "{not-json");
    storage.setItem(
      `${DRAFT_KEY_PREFIX}wrong-version`,
      JSON.stringify({ version: 2, savedAt: "2026-12-29T00:00:00Z", data: {} }),
    );
    writeStoredFormDraft("typed-form", { count: "bad" }, storage);

    expect(readStoredFormDraft("broken", undefined, storage)).toBeNull();
    expect(readStoredFormDraft("wrong-version", undefined, storage)).toBeNull();
    expect(
      readStoredFormDraft<{ count: number }>(
        "typed-form",
        (val): val is { count: number } =>
          typeof val === "object" &&
          val !== null &&
          typeof (val as { count?: unknown }).count === "number",
        storage,
      ),
    ).toBeNull();
  });

  it("lists only valid local draft keys stripped of prefix and updates on removal", () => {
    const storage = createMemoryStorage();
    storage.setItem("unrelated_key", "hello");
    storage.setItem(`${DRAFT_KEY_PREFIX}broken:new`, "{invalid");
    writeStoredFormDraft("production:maizena-rk:new", { dus: "10" }, storage);
    writeStoredFormDraft("sifting:new", { items: [] }, storage);

    const listed = listStoredFormDraftKeys(storage);
    expect(Array.from(listed).sort()).toEqual([
      "production:maizena-rk:new",
      "sifting:new",
    ]);

    removeStoredFormDraft("sifting:new", storage);
    expect(Array.from(listStoredFormDraftKeys(storage))).toEqual([
      "production:maizena-rk:new",
    ]);
  });

  it("formats valid ISO timestamps and returns empty string for invalid values", () => {
    expect(formatDraftClock("2026-12-29T02:30:00.000Z")).not.toBe("");
    expect(formatDraftClock("invalid-date")).toBe("");
  });
});
