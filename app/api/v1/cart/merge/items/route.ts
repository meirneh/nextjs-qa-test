import { ApplicationError } from "@/server/http/application-error.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { clearPendingMergeItems } from "@/server/modules/cart/cart-merge.service.ts";
import { parseMergeExpectedVersion } from "@/server/modules/cart/cart-merge.validation.ts";
import { resolvePendingMergeAuthorization } from "@/server/http/pending-merge-authorization.ts";
import { jsonResponse } from "@/server/http/responses.ts";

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

export async function DELETE(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    const authorization = await resolvePendingMergeAuthorization(request);
    const result = await clearPendingMergeItems(
      authorization.actor,
      parseMergeExpectedVersion(new URL(request.url).searchParams),
    );
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "clearPendingMergeItems");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({
    status: 405,
    code: "METHOD_NOT_ALLOWED",
    publicDetail: "Method not allowed.",
    allow: "DELETE",
  }), "cartMergeItemsMethodNotAllowed");
}

export {
  methodNotAllowed as GET,
  methodNotAllowed as POST,
  methodNotAllowed as PUT,
  methodNotAllowed as PATCH,
  methodNotAllowed as HEAD,
  methodNotAllowed as OPTIONS,
};
