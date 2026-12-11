// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultDraft } from "../model/defaults";
import { createDebouncedStorage, restoreSnapshot, type PersistedSnapshot } from "./persistence";

let n = 0;
const ids = (): string => `id-${(n += 1)}`;
const fallback = (): PersistedSnapshot => ({
  draft: createDefaultDraft(ids),
  guestCounter: null,
  savedItems: [],
  recentPayers: [],
  rememberPayers: true,
  rememberSignature: false,
  keepHistory: false,
  historyLink: null,
  lastBackupAt: null,
});

describe("restoreSnapshot", () => {
  it("keeps valid saved values", () => {
    const saved = fallback();
    const draft = { ...saved.draft, branding: { ...saved.draft.branding, businessName: "Dalisay", accentColor: "#123456" } };
    const restored = restoreSnapshot({ draft, guestCounter: { seq: 4, width: 4 } }, fallback());
    expect(restored.draft.branding.businessName).toBe("Dalisay");
    expect(restored.guestCounter).toEqual({ seq: 4, width: 4 });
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

  it("restores the history opt-in and a well-formed link only", () => {
    const link = { id: "rec-1", number: "DE001", isVoid: false };
    expect(restoreSnapshot({ keepHistory: true, historyLink: link }, fallback())).toMatchObject({ keepHistory: true, historyLink: link });
    expect(restoreSnapshot({ keepHistory: "yes", historyLink: { id: 5 } }, fallback())).toMatchObject({
      keepHistory: false,
      historyLink: null,
    });
  });

  it("restores when the history was last backed up, if it is a real time", () => {
    const when = "2026-12-11T09:00:00.000Z";
    expect(restoreSnapshot({ lastBackupAt: when }, fallback()).lastBackupAt).toBe(when);
    expect(restoreSnapshot({ lastBackupAt: "soon" }, fallback()).lastBackupAt).toBeNull();
    expect(restoreSnapshot({ lastBackupAt: 5 }, fallback()).lastBackupAt).toBeNull();
  });

  it("restores a partial payment, and gives older saves none", () => {
    const partial = { enabled: true, totalDue: "20000", previouslyPaid: "5000", firstReceiptNo: "JA001" };
    expect(restoreSnapshot({ draft: { partial } }, fallback()).draft.partial).toEqual(partial);
    expect(restoreSnapshot({ draft: {} }, fallback()).draft.partial.enabled).toBe(false);
    expect(restoreSnapshot({ draft: { partial: { enabled: "yes" } } }, fallback()).draft.partial.enabled).toBe(false);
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

  it("does not restore signatures unless the user chose to remember them", () => {
    const image = { dataUrl: "data:image/png;base64,AAAA", width: 10, height: 10 };
    const draft = { receivedBy: { name: "Maria", image }, approvedBy: { name: "Jo", image } };

    const notOptedIn = restoreSnapshot({ draft }, fallback());
    expect(notOptedIn.draft.receivedBy.name).toBe("Maria");
    expect(notOptedIn.draft.receivedBy.image).toBeNull();
    expect(notOptedIn.draft.approvedBy?.image).toBeNull();
    expect(notOptedIn.rememberSignature).toBe(false);

    const optedIn = restoreSnapshot({ draft, rememberSignature: true }, fallback());
    expect(optedIn.draft.receivedBy.image).toEqual(image);
    expect(optedIn.draft.approvedBy?.image).toEqual(image);
  });

  it("prints no signature line unless the user turned signatures on", () => {
    expect(fallback().draft.layout.showSignatures).toBe(false);
    expect(restoreSnapshot({ draft: { layout: { showSignatures: true } } }, fallback()).draft.layout.showSignatures).toBe(true);
    expect(restoreSnapshot({ draft: { layout: { showSignatures: false } } }, fallback()).draft.layout.showSignatures).toBe(false);
  });

  it("keeps signatures on for an older save that already had one", () => {
    const image = { dataUrl: "data:image/png;base64,AAAA", width: 10, height: 10 };
    const signed = { draft: { receivedBy: { name: "Maria", image } }, rememberSignature: true };
    const secondSigner = { draft: { approvedBy: { name: "Jo" } } };
    const unsigned = { draft: { receivedBy: { name: "Maria" } } };

    expect(restoreSnapshot(signed, fallback()).draft.layout.showSignatures).toBe(true);
    expect(restoreSnapshot(secondSigner, fallback()).draft.layout.showSignatures).toBe(true);
    expect(restoreSnapshot(unsigned, fallback()).draft.layout.showSignatures).toBe(false);
    expect(
      restoreSnapshot({ draft: { layout: { showSignatures: "yes" }, receivedBy: { image } }, rememberSignature: true }, fallback())
        .draft.layout.showSignatures,
    ).toBe(true);
  });

  it("restores saved items and recent payers, dropping malformed entries", () => {
    const restored = restoreSnapshot(
      {
        savedItems: [{ id: "a", description: "Sticker", unitPrice: "15" }, { description: "" }, "x", { description: "Ink", unitPrice: 3 }],
        recentPayers: [{ name: "Juan", address: "Cebu", tin: "" }, { name: 5 }, null],
      },
      fallback(),
    );
    expect(restored.savedItems.map((i) => [i.description, i.unitPrice])).toEqual([
      ["Sticker", "15"],
      ["Ink", ""],
    ]);
    expect(restored.savedItems[1].id).not.toBe("");
    expect(restored.recentPayers).toEqual([{ name: "Juan", address: "Cebu", tin: "" }]);
    expect(restored.rememberPayers).toBe(true);
  });

  it("ignores stored payers when remembering payers is switched off", () => {
    const restored = restoreSnapshot({ rememberPayers: false, recentPayers: [{ name: "Juan", address: "", tin: "" }] }, fallback());
    expect(restored.rememberPayers).toBe(false);
    expect(restored.recentPayers).toEqual([]);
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

  it("carries on the count from an older month-coded save", () => {
    expect(restoreSnapshot({ guestCounter: { year: 2026, month: 12, seq: 3 } }, fallback()).guestCounter).toEqual({
      seq: 3,
      width: 3,
    });
  });

  it("rejects an invalid counter", () => {
    expect(restoreSnapshot({ guestCounter: { seq: "x" } }, fallback()).guestCounter).toBeNull();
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
