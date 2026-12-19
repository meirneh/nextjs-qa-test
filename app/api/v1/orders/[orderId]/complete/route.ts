import { ApplicationError } from "@/server/http/application-error.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { getDatabase } from "@/server/database/index.ts";
import { createRepositoryReadContext } from "@/server/database/repository-context.ts";
import { requireAuthenticatedActor } from "@/server/http/authorization.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { completeOrder } from "@/server/modules/orders/order.service.ts";

export const runtime = "nodejs";
type RouteContext = Readonly<{ params: Promise<{ orderId: string }> }>;

function failure(context: RequestContext, error: unknown): Response {
  logEvent({ level: error instanceof ApplicationError ? "warn" : "error", event: "order.requestFailed", requestId: context.requestId, operationId: "completeOrder", code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR" });
  return errorResponse(context, error);
}

export async function POST(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    const actor = requireAuthenticatedActor(createRepositoryReadContext(getDatabase()), request);
    const result = await completeOrder({ session: { kind: "VALID", sessionId: actor.sessionId, userId: actor.userId, role: actor.role }, guest: { kind: "ABSENT" } }, (await route.params).orderId);
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error);
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({ status: 405, code: "METHOD_NOT_ALLOWED", publicDetail: "Method not allowed.", allow: "POST" }));
}

export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS };
