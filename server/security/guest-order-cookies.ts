import "server-only";

import type { GeneralConfig } from "@/server/config/index.ts";
import {
  deleteSecurityCookie,
  readSecurityCookie,
  securityCookieName,
  serializeSecurityCookie,
} from "./cookies.ts";
import type {
  GuestCredentialContext,
  GuestOrderCredentialResolution,
} from "./guest-credentials.ts";
import {
  issueGuestOrderCredential,
  resolveGuestOrderCredential,
} from "./guest-credentials.ts";

const ORDER_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const COOKIE_VALUE_PATTERN = /^[A-Za-z0-9._~-]+$/;
const MAX_GUEST_ORDER_COOKIES = 10;

type ReceivedGuestOrderCookie = Readonly<{
  orderId: string;
  value: string;
  duplicate: boolean;
}>;

type ValidGuestOrderCookie = Readonly<{
  orderId: string;
  issuedAt: number;
}>;

function orderCookiePrefix(config: Pick<GeneralConfig, "appOrigin">): string {
  return securityCookieName(config, "order", "a").slice(0, -1);
}

function receivedGuestOrderCookies(
  request: Request,
  config: Pick<GeneralConfig, "appOrigin">,
): readonly ReceivedGuestOrderCookie[] {
  const header = request.headers.get("Cookie");
  if (header === null) return [];
  const prefix = orderCookiePrefix(config);
  const cookies = new Map<string, { value: string; duplicate: boolean }>();
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    const name = (separator < 0 ? part : part.slice(0, separator)).trim();
    if (!name.startsWith(prefix)) continue;
    const orderId = name.slice(prefix.length);
    if (!ORDER_ID_PATTERN.test(orderId) || securityCookieName(config, "order", orderId) !== name) continue;
    const value = separator < 0 ? "" : part.slice(separator + 1).trim();
    const previous = cookies.get(orderId);
    cookies.set(orderId, {
      value: previous?.value ?? value,
      duplicate: previous !== undefined || !COOKIE_VALUE_PATTERN.test(value),
    });
  }
  return [...cookies.entries()].map(([orderId, cookie]) => ({ orderId, ...cookie }));
}

function cookieClock(now: number): { now(): number } {
  return { now: () => now };
}

export async function guestOrderCookieHeaders(
  request: Request,
  config: Pick<GeneralConfig, "appOrigin">,
  context: GuestCredentialContext,
  access: Readonly<{
    orderId: string;
    guestId: string;
    guestAccessExpiresAt: number;
    guestIdentityExpiresAt: number;
  }>,
  now: number,
): Promise<readonly string[]> {
  const headers: string[] = [];
  const valid = new Map<string, ValidGuestOrderCookie>();
  for (const cookie of receivedGuestOrderCookies(request, config)) {
    const resolution = cookie.duplicate
      ? { status: "INVALID" as const }
      : await resolveGuestOrderCredential(context, cookie.value, cookie.orderId, now);
    if (resolution.status !== "VALID") {
      headers.push(deleteSecurityCookie(config, "order", cookie.orderId));
      continue;
    }
    valid.set(cookie.orderId, { orderId: cookie.orderId, issuedAt: resolution.issuedAt });
  }

  const expiration = Math.floor(
    Math.min(access.guestAccessExpiresAt, access.guestIdentityExpiresAt) / 1000,
  ) * 1000;
  if (expiration <= now) return headers;

  const replacesExisting = valid.delete(access.orderId);
  if (!replacesExisting) {
    while (valid.size >= MAX_GUEST_ORDER_COOKIES) {
      const oldest = [...valid.values()].sort((left, right) => left.issuedAt - right.issuedAt)[0];
      if (oldest === undefined) break;
      valid.delete(oldest.orderId);
      headers.push(deleteSecurityCookie(config, "order", oldest.orderId));
    }
  }

  const credential = await issueGuestOrderCredential(
    context,
    access.orderId,
    access.guestId,
    access.guestAccessExpiresAt,
    access.guestIdentityExpiresAt,
    now,
  );
  headers.push(serializeSecurityCookie(
    config,
    "order",
    credential.credential,
    credential.expiresAt,
    access.orderId,
    cookieClock(now),
  ));
  return headers;
}

export async function resolveGuestOrderCookie(
  request: Request,
  config: Pick<GeneralConfig, "appOrigin">,
  context: GuestCredentialContext,
  orderId: string,
  now: number,
): Promise<Extract<GuestOrderCredentialResolution, { status: "VALID" }> | undefined> {
  const cookie = readSecurityCookie(request, config, "order", orderId);
  if (cookie.status !== "present") return undefined;
  const resolution = await resolveGuestOrderCredential(context, cookie.value, orderId, now);
  return resolution.status === "VALID" ? resolution : undefined;
}
