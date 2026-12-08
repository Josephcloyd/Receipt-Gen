import type { PGlite } from "@electric-sql/pglite";
import type { TestDb } from "./harness";

export interface ItemInput {
  readonly description: string;
  readonly qty: string;
  readonly unit_price: string;
}

export interface IssuePayload {
  readonly [key: string]: unknown;
  readonly items?: readonly ItemInput[];
}

export const ONE_ITEM: readonly ItemInput[] = [
  { description: "Consulting", qty: "1", unit_price: "1500.50" },
];

/** A valid payload whose expected_total matches ONE_ITEM with no tax. */
export function basePayload(overrides: IssuePayload = {}): IssuePayload {
  return {
    receipt_date: "2026-01-15",
    payer_name: "Juan Dela Cruz",
    payment_method: "cash",
    doc_title: "Official Receipt",
    items: ONE_ITEM,
    tax_mode: "none",
    tax_rate: "0",
    expected_total: "1500.50",
    amount_words: "One Thousand Five Hundred Pesos and 50/100 Only",
    ...overrides,
  };
}

/** Creates a user plus their business; returns ids. */
export async function createOwner(
  db: TestDb,
  email: string,
  businessOverrides: Record<string, unknown> = {},
): Promise<{ userId: string; businessId: string }> {
  const userId = await db.createUser(email);
  const columns = { name: `Biz of ${email}`, ...businessOverrides };
  const keys = Object.keys(columns);
  const values = Object.values(columns);
  const placeholders = keys.map((_, i) => `$${i + 2}`).join(", ");

  const businessId = await db.as("authenticated", userId, async (pg) => {
    const { rows } = await pg.query<{ id: string }>(
      `insert into public.businesses (owner_id, ${keys.join(", ")}) values ($1, ${placeholders}) returning id`,
      [userId, ...values],
    );
    return rows[0].id;
  });
  return { userId, businessId };
}

export async function issue(
  pg: PGlite,
  payload: IssuePayload,
): Promise<{ id: string; number: string; verify_code: string; total: number }> {
  const { rows } = await pg.query<{ r: { id: string; number: string; verify_code: string; total: number } }>(
    "select public.issue_receipt($1::jsonb) as r",
    [JSON.stringify(payload)],
  );
  return rows[0].r;
}
