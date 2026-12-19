import { ApplicationError } from "@/server/http/application-error.ts";
import { getRuntimeConfig } from "@/server/config/index.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { getDatabase } from "@/server/database/index.ts";
import { createRepositoryReadContext } from "@/server/database/repository-context.ts";
import { resolveOptionalAuthorizationActor } from "@/server/http/authorization.ts";
import { readSecurityCookie } from "@/server/security/cookies.ts";
import { GuestCredentialInfrastructureError, hashGuestOrderSubject, loadGuestCredentialContext } from "@/server/security/guest-credentials.ts";
import { resolveGuestOrderCookie } from "@/server/security/guest-order-cookies.ts";
import { systemSecurityClock } from "@/server/security/clock.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { getOrder } from "@/server/modules/orders/order.service.ts";
import { validateOrderId } from "@/server/modules/orders/order.validation.ts";

export const runtime = "nodejs";
type RouteContext = Readonly<{ params: Promise<{ orderId: string }> }>;

function failure(context: RequestContext, error: unknown): Response {
  logEvent({ level: error instanceof ApplicationError ? "warn" : "error", event: "order.requestFailed", requestId: context.requestId, operationId: "getOrder", code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR" });
  return errorResponse(context, error);
}

export async function GET(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    const orderId = validateOrderId((await route.params).orderId);
    const actor = resolveOptionalAuthorizationActor(createRepositoryReadContext(getDatabase()), request);
    const session = actor === undefined
      ? { kind: "ABSENT" as const }
      : { kind: "VALID" as const, sessionId: actor.sessionId, userId: actor.userId, role: actor.role };
    try {
      return jsonResponse(context, getOrder({ session, guest: { kind: "ABSENT" } }, orderId));
    } catch (error) {
      if (!(error instanceof ApplicationError) || error.options.status !== 404) throw error;
    }

    const config = getRuntimeConfig();
    const guestOrderCookie = readSecurityCookie(request, config.general, "order", orderId);
    if (guestOrderCookie.status !== "present") {
      throw new ApplicationError({ status: 404, code: "RESOURCE_NOT_FOUND", publicDetail: "Order not found." });
    }

    let security: ReturnType<typeof loadGuestCredentialContext>;
    try {
      security = loadGuestCredentialContext();
    } catch (error) {
      if (error instanceof GuestCredentialInfrastructureError) {
        throw new ApplicationError({ status: 503, code: "SERVICE_UNAVAILABLE", publicDetail: "Guest credential security infrastructure is unavailable." });
      }
      throw error;
    }
    const resolved = await resolveGuestOrderCookie(
      request,
      config.general,
      security,
      orderId,
      systemSecurityClock.now(),
    );
    if (resolved !== undefined) {
      return jsonResponse(context, getOrder({
        session,
        guest: {
          kind: "VALID",
          orderId: resolved.orderId,
          subjectHash: hashGuestOrderSubject(security.masterKey, resolved.guestId),
          expiresAt: resolved.expiresAt,
        },
      }, orderId));
    }
    throw new ApplicationError({ status: 404, code: "RESOURCE_NOT_FOUND", publicDetail: "Order not found." });
  } catch (error) {
    return failure(context, error);
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({ status: 405, code: "METHOD_NOT_ALLOWED", publicDetail: "Method not allowed.", allow: "GET" }));
}

export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS };

