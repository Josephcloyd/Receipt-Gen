// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultDraft } from "../model/defaults";
import { createDebouncedStorage, restoreSnapshot, type PersistedSnapshot } from "./persistence";

let n = 0;
const ids = (): string => `id-${(n += 1)}`;
const fallback = (): PersistedSnapshot => ({ draft: createDefaultDraft(ids), guestCounter: null });

describe("restoreSnapshot", () => {
  it("keeps valid saved values", () => {
    const saved = fallback();
    const draft = { ...saved.draft, branding: { ...saved.draft.branding, businessName: "Dalisay", accentColor: "#123456" } };
    const restored = restoreSnapshot({ draft, guestCounter: { year: 2026, month: 12, seq: 4 } }, fallback());
    expect(restored.draft.branding.businessName).toBe("Dalisay");
    expect(restored.guestCounter).toEqual({ year: 2026, month: 12, seq: 4 });
  });

  it("falls back to defaults for garbage", () => {
    expect(restoreSnapshot("nonsense", fallback()).draft.branding.businessName).toBe("");
    expect(restoreSnapshot(null, fallback()).guestCounter).toBeNull();
  });

  it("fills fields missing from an older save", () => {
    const restored = restoreSnapshot({ draft: { branding: { businessName: "Old Shop" } } }, fallback());
    expect(restored.draft.branding.businessName).toBe("Old Shop");
    expect(restored.draft.layout.paperSize).toBe("a4");
    expect(restored.draft.items.length).toBeGreaterThan(0);
  });

  it("rejects values outside the allowed choices", () => {
    const restored = restoreSnapshot(
      { draft: { layout: { paperSize: "a0", template: 7 }, totals: { taxMode: "bogus" } } },
      fallback(),
    );
    expect(restored.draft.layout.paperSize).toBe("a4");
    expect(restored.draft.layout.template).toBe("classic");
    expect(restored.draft.totals.taxMode).toBe(fallback().draft.totals.taxMode);
  });

  it("only accepts image data URLs as images", () => {
    const evil = { dataUrl: "javascript:alert(1)", width: 10, height: 10 };
    const good = { dataUrl: "data:image/png;base64,AAAA", width: 10, height: 10 };
    expect(restoreSnapshot({ draft: { branding: { logo: evil } } }, fallback()).draft.branding.logo).toBeNull();
    expect(restoreSnapshot({ draft: { branding: { logo: good } } }, fallback()).draft.branding.logo).toEqual(good);
  });

  it("never restores signatures", () => {
    const image = { dataUrl: "data:image/png;base64,AAAA", width: 10, height: 10 };
    const restored = restoreSnapshot(
      { draft: { receivedBy: { name: "Maria", image }, approvedBy: { name: "Jo", image } } },
      fallback(),
    );
    expect(restored.draft.receivedBy.name).toBe("Maria");
    expect(restored.draft.receivedBy.image).toBeNull();
    expect(restored.draft.approvedBy?.name).toBe("Jo");
    expect(restored.draft.approvedBy?.image).toBeNull();
  });

  it("drops malformed items and keeps label overrides that are text", () => {
    const restored = restoreSnapshot(
      {
        draft: {
          items: [{ id: "a", description: "Ink", qty: "1", unitPrice: "5" }, 42, { description: 9 }],
          branding: { labels: { date: "Fecha", total: 5 } },
        },
      },
      fallback(),
    );
    expect(restored.draft.items.map((i) => i.description)).toEqual(["Ink", ""]);
    expect(restored.draft.branding.labels).toEqual({ date: "Fecha" });
  });

  it("rejects an invalid counter", () => {
    expect(restoreSnapshot({ guestCounter: { year: "x", month: 1, seq: 1 } }, fallback()).guestCounter).toBeNull();
  });
});

describe("createDebouncedStorage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  it("writes only the latest value after a pause", () => {
    const storage = createDebouncedStorage<{ v: number }>(200);
    storage.setItem("k", { state: { v: 1 }, version: 1 });
    storage.setItem("k", { state: { v: 2 }, version: 1 });
    expect(window.localStorage.getItem("k")).toBeNull();
    vi.advanceTimersByTime(200);
    expect(JSON.parse(window.localStorage.getItem("k") ?? "null")).toEqual({ state: { v: 2 }, version: 1 });
  });

  it("returns null for unreadable JSON instead of throwing", () => {
    window.localStorage.setItem("k", "{not json");
    expect(createDebouncedStorage(0).getItem("k")).toBeNull();
  });

  it("survives storage that throws", () => {
    const storage = createDebouncedStorage<{ v: number }>(0);
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    storage.setItem("k", { state: { v: 1 }, version: 1 });
    expect(() => vi.advanceTimersByTime(1)).not.toThrow();
    spy.mockRestore();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(storage.getItem("k")).toBeNull();
    vi.restoreAllMocks();
  });

  it("retries without large images when the quota is exceeded", () => {
    const storage = createDebouncedStorage<{ draft: { branding: { logo: string | null; businessName: string } } }>(0, (s) => ({
      ...s,
      draft: { ...s.draft, branding: { ...s.draft.branding, logo: null } },
    }));
    const real = Storage.prototype.setItem;
    let calls = 0;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key: string, value: string) {
      calls += 1;
      if (calls === 1) throw new DOMException("full", "QuotaExceededError");
      real.call(this, key, value);
    });
    storage.setItem("k", { state: { draft: { branding: { logo: "big", businessName: "Shop" } } }, version: 1 });
    vi.advanceTimersByTime(1);
    vi.restoreAllMocks();
    expect(JSON.parse(window.localStorage.getItem("k") ?? "null").state.draft.branding).toEqual({ logo: null, businessName: "Shop" });
  });

  it("removeItem cancels a pending write", () => {
    const storage = createDebouncedStorage<{ v: number }>(100);
    storage.setItem("k", { state: { v: 1 }, version: 1 });
    storage.removeItem("k");
    vi.advanceTimersByTime(200);
    expect(window.localStorage.getItem("k")).toBeNull();
  });
});
