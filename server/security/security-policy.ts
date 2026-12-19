import "server-only";

import type { SecurityProfile } from "../config/environment.ts";

export type SecurityCredential =
  | "session"
  | "guest-identity"
  | "guest-cart"
  | "pending-merge"
  | "guest-order-read"
  | "summary"
  | "confirmation";

const SECURITY_TTLS_MS: Readonly<Record<SecurityProfile, Readonly<Record<SecurityCredential, number>>>> = Object.freeze({
  standard: Object.freeze({
    session: 24 * 60 * 60 * 1000,
    "guest-identity": 30 * 24 * 60 * 60 * 1000,
    "guest-cart": 30 * 24 * 60 * 60 * 1000,
    "pending-merge": 24 * 60 * 60 * 1000,
    "guest-order-read": 7 * 24 * 60 * 60 * 1000,
    summary: 10 * 60 * 1000,
    confirmation: 5 * 60 * 1000,
  }),
  "qa-short-lived": Object.freeze({
    session: 5 * 60 * 1000,
    "guest-identity": 10 * 60 * 1000,
    "guest-cart": 10 * 60 * 1000,
    "pending-merge": 2 * 60 * 1000,
    "guest-order-read": 10 * 60 * 1000,
    summary: 60 * 1000,
    confirmation: 30 * 1000,
  }),
});

export function getSecurityTtlMilliseconds(
  profile: SecurityProfile,
  credential: SecurityCredential,
): number {
  const profileTtls = SECURITY_TTLS_MS[profile];
  if (profileTtls === undefined) {
    throw new TypeError("An allowed security profile is required.");
  }
  const ttl = profileTtls[credential];
  if (ttl === undefined) {
    throw new TypeError("An allowed security credential is required.");
  }
  return ttl;
}
