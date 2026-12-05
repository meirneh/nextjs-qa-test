import "server-only";

import {
  assertBodyFields,
  jsonPointer,
  requireField,
  requireJsonObject,
  requireString,
  validationError,
} from "../../http/validation.ts";
import type { ConfirmCheckout } from "./cart-summary.dto.ts";

const MAXIMUM_SUMMARY_TOKEN_LENGTH = 8192;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function validateConfirmCheckout(value: unknown): ConfirmCheckout {
  const body = requireJsonObject(value);
  assertBodyFields(body, ["summaryToken", "idempotencyKey"]);

  const summaryTokenTarget = { location: "body", path: jsonPointer("summaryToken") } as const;
  const summaryToken = requireString(requireField(body, "summaryToken"), summaryTokenTarget);
  if (
    summaryToken.length === 0 || summaryToken.length > MAXIMUM_SUMMARY_TOKEN_LENGTH ||
    summaryToken.trim() !== summaryToken
  ) {
    throw validationError(
      summaryTokenTarget,
      `Expected a non-empty token of at most ${MAXIMUM_SUMMARY_TOKEN_LENGTH} characters.`,
    );
  }

  const idempotencyTarget = { location: "body", path: jsonPointer("idempotencyKey") } as const;
  const idempotencyKey = requireString(
    requireField(body, "idempotencyKey"),
    idempotencyTarget,
  );
  if (!UUID_PATTERN.test(idempotencyKey)) {
    throw validationError(idempotencyTarget, "Expected a canonical lowercase UUID.");
  }

  return { summaryToken, idempotencyKey };
}
