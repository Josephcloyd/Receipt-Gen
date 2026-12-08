import { parseDecimal } from "@/lib/money/decimal";
import { MONEY_SCALE } from "@/lib/money/totals";
import type { Issue } from "./derive";
import type { PartialPayment, Watermark } from "./types";

export const NO_PARTIAL_PAYMENT: PartialPayment = {
  enabled: false,
  totalDue: "",
  previouslyPaid: "0",
  firstReceiptNo: "",
};

/** All amounts in minor units (centavos). */
export interface Balance {
  readonly totalDue: bigint;
  readonly previouslyPaid: bigint;
  readonly thisPayment: bigint;
  /** Negative when the payments add up to more than is owed. */
  readonly remaining: bigint;
}

function parseMoney(value: string): bigint | null {
  try {
    return parseDecimal(value.trim(), MONEY_SCALE);
  } catch {
    return null;
  }
}

/** A blank "paid before" means nothing was paid yet. */
const parsePaidBefore = (value: string): bigint | null => (value.trim() === "" ? 0n : parseMoney(value));

/** What is still owed after this receipt, or null when this is not a partial payment (or is half-typed). */
export function computeBalance(partial: PartialPayment, thisPayment: bigint): Balance | null {
  if (!partial.enabled) return null;
  const totalDue = parseMoney(partial.totalDue);
  const previouslyPaid = parsePaidBefore(partial.previouslyPaid);
  if (totalDue === null || totalDue <= 0n || previouslyPaid === null) return null;
  return { totalDue, previouslyPaid, thisPayment, remaining: totalDue - previouslyPaid - thisPayment };
}

function stampIssue(balance: Balance, watermark: Watermark, money: (minor: bigint) => string): Issue | null {
  if (watermark === "paid" && balance.remaining > 0n) {
    return {
      field: "watermark",
      message: `The PAID stamp is on, but ${money(balance.remaining)} is still owed. Use the PARTIAL stamp instead.`,
    };
  }
  if (watermark === "partial" && balance.remaining === 0n) {
    return { field: "watermark", message: "This payment settles the balance. Use the PAID stamp instead of PARTIAL." };
  }
  return null;
}

/** What must be fixed before a partial-payment receipt can be issued. */
export function balanceIssues(
  partial: PartialPayment,
  thisPayment: bigint,
  watermark: Watermark,
  money: (minor: bigint) => string,
): readonly Issue[] {
  if (!partial.enabled) {
    return watermark === "partial"
      ? [
          {
            field: "watermark",
            message:
              "The PARTIAL stamp is on, but this receipt is not marked as a part payment. Turn on part payment, or pick another stamp.",
          },
        ]
      : [];
  }
  const totalDue = parseMoney(partial.totalDue);
  if (totalDue === null || totalDue <= 0n) {
    return [{ field: "partial.totalDue", message: "Partial payment: enter the full amount owed." }];
  }
  if (parsePaidBefore(partial.previouslyPaid) === null) {
    return [{ field: "partial.previouslyPaid", message: "Partial payment: enter how much was paid before (0 if nothing)." }];
  }
  const balance = computeBalance(partial, thisPayment);
  if (balance === null) return [];
  if (balance.remaining < 0n) {
    const left = balance.totalDue - balance.previouslyPaid;
    return [
      {
        field: "partial.totalDue",
        message: `This payment and earlier payments add up to more than the ${money(balance.totalDue)} owed. Only ${money(left > 0n ? left : 0n)} is left to pay.`,
      },
    ];
  }
  const stamp = stampIssue(balance, watermark, money);
  return stamp ? [stamp] : [];
}
