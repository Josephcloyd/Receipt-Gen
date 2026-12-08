import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./harness";
import { basePayload, createOwner, issue } from "./fixtures";

interface Totals {
  subtotal: string;
  discount_amount: string;
  vatable_amount: string;
  vat_amount: string;
  withholding_amount: string;
  total: string;
}

let db: TestDb;

beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

async function totals(
  items: ReadonlyArray<{ qty: string; unit_price: string }>,
  opts: { discountType?: string; discount?: string; taxMode?: string; taxRate?: string; wht?: string } = {},
): Promise<Totals> {
  const { rows } = await db.pg.query<Record<keyof Totals, unknown>>(
    `select subtotal::text, discount_amount::text, vatable_amount::text, vat_amount::text,
            withholding_amount::text, total::text
       from public.compute_receipt_totals($1::jsonb, $2, $3::numeric, $4, $5::numeric, $6::numeric)`,
    [
      JSON.stringify(items),
      opts.discountType ?? "fixed",
      opts.discount ?? "0",
      opts.taxMode ?? "none",
      opts.taxRate ?? "0",
      opts.wht ?? "0",
    ],
  );
  const row = rows[0];
  // numeric results come back as text; normalise to 2 decimals for comparison
  const fix = (v: unknown): string => Number(v).toFixed(2);
  return {
    subtotal: fix(row.subtotal),
    discount_amount: fix(row.discount_amount),
    vatable_amount: fix(row.vatable_amount),
    vat_amount: fix(row.vat_amount),
    withholding_amount: fix(row.withholding_amount),
    total: fix(row.total),
  };
}

describe("compute_receipt_totals", () => {
  it("sums line amounts with no tax", async () => {
    const t = await totals([{ qty: "2", unit_price: "750.25" }]);
    expect(t).toMatchObject({ subtotal: "1500.50", vat_amount: "0.00", total: "1500.50" });
  });

  it("extracts VAT from a VAT-inclusive amount", async () => {
    const t = await totals([{ qty: "1", unit_price: "1120" }], { taxMode: "vat_inclusive", taxRate: "12" });
    expect(t).toMatchObject({ vatable_amount: "1000.00", vat_amount: "120.00", total: "1120.00" });
  });

  it("rounds inclusive VAT so vatable + vat equals the gross exactly", async () => {
    const t = await totals([{ qty: "1", unit_price: "100" }], { taxMode: "vat_inclusive", taxRate: "12" });
    expect(t).toMatchObject({ vatable_amount: "89.29", vat_amount: "10.71", total: "100.00" });
  });

  it("adds VAT on top for VAT-exclusive", async () => {
    const t = await totals([{ qty: "1", unit_price: "1000" }], { taxMode: "vat_exclusive", taxRate: "12" });
    expect(t).toMatchObject({ vatable_amount: "1000.00", vat_amount: "120.00", total: "1120.00" });
  });

  it("applies a percent discount before VAT", async () => {
    const t = await totals([{ qty: "1", unit_price: "1000" }], {
      discountType: "percent",
      discount: "10",
      taxMode: "vat_exclusive",
      taxRate: "12",
    });
    expect(t).toMatchObject({ discount_amount: "100.00", vat_amount: "108.00", total: "1008.00" });
  });

  it("computes withholding on the amount net of VAT", async () => {
    const t = await totals([{ qty: "1", unit_price: "1120" }], {
      taxMode: "vat_inclusive",
      taxRate: "12",
      wht: "2",
    });
    expect(t).toMatchObject({ vatable_amount: "1000.00", withholding_amount: "20.00", total: "1100.00" });
  });

  it("treats VAT-exempt and zero-rated as no VAT", async () => {
    for (const taxMode of ["vat_exempt", "zero_rated"]) {
      const t = await totals([{ qty: "1", unit_price: "500" }], { taxMode, taxRate: "12" });
      expect(t).toMatchObject({ vat_amount: "0.00", total: "500.00" });
    }
  });

  it("clamps a fixed discount to the subtotal", async () => {
    const t = await totals([{ qty: "1", unit_price: "50" }], { discount: "80" });
    expect(t).toMatchObject({ discount_amount: "50.00", total: "0.00" });
  });

  it("rounds each line half away from zero to 2 decimals", async () => {
    const t = await totals([
      { qty: "2.5", unit_price: "0.01" }, // 0.025 -> 0.03
      { qty: "3", unit_price: "33.33" }, // 99.99
      { qty: "0.333", unit_price: "10" }, // 3.33
    ]);
    expect(t.subtotal).toBe("103.35");
  });
});

describe("issue_receipt totals verification", () => {
  it("rejects when the verified total differs from the server total", async () => {
    const { userId } = await createOwner(db, "mismatch@test.dev");
    await db.as("authenticated", userId, async (pg) => {
      await expect(issue(pg, basePayload({ expected_total: "1500.00" }))).rejects.toThrow("TOTAL_MISMATCH");
    });
  });

  it("rejects a non-positive total", async () => {
    const { userId } = await createOwner(db, "zero@test.dev");
    await db.as("authenticated", userId, async (pg) => {
      const payload = basePayload({ items: [{ description: "Free", qty: "1", unit_price: "0" }], expected_total: "0" });
      await expect(issue(pg, payload)).rejects.toThrow("TOTAL_NOT_POSITIVE");
    });
  });

  it.each([
    [{ payer_name: "  " }, "PAYER_REQUIRED"],
    [{ items: [] }, "ITEMS_REQUIRED"],
    [{ receipt_date: "" }, "DATE_REQUIRED"],
    [{ items: [{ description: "", qty: "1", unit_price: "1" }] }, "ITEM_DESCRIPTION_REQUIRED"],
    [{ items: [{ description: "x", qty: "0", unit_price: "1" }] }, "ITEM_QTY_INVALID"],
    [{ items: [{ description: "x", qty: "abc", unit_price: "1" }] }, "ITEM_QTY_INVALID"],
    [{ items: [{ description: "x", qty: "1", unit_price: "-5" }] }, "ITEM_PRICE_INVALID"],
    [{ expected_total: undefined }, "EXPECTED_TOTAL_REQUIRED"],
    [{ receipt_time: "25h" }, "TIME_INVALID"],
    [{ receipt_time: "25:99" }, "TIME_INVALID"],
    [{ receipt_date: "2026-02-31" }, "DATE_INVALID"],
    [{ receipt_date: "1999-12-31" }, "DATE_OUT_OF_RANGE"],
    [{ tax_rate: "100" }, "TAX_RATE_INVALID"],
    [{ withholding_rate: "150" }, "WITHHOLDING_RATE_INVALID"],
    [{ discount_type: "bogus" }, "DISCOUNT_INVALID"],
    [{ discount_type: "percent", discount_value: "150" }, "DISCOUNT_INVALID"],
    [{ tax_mode: "sales_tax" }, "TAX_MODE_INVALID"],
    [{ payment_method: "bitcoin" }, "PAYMENT_METHOD_INVALID"],
    [{ template: "fancy" }, "TEMPLATE_INVALID"],
    [{ paper_size: "a3" }, "PAPER_SIZE_INVALID"],
    [{ watermark: "secret" }, "WATERMARK_INVALID"],
    [{ include_duplicate: "yes" }, "INCLUDE_DUPLICATE_INVALID"],
    [{ currency: "JPY" }, "CURRENCY_UNSUPPORTED"],
    [{ items: [{ description: "x", qty: "1000000", unit_price: "999999999999" }] }, "AMOUNT_TOO_LARGE"],
    [{ items: [{ description: "x", qty: "1000001", unit_price: "1" }] }, "ITEM_QTY_INVALID"],
    [{ signatories: [{ name: "A", password: "x" }] }, "SIGNATORIES_INVALID"],
    [{ signatories: [{ name: "A" }, { name: "B" }, { name: "C" }] }, "SIGNATORIES_INVALID"],
  ])("rejects invalid payload %j with %s", async (override, code) => {
    const { userId } = await createOwner(db, `invalid-${code}-${Math.random()}@test.dev`);
    await db.as("authenticated", userId, async (pg) => {
      await expect(issue(pg, basePayload(override))).rejects.toThrow(code);
    });
  });

  it("computes amount in words on the server and ignores the client's text", async () => {
    const { userId } = await createOwner(db, "words@test.dev");
    await db.as("authenticated", userId, async (pg) => {
      const res = await issue(pg, basePayload({ amount_words: "One Million Pesos Only" }));
      const { rows } = await pg.query<{ amount_words: string }>(
        "select amount_words from public.receipts where id = $1",
        [res.id],
      );
      expect(rows[0].amount_words).toBe("One Thousand Five Hundred Pesos and 50/100 Only");
    });
  });

  it("stores server-computed totals and items in order", async () => {
    const { userId } = await createOwner(db, "stored@test.dev");
    await db.as("authenticated", userId, async (pg) => {
      const res = await issue(
        pg,
        basePayload({
          items: [
            { description: "A", qty: "1", unit_price: "1000" },
            { description: "B", qty: "2", unit_price: "60" },
          ],
          tax_mode: "vat_inclusive",
          tax_rate: "12",
          expected_total: "1120",
        }),
      );
      const { rows } = await pg.query<{ vat_amount: string; total: string }>(
        "select vat_amount::text, total::text from public.receipts where id = $1",
        [res.id],
      );
      expect(rows[0]).toEqual({ vat_amount: "120.00", total: "1120.00" });

      const items = await pg.query<{ description: string; amount: string }>(
        "select description, amount::text from public.receipt_items where receipt_id = $1 order by sort_order",
        [res.id],
      );
      expect(items.rows).toEqual([
        { description: "A", amount: "1000.00" },
        { description: "B", amount: "120.00" },
      ]);
    });
  });
});
