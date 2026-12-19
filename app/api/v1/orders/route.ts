import { ApplicationError } from "@/server/http/application-error.ts";
import { getRuntimeConfig } from "@/server/config/index.ts";
import { getDatabase } from "@/server/database/index.ts";
import { createRepositoryReadContext } from "@/server/database/repository-context.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { parseJsonBody, JSON_BODY_LIMITS } from "@/server/http/json-body.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { requireAuthenticatedActor } from "@/server/http/authorization.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { findCart } from "@/server/modules/cart/cart.repository.ts";
import { hashGuestCartCredential, loadGuestCredentialContext, resolveGuestIdentityCredential } from "@/server/security/guest-credentials.ts";
import { readSecurityCookie } from "@/server/security/cookies.ts";
import { SessionInfrastructureError, resolveSession } from "@/server/modules/identity/session.service.ts";
import { GuestCredentialInfrastructureError } from "@/server/security/guest-credentials.ts";
import { systemSecurityClock } from "@/server/security/clock.ts";
import { guestOrderCookieHeaders } from "@/server/security/guest-order-cookies.ts";
import { checkout } from "@/server/modules/orders/checkout.service.ts";
import type { CheckoutActorContext } from "@/server/modules/orders/checkout.service.ts";
import { validateCheckoutKey } from "@/server/modules/orders/checkout.validation.ts";
import { listOrders } from "@/server/modules/orders/order.service.ts";
import { parseOrderQuery } from "@/server/modules/orders/order.validation.ts";

export const runtime = "nodejs";

function failure(context: RequestContext, error: unknown, operationId: string): Response {
  logEvent({ level: error instanceof ApplicationError ? "warn" : "error", event: "order.requestFailed",
    requestId: context.requestId, operationId, code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR" });
  return errorResponse(context, error);
}

function securityUnavailable(detail: string): ApplicationError {
  return new ApplicationError({ status: 503, code: "SERVICE_UNAVAILABLE", publicDetail: detail });
}

function resolveSessionContext(request: Request): CheckoutActorContext["session"] {
  const config = getRuntimeConfig();
  const cookie = readSecurityCookie(request, config.general, "session");
  if (cookie.status === "missing") return { kind: "ABSENT" };
  if (cookie.status === "invalid") return { kind: "INVALID" };
  try {
    const resolution = resolveSession(createRepositoryReadContext(getDatabase()), cookie.value);
    if (resolution.status !== "VALID") return { kind: "INVALID" };
    return { kind: "VALID", sessionId: resolution.session.id, userId: resolution.user.id };
  } catch (error) {
    if (error instanceof SessionInfrastructureError) {
      throw securityUnavailable("Session security infrastructure is unavailable.");
    }
    throw error;
  }
}

async function resolveCheckoutActorContext(request: Request): Promise<CheckoutActorContext> {
  const session = resolveSessionContext(request);
  if (session.kind === "INVALID") return { session, guest: { kind: "ABSENT" } };

  const config = getRuntimeConfig();
  const guestCookie = readSecurityCookie(request, config.general, "guest");
  if (guestCookie.status === "missing") return { session, guest: { kind: "ABSENT" } };
  if (guestCookie.status === "invalid") return { session, guest: { kind: "INVALID" } };

  let security: ReturnType<typeof loadGuestCredentialContext>;
  try {
    security = loadGuestCredentialContext();
  } catch (error) {
    if (error instanceof GuestCredentialInfrastructureError) {
      throw securityUnavailable("Guest credential security infrastructure is unavailable.");
    }
    throw error;
  }

  const now = systemSecurityClock.now();
  let guestIdentity: Awaited<ReturnType<typeof resolveGuestIdentityCredential>>;
  try {
    guestIdentity = await resolveGuestIdentityCredential(security, guestCookie.value, now);
  } catch (error) {
    if (error instanceof GuestCredentialInfrastructureError) {
      throw securityUnavailable("Guest credential security infrastructure is unavailable.");
    }
    throw error;
  }

  if (guestIdentity.status !== "VALID") {
    return { session, guest: { kind: guestIdentity.status === "INVALID" ? "INVALID" : "ABSENT" } };
  }

  if (session.kind === "VALID") {
    return {
      session,
      guest: { kind: "VALID", guestId: guestIdentity.guestId, expiresAt: guestIdentity.expiresAt },
    };
  }

  const cartCookie = readSecurityCookie(request, config.general, "cart");
  let cartActor: Extract<CheckoutActorContext["guest"], { kind: "VALID" }>["cartActor"];
  if (cartCookie.status === "present") {
    const cartHash = hashGuestCartCredential(security, cartCookie.value);
    if (cartHash !== undefined) {
      const cart = findCart(createRepositoryReadContext(getDatabase()), { guestTokenHash: cartHash });
      if (cart !== undefined && cart.userId === null && cart.guestExpiresAt !== null) {
        cartActor = { kind: "GUEST", guestTokenHash: cartHash, expiresAt: cart.guestExpiresAt };
      }
    }
  }

  return {
    session,
    guest: { kind: "VALID", guestId: guestIdentity.guestId, expiresAt: guestIdentity.expiresAt, cartActor },
  };
}

export async function POST(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request);
    const idempotencyKey = validateCheckoutKey(request.headers.get("Idempotency-Key") ?? undefined);
    const actor = await resolveCheckoutActorContext(request);
    const result = await checkout(
      actor,
      await parseJsonBody(request, JSON_BODY_LIMITS.general),
      idempotencyKey,
    );
    const location = `/api/v1/orders/${encodeURIComponent(result.result.orderId)}`;
    const headers = new Headers({ "Idempotency-Replayed": String(result.replayed) });
    if (result.guestOrderAccess !== undefined) {
      let security: ReturnType<typeof loadGuestCredentialContext>;
      try {
        security = loadGuestCredentialContext();
      } catch (error) {
        if (error instanceof GuestCredentialInfrastructureError) {
          throw securityUnavailable("Guest credential security infrastructure is unavailable.");
        }
        throw error;
      }
      for (const cookie of await guestOrderCookieHeaders(
        request,
        getRuntimeConfig().general,
        security,
        result.guestOrderAccess,
        systemSecurityClock.now(),
      )) headers.append("Set-Cookie", cookie);
    }
    if (result.replayed) {
      headers.set("Location", location);
      return jsonResponse(context, result.result, { headers });
    }
    return jsonResponse(context, result.result, { status: 201, location, headers });
  } catch (error) {
    return failure(context, error, "checkout");
  }
}

export async function GET(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    const actor = requireAuthenticatedActor(createRepositoryReadContext(getDatabase()), request);
    const query = parseOrderQuery(new URL(request.url).searchParams);
    return jsonResponse(context, listOrders({ session: { kind: "VALID", sessionId: actor.sessionId, userId: actor.userId, role: actor.role }, guest: { kind: "ABSENT" } }, query));
  } catch (error) {
    return failure(context, error, "listOrders");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({ status: 405, code: "METHOD_NOT_ALLOWED", publicDetail: "Method not allowed.", allow: "GET, POST" }), "ordersMethodNotAllowed");
}

export { methodNotAllowed as PUT, methodNotAllowed as PATCH,
  methodNotAllowed as DELETE, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS };
