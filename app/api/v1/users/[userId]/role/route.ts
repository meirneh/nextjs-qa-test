import { ApplicationError } from "@/server/http/application-error.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { getDatabase } from "@/server/database/index.ts";
import { createRepositoryReadContext } from "@/server/database/repository-context.ts";
import { parseJsonBody } from "@/server/http/json-body.ts";
import { readQueryParameters } from "@/server/http/query-parameters.ts";
import { requireAdministratorActor } from "@/server/http/authorization.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { setUserRole } from "@/server/modules/users/user.service.ts";

export const runtime = "nodejs";
type RouteContext = Readonly<{ params: Promise<{ userId: string }> }>;

function failure(context: RequestContext, error: unknown, operationId: string): Response {
  logEvent({
    level: error instanceof ApplicationError ? "warn" : "error",
    event: "users.requestFailed",
    requestId: context.requestId,
    operationId,
    code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR",
  });
  return errorResponse(context, error);
}

export async function PUT(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request);
    readQueryParameters(new URL(request.url).searchParams, []);
    const actor = requireAdministratorActor(
      createRepositoryReadContext(getDatabase()),
      request,
    );
    const input = await parseJsonBody(request);
    return jsonResponse(context, await setUserRole(actor, (await route.params).userId, input));
  } catch (error) {
    return failure(context, error, "setUserRole");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(
    context,
    new ApplicationError({
      status: 405,
      code: "METHOD_NOT_ALLOWED",
      publicDetail: "Method not allowed.",
      allow: "PUT",
    }),
    "userRoleMethodNotAllowed",
  );
}

export {
  methodNotAllowed as GET,
  methodNotAllowed as POST,
  methodNotAllowed as PATCH,
  methodNotAllowed as DELETE,
  methodNotAllowed as HEAD,
  methodNotAllowed as OPTIONS,
};
