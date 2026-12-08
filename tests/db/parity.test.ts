import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./harness";
import { computeTotals, TAX_MODES, type TotalsInput } from "@/lib/money/totals";
import { formatMinor } from "@/lib/money/decimal";
import { formatReceiptNumber } from "@/lib/numbering/receipt-number";
import { amountInWords } from "@/lib/words/amount-in-words";
import { CURRENCIES } from "@/lib/currency/currencies";

/** Deterministic PRNG (mulberry32) so failures are reproducible. */
function prng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function decimal(rand: () => number, maxWhole: number, scale: number): string {
  const whole = Math.floor(rand() * maxWhole);
  if (scale === 0 || rand() < 0.3) return String(whole);
  const digits = 1 + Math.floor(rand() * scale);
  const fraction = String(Math.floor(rand() * 10 ** digits)).padStart(digits, "0");
  return `${whole}.${fraction}`;
}

function randomCase(rand: () => number): TotalsInput {
  const itemCount = 1 + Math.floor(rand() * 6);
  const items = Array.from({ length: itemCount }, () => ({
    qty: rand() < 0.5 ? String(1 + Math.floor(rand() * 10)) : decimal(rand, 50, 3),
    unitPrice: decimal(rand, rand() < 0.2 ? 1_000_000 : 5_000, 2),
  }));
  const percent = rand() < 0.5;
  return {
    items,
    discountType: percent ? "percent" : "fixed",
    discountValue: rand() < 0.4 ? "0" : decimal(rand, percent ? 120 : 2_000, 2),
    taxMode: TAX_MODES[Math.floor(rand() * TAX_MODES.length)],
    taxRate: rand() < 0.6 ? "12" : decimal(rand, 30, 2),
    withholdingRate: rand() < 0.5 ? "0" : decimal(rand, 15, 2),
  };
}

let db: TestDb;

beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

describe("TypeScript totals match SQL compute_receipt_totals", () => {
  it("agrees on 500 generated cases to the centavo", async () => {
    const rand = prng(20261208);
    for (let i = 0; i < 500; i += 1) {
      const input = randomCase(rand);
      const ts = computeTotals(input);
      const { rows } = await db.pg.query<Record<string, string>>(
        `select subtotal::text s, discount_amount::text d, vatable_amount::text b, vat_amount::text v,
                withholding_amount::text w, total::text t
           from public.compute_receipt_totals($1::jsonb, $2, $3::numeric, $4, $5::numeric, $6::numeric)`,
        [
          JSON.stringify(input.items.map((it) => ({ qty: it.qty, unit_price: it.unitPrice }))),
          input.discountType,
          input.discountValue,
          input.taxMode,
          input.taxRate,
          input.withholdingRate,
        ],
      );
      const sql = rows[0];
      const norm = (v: string): string => formatMinor(BigInt(Math.round(Number(v) * 100)));
      expect(
        {
          s: formatMinor(ts.subtotal),
          d: formatMinor(ts.discount),
          b: formatMinor(ts.vatable),
          v: formatMinor(ts.vat),
          w: formatMinor(ts.withholding),
          t: formatMinor(ts.total),
        },
        `case #${i}: ${JSON.stringify(input)}`,
      ).toEqual({ s: norm(sql.s), d: norm(sql.d), b: norm(sql.b), v: norm(sql.v), w: norm(sql.w), t: norm(sql.t) });
    }
  });

  it("writes amounts in words identically for 300 generated amounts", async () => {
    const rand = prng(42);
    const currencies = ["PHP", "USD", "EUR", "MYR", "THB"];
    const amounts = [0n, 1n, 100n, 101n, 150050n, 99999999999999n];
    for (let i = 0; i < 300; i += 1) {
      const digits = 1 + Math.floor(rand() * 14);
      amounts.push(BigInt(Math.floor(rand() * 10 ** digits)));
    }
    for (const [i, minor] of amounts.entries()) {
      const currency = currencies[i % currencies.length];
      const { rows } = await db.pg.query<{ w: string }>("select public.amount_in_words($1::numeric, $2) w", [
        formatMinor(minor),
        currency,
      ]);
      expect(rows[0].w, `${minor} ${currency}`).toBe(amountInWords(minor, currency));
    }
  });

  it("supports exactly the same currencies with the same names", async () => {
    const { rows } = await db.pg.query<{ code: string; symbol: string; singular: string; plural: string }>(
      "select code, symbol, singular, plural from public.currencies order by code",
    );
    const ts = [...CURRENCIES]
      .map(({ code, symbol, singular, plural }) => ({ code, symbol, singular, plural }))
      .sort((a, b) => a.code.localeCompare(b.code));
    expect(rows).toEqual(ts);
  });

  it("formats receipt numbers identically", async () => {
    for (const [prefix, month, seq] of [
      ["", 1, 1],
      ["OR-", 12, 999],
      ["X/", 7, 1000],
      ["", 6, 12345],
    ] as const) {
      const { rows } = await db.pg.query<{ n: string }>("select public.format_receipt_number($1, $2, $3) n", [
        prefix,
        month,
        seq,
      ]);
      expect(rows[0].n).toBe(formatReceiptNumber(prefix, month, seq));
    }
  });
});
