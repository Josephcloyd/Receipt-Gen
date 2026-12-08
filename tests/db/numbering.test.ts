import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./harness";
import { basePayload, createOwner, issue } from "./fixtures";

let db: TestDb;

beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

async function nextNumbers(userId: string, dates: readonly string[]): Promise<string[]> {
  return db.as("authenticated", userId, async (pg) => {
    const numbers: string[] = [];
    for (const receipt_date of dates) {
      numbers.push((await issue(pg, basePayload({ receipt_date }))).number);
    }
    return numbers;
  });
}

describe("format_receipt_number", () => {
  it.each([
    ["", 1, 1, "JA001"],
    ["", 2, 1, "FE001"],
    ["", 6, 42, "JN042"],
    ["", 7, 5, "JL005"],
    ["", 12, 999, "DE999"],
    ["", 3, 1000, "MR1000"],
    ["OR-", 5, 7, "OR-MY007"],
  ])("prefix %j month %i seq %i -> %s", async (prefix, month, seq, expected) => {
    const { rows } = await db.pg.query<{ n: string }>("select public.format_receipt_number($1, $2, $3) as n", [
      prefix,
      month,
      seq,
    ]);
    expect(rows[0].n).toBe(expected);
  });
});

describe("automatic numbering", () => {
  it("increments within a month and restarts each month", async () => {
    const { userId } = await createOwner(db, "seq@test.dev");
    const numbers = await nextNumbers(userId, ["2026-01-02", "2026-01-20", "2026-02-01", "2026-01-31"]);
    expect(numbers).toEqual(["JA001", "JA002", "FE001", "JA003"]);
  });

  it("resets yearly: the same number can exist in different years", async () => {
    const { userId } = await createOwner(db, "yearly@test.dev");
    const numbers = await nextNumbers(userId, ["2026-03-10", "2027-03-10"]);
    expect(numbers).toEqual(["MR001", "MR001"]);
  });

  it("uses the business prefix", async () => {
    const { userId } = await createOwner(db, "prefix@test.dev", { number_prefix: "OR-" });
    expect(await nextNumbers(userId, ["2026-04-01"])).toEqual(["OR-AP001"]);
  });

  it("keeps sequences independent between businesses", async () => {
    const a = await createOwner(db, "a-seq@test.dev");
    const b = await createOwner(db, "b-seq@test.dev");
    expect(await nextNumbers(a.userId, ["2026-08-01", "2026-08-02"])).toEqual(["AU001", "AU002"]);
    expect(await nextNumbers(b.userId, ["2026-08-01"])).toEqual(["AU001"]);
  });

  it("previews the next number without consuming it", async () => {
    const { userId } = await createOwner(db, "peek@test.dev");
    await db.as("authenticated", userId, async (pg) => {
      const peek = async (): Promise<string> =>
        (await pg.query<{ n: string }>("select public.peek_next_receipt_number('2026-09-09') as n")).rows[0].n;
      expect(await peek()).toBe("SE001");
      expect(await peek()).toBe("SE001");
      await issue(pg, basePayload({ receipt_date: "2026-09-09" }));
      expect(await peek()).toBe("SE002");
    });
  });
});

describe("manual numbers", () => {
  it("accepts a manual override and blocks duplicates in the same year", async () => {
    const { userId } = await createOwner(db, "manual@test.dev");
    await db.as("authenticated", userId, async (pg) => {
      const first = await issue(pg, basePayload({ number: "CUSTOM-1" }));
      expect(first.number).toBe("CUSTOM-1");
      await expect(issue(pg, basePayload({ number: "CUSTOM-1" }))).rejects.toThrow("NUMBER_TAKEN");
    });
  });

  it("treats numbers case-insensitively (ja001 collides with JA001)", async () => {
    const { userId } = await createOwner(db, "case@test.dev");
    await db.as("authenticated", userId, async (pg) => {
      const auto = await issue(pg, basePayload({ receipt_date: "2026-01-03" }));
      expect(auto.number).toBe("JA001");
      await expect(issue(pg, basePayload({ number: "ja001" }))).rejects.toThrow("NUMBER_TAKEN");
    });
  });

  it("availability is false for empty, malformed numbers or callers without a business", async () => {
    const { userId } = await createOwner(db, "availnull@test.dev");
    const noBiz = await db.createUser("nobiz@test.dev");
    const check = (uid: string, n: string | null) =>
      db.as("authenticated", uid, async (pg) => {
        const { rows } = await pg.query<{ ok: boolean }>(
          "select public.is_receipt_number_available($1, '2026-01-15') as ok",
          [n],
        );
        return rows[0].ok;
      });
    expect(await check(userId, null)).toBe(false);
    expect(await check(userId, "bad number")).toBe(false);
    expect(await check(noBiz, "JA001")).toBe(false);
    expect(await check(userId, "JA001")).toBe(true);
  });

  it("rejects malformed manual numbers", async () => {
    const { userId } = await createOwner(db, "badnum@test.dev");
    await db.as("authenticated", userId, async (pg) => {
      await expect(issue(pg, basePayload({ number: "has space" }))).rejects.toThrow("NUMBER_INVALID");
    });
  });

  it("skips numbers already taken manually when auto-numbering", async () => {
    const { userId } = await createOwner(db, "skip@test.dev");
    await db.as("authenticated", userId, async (pg) => {
      await issue(pg, basePayload({ receipt_date: "2026-10-01", number: "OC001" }));
      await issue(pg, basePayload({ receipt_date: "2026-10-01", number: "OC002" }));
      const auto = await issue(pg, basePayload({ receipt_date: "2026-10-05" }));
      expect(auto.number).toBe("OC003");
    });
  });

  it("reports availability for the caller's business only", async () => {
    const a = await createOwner(db, "avail-a@test.dev");
    const b = await createOwner(db, "avail-b@test.dev");
    await db.as("authenticated", a.userId, (pg) => issue(pg, basePayload({ number: "SHARED-9" })));

    const available = async (userId: string): Promise<boolean> =>
      db.as("authenticated", userId, async (pg) => {
        const { rows } = await pg.query<{ ok: boolean }>(
          "select public.is_receipt_number_available('SHARED-9', '2026-01-15') as ok",
        );
        return rows[0].ok;
      });

    expect(await available(a.userId)).toBe(false);
    expect(await available(b.userId)).toBe(true);
  });
});
