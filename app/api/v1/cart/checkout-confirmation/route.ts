import { ApplicationError } from "@/server/http/application-error.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { parseJsonBody, JSON_BODY_LIMITS } from "@/server/http/json-body.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { resolveCartActor } from "@/server/modules/cart/cart-actor.service.ts";
import { confirmCheckout } from "@/server/modules/cart/cart-summary.service.ts";
import { validateConfirmCheckout } from "@/server/modules/cart/cart-summary.validation.ts";

export const runtime = "nodejs";

function failure(context: RequestContext, error: unknown, operationId: string): Response {
  logEvent({
    level: error instanceof ApplicationError ? "warn" : "error",
    event: "cart.requestFailed",
    requestId: context.requestId,
    operationId,
    code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR",
  });
  return errorResponse(context, error);
}

export async function POST(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request);
    const actor = (await resolveCartActor(request)).actor;
    const result = await confirmCheckout(
      actor,
      validateConfirmCheckout(await parseJsonBody(request, JSON_BODY_LIMITS.general)),
    );
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "confirmCheckout");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({
    status: 405,
    code: "METHOD_NOT_ALLOWED",
    publicDetail: "Method not allowed.",
    allow: "POST",
  }), "checkoutConfirmationMethodNotAllowed");
}

export {
  methodNotAllowed as GET,
  methodNotAllowed as PUT,
  methodNotAllowed as PATCH,
  methodNotAllowed as DELETE,
  methodNotAllowed as HEAD,
  methodNotAllowed as OPTIONS,
};
