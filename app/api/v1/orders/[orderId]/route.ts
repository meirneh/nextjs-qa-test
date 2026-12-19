import { ApplicationError } from "@/server/http/application-error.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { getDatabase } from "@/server/database/index.ts";
import { createRepositoryReadContext } from "@/server/database/repository-context.ts";
import { resolveOptionalAuthorizationActor } from "@/server/http/authorization.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { getOrder } from "@/server/modules/orders/order.service.ts";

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
    const actor = resolveOptionalAuthorizationActor(createRepositoryReadContext(getDatabase()), request);
    const order = getOrder({
      session: actor === undefined
        ? { kind: "ABSENT" }
        : { kind: "VALID", sessionId: actor.sessionId, userId: actor.userId, role: actor.role },
      guest: { kind: "ABSENT" },
    }, (await route.params).orderId);
    return jsonResponse(context, order);
  } catch (error) {
    return failure(context, error);
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({ status: 405, code: "METHOD_NOT_ALLOWED", publicDetail: "Method not allowed.", allow: "GET" }));
}

export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS };

