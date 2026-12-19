import { ApplicationError } from "@/server/http/application-error.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { getCart } from "@/server/modules/cart/cart.service.ts";
import { resolveCartActor, secureBootstrapCart } from "@/server/modules/cart/cart-actor.service.ts";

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

export async function GET(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    if (request.headers.has("X-ShopHub-Request")) {
      const bootstrap = await secureBootstrapCart(request);
      const headers = new Headers();
      for (const value of bootstrap.setCookies) headers.append("Set-Cookie", value);
      for (const value of bootstrap.deleteCookies) headers.append("Set-Cookie", value);
      return jsonResponse(context, getCart(bootstrap.actor), { headers });
    }
    await assertRequestSecurity(request, { body: "forbidden" });
    const resolved = await resolveCartActor(request);
    return jsonResponse(context, getCart(resolved.actor));
  } catch (error) {
    return failure(context, error, "getCart");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({
    status: 405,
    code: "METHOD_NOT_ALLOWED",
    publicDetail: "Method not allowed.",
    allow: "GET",
  }), "cartMethodNotAllowed");
}

export {
  methodNotAllowed as POST,
  methodNotAllowed as PUT,
  methodNotAllowed as PATCH,
  methodNotAllowed as DELETE,
  methodNotAllowed as HEAD,
  methodNotAllowed as OPTIONS,
};
