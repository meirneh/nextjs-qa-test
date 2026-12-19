import { ApplicationError } from "@/server/http/application-error.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { parseJsonBody } from "@/server/http/json-body.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { addCartItem, clearCart } from "@/server/modules/cart/cart.service.ts";
import { resolveCartActor } from "@/server/modules/cart/cart-actor.service.ts";
import { validateAddCartItem, parseExpectedCartVersion } from "@/server/modules/cart/cart.validation.ts";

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
    const result = await addCartItem(actor, validateAddCartItem(await parseJsonBody(request)));
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "addCartItem");
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    const actor = (await resolveCartActor(request)).actor;
    const input = parseExpectedCartVersion(new URL(request.url).searchParams);
    const result = await clearCart(actor, input);
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "clearCart");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({
    status: 405,
    code: "METHOD_NOT_ALLOWED",
    publicDetail: "Method not allowed.",
    allow: "POST, DELETE",
  }), "cartItemsMethodNotAllowed");
}

export {
  methodNotAllowed as GET,
  methodNotAllowed as PUT,
  methodNotAllowed as PATCH,
  methodNotAllowed as HEAD,
  methodNotAllowed as OPTIONS,
};
