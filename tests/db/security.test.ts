import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./harness";
import { basePayload, createOwner, issue } from "./fixtures";

let db: TestDb;
let alice: { userId: string; businessId: string };
let bob: { userId: string; businessId: string };
let aliceReceipt: { id: string; number: string; verify_code: string };

beforeAll(async () => {
  db = await createTestDb();
  alice = await createOwner(db, "alice@test.dev");
  bob = await createOwner(db, "bob@test.dev");
  aliceReceipt = await db.as("authenticated", alice.userId, (pg) => issue(pg, basePayload()));
  await db.as("authenticated", alice.userId, (pg) =>
    pg.query("insert into public.signatures (business_id, kind, image_path) values ($1, 'draw', $2)", [
      alice.businessId,
      `${alice.businessId}/signatures/a.png`,
    ]),
  );
});
afterAll(async () => {
  await db.close();
});

async function countAs(userId: string | null, table: string, role: "anon" | "authenticated" = "authenticated") {
  return db.as(role, userId, async (pg) => {
    const { rows } = await pg.query<{ n: number }>(`select count(*)::int as n from public.${table}`);
    return rows[0].n;
  });
}

describe("row-level security: tenant isolation", () => {
  it.each(["businesses", "receipts", "receipt_items", "customers", "signatures", "number_counters"])(
    "bob cannot see alice's %s",
    async (table) => {
      expect(await countAs(alice.userId, table)).toBeGreaterThan(0);
      expect(await countAs(bob.userId, table)).toBe(table === "businesses" ? 1 : 0);
    },
  );

  it("bob cannot void alice's receipt", async () => {
    await db.as("authenticated", bob.userId, async (pg) => {
      await expect(pg.query("select public.void_receipt($1, 'not mine')", [aliceReceipt.id])).rejects.toThrow(
        "RECEIPT_NOT_VOIDABLE",
      );
    });
  });

  it("bob cannot insert a signature into alice's business", async () => {
    await db.as("authenticated", bob.userId, async (pg) => {
      await expect(
        pg.query("insert into public.signatures (business_id, kind, image_path) values ($1, 'draw', $2)", [
          alice.businessId,
          `${alice.businessId}/signatures/evil.png`,
        ]),
      ).rejects.toThrow(/row-level security/);
    });
  });

  it("bob cannot point his logo at alice's storage folder", async () => {
    await db.as("authenticated", bob.userId, async (pg) => {
      await expect(
        pg.query("update public.businesses set logo_path = $1 where id = $2", [
          `${alice.businessId}/logo/x.png`,
          bob.businessId,
        ]),
      ).rejects.toThrow(/businesses_logo_path_scoped/);
    });
  });

  it("a signatory image outside the business folder is rejected", async () => {
    await db.as("authenticated", bob.userId, async (pg) => {
      const payload = basePayload({ signatories: [{ name: "B", image_path: `${alice.businessId}/sig.png` }] });
      await expect(issue(pg, payload)).rejects.toThrow("SIGNATORIES_INVALID");
    });
  });
});

describe("anon access", () => {
  it.each(["businesses", "receipts", "receipt_items", "customers", "signatures", "receipt_drafts"])(
    "anon has no privilege on %s",
    async (table) => {
      await expect(countAs(null, table, "anon")).rejects.toThrow(/permission denied/);
    },
  );

  it("anon cannot issue receipts", async () => {
    await db.as("anon", null, async (pg) => {
      await expect(issue(pg, basePayload())).rejects.toThrow(/permission denied/);
    });
  });

  it("anon can verify a receipt by code and sees only public fields", async () => {
    const row = await db.as("anon", null, async (pg) => {
      const { rows } = await pg.query<Record<string, unknown>>("select * from public.verify_receipt($1)", [
        aliceReceipt.verify_code,
      ]);
      return rows[0];
    });
    expect(Object.keys(row).sort()).toEqual(
      ["business_name", "currency", "doc_title", "number", "receipt_date", "status", "total"].sort(),
    );
    expect(row.number).toBe(aliceReceipt.number);
  });

  it("verify returns nothing for malformed or unknown codes", async () => {
    await db.as("anon", null, async (pg) => {
      for (const code of ["' or 1=1 --", "0".repeat(32)]) {
        const { rows } = await pg.query("select * from public.verify_receipt($1)", [code]);
        expect(rows).toHaveLength(0);
      }
    });
  });
});

describe("account rules", () => {
  it("anonymous sign-ins cannot create a business (and so cannot write anything)", async () => {
    const anonUser = await db.createUser("anon-session@test.dev");
    await db.pg.query("select set_config('request.jwt.claims', $1, false)", [
      JSON.stringify({ sub: anonUser, role: "authenticated", is_anonymous: true }),
    ]);
    await db.pg.exec("set role authenticated");
    try {
      await expect(
        db.pg.query("insert into public.businesses (owner_id, name) values ($1, 'Anon Biz')", [anonUser]),
      ).rejects.toThrow(/row-level security/);
    } finally {
      await db.pg.exec("reset role");
    }
  });

  it("cannot choose the business id on insert", async () => {
    const erin = await db.createUser("erin@test.dev");
    await db.as("authenticated", erin, async (pg) => {
      await expect(
        pg.query("insert into public.businesses (id, owner_id, name) values (gen_random_uuid(), $1, 'X')", [erin]),
      ).rejects.toThrow(/permission denied/);
    });
  });

  it("caps saved signatures per business", async () => {
    const frank = await createOwner(db, "frank@test.dev");
    await db.as("authenticated", frank.userId, async (pg) => {
      const insert = (i: number) =>
        pg.query("insert into public.signatures (business_id, kind, image_path) values ($1, 'draw', $2)", [
          frank.businessId,
          `${frank.businessId}/signatures/${i}.png`,
        ]);
      for (let i = 0; i < 10; i += 1) await insert(i);
      await expect(insert(10)).rejects.toThrow("LIMIT_REACHED");
    });
  });

  it("allows only one business per account", async () => {
    await db.as("authenticated", alice.userId, async (pg) => {
      await expect(
        pg.query("insert into public.businesses (owner_id, name) values ($1, 'Second')", [alice.userId]),
      ).rejects.toThrow(/businesses_owner_id_key/);
    });
  });

  it("cannot create a business for another user", async () => {
    const carol = await db.createUser("carol@test.dev");
    await db.as("authenticated", bob.userId, async (pg) => {
      await expect(
        pg.query("insert into public.businesses (owner_id, name) values ($1, 'Hijack')", [carol]),
      ).rejects.toThrow(/row-level security/);
    });
  });

  it("cannot change protected business columns", async () => {
    await db.as("authenticated", alice.userId, async (pg) => {
      await expect(
        pg.query("update public.businesses set owner_id = $1 where id = $2", [bob.userId, alice.businessId]),
      ).rejects.toThrow(/permission denied/);
    });
  });
});

describe("storage policies", () => {
  async function insertObject(userId: string, name: string) {
    return db.as("authenticated", userId, (pg) =>
      pg.query("insert into storage.objects (bucket_id, name) values ('assets', $1)", [name]),
    );
  }

  it("creates a private 2 MB raster-image bucket (no SVG)", async () => {
    const { rows } = await db.pg.query<{ public: boolean; file_size_limit: number; allowed_mime_types: string[] }>(
      "select public, file_size_limit::int, allowed_mime_types from storage.buckets where id = 'assets'",
    );
    expect(rows[0]).toEqual({
      public: false,
      file_size_limit: 2097152,
      allowed_mime_types: ["image/png", "image/jpeg", "image/webp"],
    });
  });

  it("has no UPDATE policy, so stored files can't be swapped", async () => {
    await insertObject(alice.userId, `${alice.businessId}/misc/swap.png`);
    const updated = await db.as("authenticated", alice.userId, async (pg) => {
      const res = await pg.query("update storage.objects set name = name where name = $1", [
        `${alice.businessId}/misc/swap.png`,
      ]);
      return res.affectedRows;
    });
    expect(updated).toBe(0);
  });

  it("refuses to delete a file an issued receipt references, allows unreferenced ones", async () => {
    const dave = await createOwner(db, "dave@test.dev");
    const logo = `${dave.businessId}/logo/logo.png`;
    const loose = `${dave.businessId}/logo/old.png`;
    await insertObject(dave.userId, logo);
    await insertObject(dave.userId, loose);
    await db.as("authenticated", dave.userId, async (pg) => {
      await pg.query("update public.businesses set logo_path = $1 where id = $2", [logo, dave.businessId]);
      await issue(pg, basePayload());
      await pg.query("delete from storage.objects where name in ($1, $2)", [logo, loose]);
    });
    const { rows } = await db.pg.query<{ name: string }>("select name from storage.objects where name like $1", [
      `${dave.businessId}/%`,
    ]);
    expect(rows.map((r) => r.name)).toEqual([logo]);
  });

  it("lets a user write only inside their own business folder", async () => {
    await expect(insertObject(alice.userId, `${alice.businessId}/logo/logo.png`)).resolves.toBeDefined();
    await expect(insertObject(bob.userId, `${alice.businessId}/logo/evil.png`)).rejects.toThrow(/row-level security/);
    await expect(insertObject(bob.userId, "logo.png")).rejects.toThrow(/row-level security/);
  });

  it("hides other businesses' objects", async () => {
    const visible = await db.as("authenticated", bob.userId, async (pg) => {
      const { rows } = await pg.query("select name from storage.objects");
      return rows;
    });
    expect(visible).toHaveLength(0);
  });
});
