import { ApplicationError } from "@/server/http/application-error.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse } from "@/server/http/responses.ts";
import { enforceSecurityBoundary, operationSecurity } from "@/server/http/security-boundary.ts";
import { logEvent } from "@/server/logging/logger.ts";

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

export async function PATCH(request: Request, _route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    enforceSecurityBoundary(operationSecurity.pendingMerge);
    throw new Error("The pending merge security boundary did not fail closed.");
  } catch (error) {
    return failure(context, error, "reducePendingMergeItem");
  }
}

export async function DELETE(request: Request, _route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    enforceSecurityBoundary(operationSecurity.pendingMerge);
    throw new Error("The pending merge security boundary did not fail closed.");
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
