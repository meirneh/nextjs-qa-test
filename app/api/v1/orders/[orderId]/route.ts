import { ApplicationError } from "@/server/http/application-error.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse } from "@/server/http/responses.ts";
import { enforceSecurityBoundary, operationSecurity } from "@/server/http/security-boundary.ts";
import { logEvent } from "@/server/logging/logger.ts";

export const runtime = "nodejs";

function failure(context: RequestContext, error: unknown): Response {
  logEvent({ level: error instanceof ApplicationError ? "warn" : "error", event: "order.requestFailed", requestId: context.requestId, operationId: "getOrder", code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR" });
  return errorResponse(context, error);
}

export async function GET(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    enforceSecurityBoundary(operationSecurity.authenticated);
    throw new Error("The order details security boundary did not fail closed.");
  } catch (error) {
    return failure(context, error);
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({ status: 405, code: "METHOD_NOT_ALLOWED", publicDetail: "Method not allowed.", allow: "GET" }));
}

export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS };

