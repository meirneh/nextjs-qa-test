import "server-only";

import { ApplicationError } from "../../http/application-error.ts";
import { jsonPointer, requireJsonObject, requireString, validationError } from "../../http/validation.ts";
import { normalizeEmail, validatePersonalName } from "../users/user.validation.ts";
import type { CheckoutRequest } from "./checkout.dto.ts";

type BodyPath = "" | `/${string}`;

function object(value: unknown, path: BodyPath, fields: readonly string[]): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw validationError({ location: "body", path }, "Expected a JSON object.", "INVALID_TYPE");
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!fields.includes(key)) throw validationError({ location: "body", path: `${path}/${key.replace(/~/g, "~0").replace(/\//g, "~1")}` }, "Unknown field.");
  }
  for (const key of fields) {
    if (!Object.hasOwn(record, key)) throw validationError({ location: "body", path: `${path}/${key}` }, "This field is required.");
  }
  return record;
}

function text(value: unknown, path: BodyPath, max: number): string {
  const target = { location: "body", path } as const;
  const result = requireString(value, target).trim();
  if (result.includes("\0") || Array.from(result).length < 1 || Array.from(result).length > max) {
    throw validationError(target, `Expected 1-${max} Unicode code points after trimming and no null characters.`);
  }
  return result;
}

export function validateCheckoutRequest(input: unknown): CheckoutRequest {
  const root = requireJsonObject(input);
  object(root, "", ["confirmationToken", "customer", "shipping", "payment"]);
  const customer = object(root.customer, "/customer", ["firstName", "lastName", "email", "phone"]);
  const shipping = object(root.shipping, "/shipping", ["address", "city", "state", "zipCode"]);
  const payment = object(root.payment, "/payment", ["scenario"]);
  const target = (path: BodyPath) => ({ location: "body", path } as const);
  const confirmationToken = requireString(root.confirmationToken, target(jsonPointer("confirmationToken")));
  if (!confirmationToken || confirmationToken.length > 8192 || confirmationToken.trim() !== confirmationToken) {
    throw validationError(target("/confirmationToken"), "Expected a non-empty token of at most 8192 characters.");
  }
  const phone = requireString(customer.phone, target("/customer/phone"));
  if (!/^[0-9]{10}$/.test(phone)) throw validationError(target("/customer/phone"), "Expected exactly 10 digits.");
  const zipCode = requireString(shipping.zipCode, target("/shipping/zipCode"));
  if (!/^[0-9]{5}$/.test(zipCode)) throw validationError(target("/shipping/zipCode"), "Expected exactly 5 digits.");
  const scenario = requireString(payment.scenario, target("/payment/scenario"));
  if (scenario !== "APPROVED" && scenario !== "REJECTED") throw validationError(target("/payment/scenario"), "Expected APPROVED or REJECTED.");
  return {
    confirmationToken,
    customer: {
      firstName: validatePersonalName(customer.firstName, target("/customer/firstName")),
      lastName: validatePersonalName(customer.lastName, target("/customer/lastName")),
      email: normalizeEmail(customer.email, target("/customer/email")), phone,
    },
    shipping: { address: text(shipping.address, "/shipping/address", 200), city: text(shipping.city, "/shipping/city", 100), state: text(shipping.state, "/shipping/state", 100), zipCode },
    payment: { scenario },
  };
}

export function validateCheckoutKey(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)) {
    throw new ApplicationError({ status: 400, code: "INVALID_IDEMPOTENCY_KEY", publicDetail: "A canonical lowercase UUID Idempotency-Key is required." });
  }
  return value;
}
