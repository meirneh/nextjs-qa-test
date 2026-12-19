import { ApplicationError } from "@/server/http/application-error.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { parseJsonBody } from "@/server/http/json-body.ts";
import { resolvePendingMergeAuthorization } from "@/server/http/pending-merge-authorization.ts";
import {
  parseMergeExpectedVersion,
  validateMergeProductId,
  validateReduceMergeItem,
} from "@/server/modules/cart/cart-merge.validation.ts";
import { reducePendingMergeItem, removePendingMergeItem } from "@/server/modules/cart/cart-merge.service.ts";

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
    const authorization = await resolvePendingMergeAuthorization(request);
    const productId = validateMergeProductId((await route.params).productId);
    const result = await reducePendingMergeItem(
      authorization.actor,
      productId,
      validateReduceMergeItem(await parseJsonBody(request)),
    );
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "reducePendingMergeItem");
  }
}

export async function DELETE(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    const authorization = await resolvePendingMergeAuthorization(request);
    const productId = validateMergeProductId((await route.params).productId);
    const result = await removePendingMergeItem(
      authorization.actor,
      productId,
      parseMergeExpectedVersion(new URL(request.url).searchParams),
    );
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "removePendingMergeItem");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({
    status: 405,
    code: "METHOD_NOT_ALLOWED",
    publicDetail: "Method not allowed.",
    allow: "PATCH, DELETE",
  }), "cartMergeItemMethodNotAllowed");
}

export {
  methodNotAllowed as GET,
  methodNotAllowed as POST,
  methodNotAllowed as PUT,
  methodNotAllowed as HEAD,
  methodNotAllowed as OPTIONS,
};
