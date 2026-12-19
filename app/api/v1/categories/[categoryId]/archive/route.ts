import { ApplicationError } from "@/server/http/application-error.ts";
import { readQueryParameters } from "@/server/http/query-parameters.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { getDatabase } from "@/server/database/index.ts";
import { createRepositoryReadContext } from "@/server/database/repository-context.ts";
import { requireAdministratorActor } from "@/server/http/authorization.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { archiveCategory } from "@/server/modules/catalog/category.service.ts";
import { validateCategoryId } from "@/server/modules/catalog/category.validation.ts";

export const runtime = "nodejs";
type RouteContext = Readonly<{ params: Promise<{ categoryId: string }> }>;

function failure(context: RequestContext, error: unknown, operationId: string): Response {
  logEvent({ level: error instanceof ApplicationError ? "warn" : "error", event: "categories.requestFailed", requestId: context.requestId, operationId, code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR" });
  return errorResponse(context, error);
}

export async function POST(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    const actor = requireAdministratorActor(
      createRepositoryReadContext(getDatabase()),
      request,
    );
    readQueryParameters(new URL(request.url).searchParams, []);
    const id = validateCategoryId((await route.params).categoryId);
    const result = await archiveCategory(actor, id);
    logEvent({ level: "info", event: "categories.archived", requestId: context.requestId, operationId: "archiveCategory", transactionOutcome: "COMMIT" });
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "archiveCategory");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({ status: 405, code: "METHOD_NOT_ALLOWED", publicDetail: "Method not allowed.", allow: "POST" }), "categoriesMethodNotAllowed");
}

export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS };
