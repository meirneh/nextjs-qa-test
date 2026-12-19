import "server-only";

import type { GeneralConfig } from "../config/environment.ts";
import { readSecurityTime, systemSecurityClock } from "./clock.ts";
import type { SecurityClock } from "./clock.ts";

export type SecurityCookieKind =
  | "session"
  | "guest"
  | "cart"
  | "merge"
  | "order";

export type SecurityCookieResult =
  | { status: "missing" }
  | { status: "invalid" }
  | { status: "present"; value: string };

const IDENTIFIER_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const COOKIE_VALUE_PATTERN = /^[A-Za-z0-9._~-]+$/;

function secureTransport(config: Pick<GeneralConfig, "appOrigin">): boolean {
  return new URL(config.appOrigin).protocol === "https:";
}

function cookiePrefix(config: Pick<GeneralConfig, "appOrigin">): string {
  return secureTransport(config) ? "__Host-" : "";
}

export function securityCookieName(
  config: Pick<GeneralConfig, "appOrigin">,
  kind: SecurityCookieKind,
  orderId?: string,
): string {
  const prefix = cookiePrefix(config);
  if (kind === "session") return `${prefix}shophub_session`;
  if (kind === "guest") return `${prefix}shophub_guest`;
  if (kind === "cart") return `${prefix}shophub_cart`;
  if (kind === "merge") return `${prefix}shophub_merge`;
  if (kind !== "order") throw new TypeError("An allowed security cookie kind is required.");
  if (orderId === undefined || !IDENTIFIER_PATTERN.test(orderId)) {
    throw new TypeError("A valid order identifier is required for an order cookie.");
  }
  return `${prefix}shophub_order_${orderId}`;
}

function assertCookieValue(value: string): void {
  if (typeof value !== "string" || !COOKIE_VALUE_PATTERN.test(value)) {
    throw new TypeError("A safe security cookie value is required.");
  }
}

function cookieAttributes(
  config: Pick<GeneralConfig, "appOrigin">,
  maxAge: number,
): string {
  return `Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Lax${secureTransport(config) ? "; Secure" : ""}`;
}

export function serializeSecurityCookie(
  config: Pick<GeneralConfig, "appOrigin">,
  kind: SecurityCookieKind,
  value: string,
  expiresAt: number,
  orderId?: string,
  clock: SecurityClock = systemSecurityClock,
): string {
  assertCookieValue(value);
  if (!Number.isSafeInteger(expiresAt) || expiresAt < 0) {
    throw new TypeError("A non-negative safe integer cookie expiration is required.");
  }
  const now = readSecurityTime(clock);
  if (expiresAt <= now) throw new TypeError("A cookie expiration must be in the future.");
  const maxAge = Math.floor((expiresAt - now) / 1000);
  return `${securityCookieName(config, kind, orderId)}=${value}; ${cookieAttributes(config, maxAge)}`;
}

export function deleteSecurityCookie(
  config: Pick<GeneralConfig, "appOrigin">,
  kind: SecurityCookieKind,
  orderId?: string,
): string {
  return `${securityCookieName(config, kind, orderId)}=; ${cookieAttributes(config, 0)}`;
}

export function readSecurityCookie(
  request: Request,
  config: Pick<GeneralConfig, "appOrigin">,
  kind: SecurityCookieKind,
  orderId?: string,
): SecurityCookieResult {
  const header = request.headers.get("Cookie");
  if (header === null) return { status: "missing" };
  const expected = securityCookieName(config, kind, orderId);
  let result: string | undefined;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) {
      if (part.trim() === expected) return { status: "invalid" };
      continue;
    }
    const name = part.slice(0, separator).trim();
    if (name !== expected) continue;
    if (result !== undefined) return { status: "invalid" };
    const value = part.slice(separator + 1).trim();
    if (!COOKIE_VALUE_PATTERN.test(value)) return { status: "invalid" };
    result = value;
  }
  return result === undefined
    ? { status: "missing" }
    : { status: "present", value: result };
}
