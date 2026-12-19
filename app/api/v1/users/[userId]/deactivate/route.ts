import { ApplicationError } from "@/server/http/application-error.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { getDatabase } from "@/server/database/index.ts";
import { createRepositoryReadContext } from "@/server/database/repository-context.ts";
import { readQueryParameters } from "@/server/http/query-parameters.ts";
import { requireAdministratorActor } from "@/server/http/authorization.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { deactivateUser } from "@/server/modules/users/user.service.ts";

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

export async function POST(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    readQueryParameters(new URL(request.url).searchParams, []);
    const actor = requireAdministratorActor(
      createRepositoryReadContext(getDatabase()),
      request,
    );
    return jsonResponse(context, await deactivateUser(actor, (await route.params).userId));
  } catch (error) {
    return failure(context, error, "deactivateUser");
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
      allow: "POST",
    }),
    "userDeactivationMethodNotAllowed",
  );
}

export {
  methodNotAllowed as GET,
  methodNotAllowed as PUT,
  methodNotAllowed as PATCH,
  methodNotAllowed as DELETE,
  methodNotAllowed as HEAD,
  methodNotAllowed as OPTIONS,
};
