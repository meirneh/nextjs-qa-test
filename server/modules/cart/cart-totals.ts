import "server-only";

import type { CartTotals } from "./cart-summary.dto.ts";

export type CartTotalLine = Readonly<{
  priceMinor: number;
  quantity: number;
  currency: "USD";
}>;

const MAXIMUM_MONEY = BigInt(Number.MAX_SAFE_INTEGER);

function checkedMinorUnits(value: number, name: string): bigint {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative safe integer.`);
  }
  return BigInt(value);
}

export function calculateCartTotals(
  lines: readonly CartTotalLine[],
): CartTotals | null {
  if (!Array.isArray(lines)) throw new TypeError("Cart total lines must be an array.");

  let subtotal = BigInt(0);
  for (const line of lines) {
    if (line === null || typeof line !== "object" || line.currency !== "USD") {
      throw new TypeError("A USD cart total line is required.");
    }
    const price = checkedMinorUnits(line.priceMinor, "Cart line price");
    const quantity = checkedMinorUnits(line.quantity, "Cart line quantity");
    subtotal += price * quantity;
    if (subtotal > MAXIMUM_MONEY) return null;
  }

  const tax = (subtotal + BigInt(5)) / BigInt(10);
  const shipping = BigInt(0);
  const total = subtotal + tax + shipping;
  if (tax > MAXIMUM_MONEY || total > MAXIMUM_MONEY) return null;

  return {
    subtotalMinor: Number(subtotal),
    taxRateBps: 1000,
    taxMinor: Number(tax),
    shippingMinor: 0,
    totalMinor: Number(total),
    currency: "USD",
  };
}
