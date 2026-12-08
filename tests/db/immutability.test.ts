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

describe("issued receipts are immutable", () => {
  it("clients have no direct write privilege on receipts or items", async () => {
    const { userId } = await createOwner(db, "nowrite@test.dev");
    await db.as("authenticated", userId, async (pg) => {
      const r = await issue(pg, basePayload());
      await expect(pg.query("update public.receipts set total = 1 where id = $1", [r.id])).rejects.toThrow(
        /permission denied/,
      );
      await expect(pg.query("delete from public.receipts where id = $1", [r.id])).rejects.toThrow(/permission denied/);
      await expect(pg.query("update public.receipt_items set amount = 1")).rejects.toThrow(/permission denied/);
    });
  });

  it("the guard trigger blocks edits and deletes even for privileged roles", async () => {
    const { userId } = await createOwner(db, "guard@test.dev");
    const r = await db.as("authenticated", userId, (pg) => issue(pg, basePayload()));
    await expect(db.pg.query("update public.receipts set payer_name = 'X' where id = $1", [r.id])).rejects.toThrow(
      "RECEIPT_IMMUTABLE",
    );
    await expect(db.pg.query("delete from public.receipts where id = $1", [r.id])).rejects.toThrow(
      "RECEIPT_IMMUTABLE",
    );
    await expect(
      db.pg.query("update public.receipt_items set description = 'X' where receipt_id = $1", [r.id]),
    ).rejects.toThrow("RECEIPT_IMMUTABLE");
  });
});

describe("void_receipt", () => {
  it("voids with a reason and keeps the number", async () => {
    const { userId } = await createOwner(db, "void@test.dev");
    await db.as("authenticated", userId, async (pg) => {
      const r = await issue(pg, basePayload());
      await pg.query("select public.void_receipt($1, 'Wrong payer name')", [r.id]);
      const { rows } = await pg.query<{ status: string; number: string; void_reason: string }>(
        "select status, number, void_reason from public.receipts where id = $1",
        [r.id],
      );
      expect(rows[0]).toEqual({ status: "void", number: r.number, void_reason: "Wrong payer name" });

      // the voided number is never reused
      const next = await issue(pg, basePayload());
      expect(next.number).not.toBe(r.number);
    });
  });

  it("requires a reason of at least 3 characters", async () => {
    const { userId } = await createOwner(db, "voidreason@test.dev");
    await db.as("authenticated", userId, async (pg) => {
      const r = await issue(pg, basePayload());
      await expect(pg.query("select public.void_receipt($1, ' x ')", [r.id])).rejects.toThrow("VOID_REASON_REQUIRED");
    });
  });

  it("cannot void twice or un-void", async () => {
    const { userId } = await createOwner(db, "voidtwice@test.dev");
    const r = await db.as("authenticated", userId, async (pg) => {
      const issued = await issue(pg, basePayload());
      await pg.query("select public.void_receipt($1, 'Duplicate entry')", [issued.id]);
      await expect(pg.query("select public.void_receipt($1, 'Again please')", [issued.id])).rejects.toThrow(
        "RECEIPT_NOT_VOIDABLE",
      );
      return issued;
    });
    await expect(
      db.pg.query(
        "update public.receipts set status = 'issued', void_reason = null, voided_at = null where id = $1",
        [r.id],
      ),
    ).rejects.toThrow("RECEIPT_IMMUTABLE");
  });
});

describe("related deletions still work", () => {
  it("deleting a customer unlinks receipts but keeps the payer snapshot", async () => {
    const { userId } = await createOwner(db, "custdel@test.dev");
    await db.as("authenticated", userId, async (pg) => {
      const r = await issue(pg, basePayload({ payer_name: "Maria Clara" }));
      await pg.query("delete from public.customers where lower(name) = 'maria clara'");
      const { rows } = await pg.query<{ customer_id: string | null; payer_name: string }>(
        "select customer_id, payer_name from public.receipts where id = $1",
        [r.id],
      );
      expect(rows[0]).toEqual({ customer_id: null, payer_name: "Maria Clara" });
    });
  });

  it("deleting the account removes all its data (cascade)", async () => {
    const { userId, businessId } = await createOwner(db, "gone@test.dev");
    await db.as("authenticated", userId, (pg) => issue(pg, basePayload()));
    await db.pg.query("delete from auth.users where id = $1", [userId]);
    const { rows } = await db.pg.query<{ n: number }>(
      "select count(*)::int as n from public.receipts where business_id = $1",
      [businessId],
    );
    expect(rows[0].n).toBe(0);
  });

  it("upserts the customer on repeat payers (case-insensitive)", async () => {
    const { userId } = await createOwner(db, "custup@test.dev");
    await db.as("authenticated", userId, async (pg) => {
      await issue(pg, basePayload({ payer_name: "Pedro Penduko" }));
      await issue(pg, basePayload({ payer_name: "pedro penduko", payer_address: "Manila" }));
      const { rows } = await pg.query<{ name: string; address: string }>("select name, address from public.customers");
      expect(rows).toEqual([{ name: "Pedro Penduko", address: "Manila" }]);
    });
  });
});

describe("branding snapshot", () => {
  it("freezes branding at issue time; later profile edits don't change it", async () => {
    const { userId, businessId } = await createOwner(db, "snap@test.dev", { accent_color: "#112233" });
    await db.as("authenticated", userId, async (pg) => {
      const r = await issue(pg, basePayload());
      await pg.query("update public.businesses set accent_color = '#AABBCC' where id = $1", [businessId]);
      const { rows } = await pg.query<{ color: string; has_owner: boolean }>(
        "select branding_snapshot->>'accent_color' as color, branding_snapshot ? 'owner_id' as has_owner from public.receipts where id = $1",
        [r.id],
      );
      expect(rows[0]).toEqual({ color: "#112233", has_owner: false });
    });
  });
});
