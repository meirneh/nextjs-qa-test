import "server-only";

import { getDatabase } from "../../database/index.ts";
import type { ReadContext } from "../../database/repository-context.ts";
import { ApplicationError } from "../../http/application-error.ts";
import {
  CheckoutTokenExpiredError,
  CheckoutTokenInfrastructureError,
  CheckoutTokenInvalidError,
  createCartContentDigest,
  createPriceDigest,
  loadCheckoutTokenContext,
  signCartSummaryToken,
  signCheckoutConfirmationToken,
  tokenExpirationIso,
  verifyCartSummaryToken,
} from "../../security/checkout-tokens.ts";
import type {
  CheckoutTokenContext,
  CheckoutTokenSnapshot,
  VerifiedSummaryToken,
} from "../../security/checkout-tokens.ts";
import { executeServiceTransaction } from "../../services/service-transaction.ts";
import { systemSecurityClock } from "../../security/index.ts";
import { toCart } from "./cart.dto.ts";
import type { CartItemIssue } from "./cart.dto.ts";
import type {
  CartSummary,
  CartSummaryIssue,
  CartTotals,
  CheckoutConfirmation,
  ConfirmCheckout,
} from "./cart-summary.dto.ts";
import { calculateCartTotals } from "./cart-totals.ts";
import { validateConfirmCheckout } from "./cart-summary.validation.ts";
import { authorizeCartActor } from "./cart.service.ts";
import type { CartActor } from "./cart.service.ts";
import { listCartItems } from "./cart.repository.ts";
import type { CartRecord, CurrentCartLine } from "./cart.repository.ts";

type EvaluatedCart = Readonly<{
  totals: CartTotals | null;
  issues: readonly CartSummaryIssue[];
  checkoutEligible: boolean;
  snapshot: CheckoutTokenSnapshot | null;
}>;

function serviceUnavailable(): ApplicationError {
  return new ApplicationError({
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    publicDetail: "Checkout security is temporarily unavailable.",
  });
}

function businessConflict(
  code: string,
  detail: string,
  productId?: string,
): ApplicationError {
  return new ApplicationError({
    status: 409,
    code,
    publicDetail: detail,
    ...(productId === undefined ? {} : { extensions: { conflicts: { productId } } }),
  });
}

function currentLines(
  context: ReadContext,
  cart: CartRecord | undefined,
): readonly CurrentCartLine[] {
  return cart === undefined ? [] : listCartItems(context, cart.id);
}

function tokenSnapshot(
  cart: CartRecord,
  lines: readonly CurrentCartLine[],
  totals: CartTotals,
): CheckoutTokenSnapshot {
  return {
    cartId: cart.id,
    cartVersion: cart.version,
    lines: lines.map((line) => ({
      productId: line.product.id,
      quantity: line.item.quantity,
      priceMinor: line.product.priceMinor,
      currency: line.product.currency,
    })),
    totals,
  };
}

function cartIssues(
  cart: CartRecord | undefined,
  lines: readonly CurrentCartLine[],
  totals: CartTotals | null,
): readonly CartSummaryIssue[] {
  if (lines.length === 0) return [{ code: "CART_EMPTY", productId: null }];

  const view = toCart(cart, lines);
  const issues: CartSummaryIssue[] = [];
  for (const item of view.items) {
    for (const code of item.issues) {
      issues.push({ code, productId: item.product.id });
    }
  }
  if (
    totals === null &&
    !issues.some((issue) => issue.code === "MONEY_LIMIT_EXCEEDED")
  ) {
    issues.push({ code: "MONEY_LIMIT_EXCEEDED", productId: null });
  }
  return issues;
}

function evaluateCart(
  cart: CartRecord | undefined,
  lines: readonly CurrentCartLine[],
): EvaluatedCart {
  const totals = calculateCartTotals(lines.map((line) => ({
    priceMinor: line.product.priceMinor,
    quantity: line.item.quantity,
    currency: line.product.currency,
  })));
  const issues = cartIssues(cart, lines, totals);
  const eligible = lines.length > 0 && totals !== null && issues.length === 0;
  return {
    totals,
    issues,
    checkoutEligible: eligible,
    snapshot: lines.length > 0 && cart !== undefined && totals !== null
      ? tokenSnapshot(cart, lines, totals)
      : null,
  };
}

function securityContext(): CheckoutTokenContext {
  try {
    return loadCheckoutTokenContext();
  } catch (error) {
    if (error instanceof CheckoutTokenInfrastructureError) throw serviceUnavailable();
    throw error;
  }
}

function sameTotals(left: CartTotals, right: CartTotals): boolean {
  return left.subtotalMinor === right.subtotalMinor &&
    left.taxRateBps === right.taxRateBps &&
    left.taxMinor === right.taxMinor &&
    left.shippingMinor === right.shippingMinor &&
    left.totalMinor === right.totalMinor &&
    left.currency === right.currency;
}

function firstIssue(
  issues: readonly CartSummaryIssue[],
  code: CartItemIssue,
): CartSummaryIssue | undefined {
  return issues.find((issue) => issue.code === code);
}

function assertCurrentConditions(
  evaluated: EvaluatedCart,
  verified: VerifiedSummaryToken,
): CheckoutTokenSnapshot {
  const snapshot = evaluated.snapshot;
  if (evaluated.issues.some((issue) => issue.code === "CART_EMPTY")) {
    throw businessConflict("CART_EMPTY", "The cart is empty.");
  }
  if (snapshot === null) {
    throw businessConflict(
      "MONEY_LIMIT_EXCEEDED",
      "The cart monetary total exceeds the supported limit.",
    );
  }

  if (
    snapshot.cartId !== verified.cartId || snapshot.cartVersion !== verified.cartVersion ||
    createCartContentDigest(snapshot.lines) !== verified.contentDigest
  ) {
    throw businessConflict(
      "CONFIRMATION_STALE",
      "The cart no longer matches the confirmed summary.",
    );
  }
  if (createPriceDigest(snapshot.lines) !== verified.priceDigest) {
    throw businessConflict("PRICE_CHANGED", "A cart item price has changed.");
  }

  if (!evaluated.checkoutEligible) {
    const productArchived = firstIssue(evaluated.issues, "PRODUCT_ARCHIVED");
    if (productArchived !== undefined) {
      throw businessConflict(
        "PRODUCT_ARCHIVED",
        "The cart contains an archived product.",
        productArchived.productId ?? undefined,
      );
    }
    const categoryArchived = firstIssue(evaluated.issues, "CATEGORY_ARCHIVED");
    if (categoryArchived !== undefined) {
      throw businessConflict(
        "CATEGORY_ARCHIVED",
        "The cart contains a product in an archived category.",
        categoryArchived.productId ?? undefined,
      );
    }
    const stockInsufficient = firstIssue(evaluated.issues, "STOCK_INSUFFICIENT");
    if (stockInsufficient !== undefined) {
      throw businessConflict(
        "STOCK_INSUFFICIENT",
        "The cart contains a quantity that exceeds current stock.",
        stockInsufficient.productId ?? undefined,
      );
    }
    throw businessConflict(
      "MONEY_LIMIT_EXCEEDED",
      "The cart monetary total exceeds the supported limit.",
    );
  }
  if (!sameTotals(snapshot.totals, verified.totals)) {
    throw businessConflict(
      "CONFIRMATION_STALE",
      "The cart totals no longer match the confirmed summary.",
    );
  }
  return snapshot;
}

export async function getCartSummary(actor: CartActor): Promise<CartSummary> {
  const security = securityContext();
  const authorizedAt = systemSecurityClock.now();
  const evaluated = executeServiceTransaction(
    getDatabase(),
    { behavior: "deferred" },
    (context) => {
      const cart = authorizeCartActor(context, actor, authorizedAt);
      return evaluateCart(cart, currentLines(context, cart));
    },
  );

  if (!evaluated.checkoutEligible || evaluated.snapshot === null) {
    return {
      totals: evaluated.totals,
      checkoutEligible: false,
      issues: evaluated.issues,
      summaryToken: null,
      expiresAt: null,
    };
  }

  try {
    const signed = await signCartSummaryToken(
      security,
      actor,
      evaluated.snapshot,
      systemSecurityClock.now(),
    );
    return {
      totals: evaluated.totals,
      checkoutEligible: true,
      issues: evaluated.issues,
      summaryToken: signed.token,
      expiresAt: tokenExpirationIso(signed.expiresAt),
    };
  } catch (error) {
    if (error instanceof CheckoutTokenInfrastructureError) throw serviceUnavailable();
    throw error;
  }
}

export async function confirmCheckout(
  actor: CartActor,
  input: ConfirmCheckout,
): Promise<CheckoutConfirmation> {
  const values = validateConfirmCheckout(input);
  const security = securityContext();
  const verifiedAt = systemSecurityClock.now();

  let verified: VerifiedSummaryToken;
  try {
    verified = await verifyCartSummaryToken(
      security,
      actor,
      values.summaryToken,
      verifiedAt,
    );
  } catch (error) {
    if (error instanceof CheckoutTokenExpiredError) {
      throw businessConflict("CONFIRMATION_EXPIRED", "The cart summary has expired.");
    }
    if (error instanceof CheckoutTokenInvalidError) {
      throw businessConflict("CONFIRMATION_STALE", "The cart summary is invalid or stale.");
    }
    if (error instanceof CheckoutTokenInfrastructureError) throw serviceUnavailable();
    throw error;
  }

  const snapshot = executeServiceTransaction(
    getDatabase(),
    { behavior: "deferred" },
    (context) => {
      const cart = authorizeCartActor(context, actor, verifiedAt);
      const evaluated = evaluateCart(cart, currentLines(context, cart));
      return assertCurrentConditions(evaluated, verified);
    },
  );

  try {
    const signed = await signCheckoutConfirmationToken(
      security,
      actor,
      snapshot,
      values.idempotencyKey,
      verified.expiresAt,
      systemSecurityClock.now(),
    );
    return {
      confirmationToken: signed.token,
      expiresAt: tokenExpirationIso(signed.expiresAt),
    };
  } catch (error) {
    if (error instanceof CheckoutTokenExpiredError) {
      throw businessConflict("CONFIRMATION_EXPIRED", "The cart summary has expired.");
    }
    if (error instanceof CheckoutTokenInfrastructureError) throw serviceUnavailable();
    throw error;
  }
}
