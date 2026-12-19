import { ApplicationError } from "@/server/http/application-error.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { deleteSecurityCookie } from "@/server/security/index.ts";
import { getRuntimeConfig } from "@/server/config/index.ts";
import { getPendingCartMerge, retryCartMerge } from "@/server/modules/cart/cart-merge.service.ts";
import { parseJsonBody, JSON_BODY_LIMITS } from "@/server/http/json-body.ts";
import { resolvePendingMergeAuthorization } from "@/server/http/pending-merge-authorization.ts";
import { validateRetryMerge } from "@/server/modules/cart/cart-merge.validation.ts";
import { logEvent } from "@/server/logging/logger.ts";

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
    await assertRequestSecurity(request, { body: "forbidden" });
    const authorization = await resolvePendingMergeAuthorization(request);
    const result = getPendingCartMerge(authorization.actor);
    const headers = result.status === "NONE" && authorization.cookiePresent
      ? { "Set-Cookie": deleteSecurityCookie(getRuntimeConfig().general, "merge") }
      : undefined;
    return jsonResponse(context, result, headers === undefined ? {} : { headers });
  } catch (error) {
    return failure(context, error, "getPendingCartMerge");
  }
}

export async function POST(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request);
    const authorization = await resolvePendingMergeAuthorization(request);
    const result = await retryCartMerge(
      authorization.actor,
      validateRetryMerge(await parseJsonBody(request, JSON_BODY_LIMITS.general)),
    );
    const headers = result.status === "MERGED" || result.status === "NO_PENDING_SOURCE"
      ? { "Set-Cookie": deleteSecurityCookie(getRuntimeConfig().general, "merge") }
      : undefined;
    return jsonResponse(context, result, headers === undefined ? {} : { headers });
  } catch (error) {
    return failure(context, error, "retryCartMerge");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({
    status: 405,
    code: "METHOD_NOT_ALLOWED",
    publicDetail: "Method not allowed.",
    allow: "GET, POST",
  }), "cartMergeMethodNotAllowed");
}

export {
  methodNotAllowed as PUT,
  methodNotAllowed as PATCH,
  methodNotAllowed as DELETE,
  methodNotAllowed as HEAD,
  methodNotAllowed as OPTIONS,
};
