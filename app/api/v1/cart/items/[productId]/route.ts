import { ApplicationError } from "@/server/http/application-error.ts";
import { parseJsonBody } from "@/server/http/json-body.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { resolveCartActor } from "@/server/modules/cart/cart-actor.service.ts";
import { removeCartItem, setCartItemQuantity } from "@/server/modules/cart/cart.service.ts";
import {
  parseExpectedCartVersion,
  validateSetCartItemQuantity,
  validateCartProductId,
} from "@/server/modules/cart/cart.validation.ts";

export const runtime = "nodejs";
type RouteContext = Readonly<{ params: Promise<{ productId: string }> }>;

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

export async function PATCH(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request);
    const actor = (await resolveCartActor(request)).actor;
    const productId = validateCartProductId((await route.params).productId);
    const input = validateSetCartItemQuantity(await parseJsonBody(request));
    const result = await setCartItemQuantity(actor, productId, input);
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "setCartItemQuantity");
  }
}

export async function DELETE(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    const actor = (await resolveCartActor(request)).actor;
    const productId = validateCartProductId((await route.params).productId);
    const input = parseExpectedCartVersion(new URL(request.url).searchParams);
    const result = await removeCartItem(actor, productId, input);
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "removeCartItem");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({
    status: 405,
    code: "METHOD_NOT_ALLOWED",
    publicDetail: "Method not allowed.",
    allow: "PATCH, DELETE",
  }), "cartItemMethodNotAllowed");
}

export {
  methodNotAllowed as GET,
  methodNotAllowed as POST,
  methodNotAllowed as PUT,
  methodNotAllowed as HEAD,
  methodNotAllowed as OPTIONS,
};
