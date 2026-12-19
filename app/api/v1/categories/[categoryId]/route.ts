import { ApplicationError } from "@/server/http/application-error.ts";
import { parseJsonBody } from "@/server/http/json-body.ts";
import { readQueryParameters } from "@/server/http/query-parameters.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse, noContentResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { getDatabase } from "@/server/database/index.ts";
import { createRepositoryReadContext } from "@/server/database/repository-context.ts";
import { requireAdministratorActor, resolveOptionalAuthorizationActor } from "@/server/http/authorization.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { deleteCategory, getCategory, getCategoryAdmin, updateCategory } from "@/server/modules/catalog/category.service.ts";
import { validateCategoryId, validateCategoryInput } from "@/server/modules/catalog/category.validation.ts";

export const runtime = "nodejs";
type RouteContext = Readonly<{ params: Promise<{ categoryId: string }> }>;

function failure(context: RequestContext, error: unknown, operationId: string): Response {
  logEvent({ level: error instanceof ApplicationError ? "warn" : "error", event: "categories.requestFailed", requestId: context.requestId, operationId, code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR" });
  return errorResponse(context, error);
}

export async function GET(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    readQueryParameters(new URL(request.url).searchParams, []);
    const id = validateCategoryId((await route.params).categoryId);
    const repositoryContext = createRepositoryReadContext(getDatabase());
    const actor = resolveOptionalAuthorizationActor(repositoryContext, request);
    const result = actor?.role === "ADMIN"
      ? getCategoryAdmin(id)
      : getCategory(id);
    logEvent({ level: "info", event: "categories.read", requestId: context.requestId, operationId: "getCategory" });
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "getCategory");
  }
}

export async function PATCH(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request);
    const actor = requireAdministratorActor(
      createRepositoryReadContext(getDatabase()),
      request,
    );
    readQueryParameters(new URL(request.url).searchParams, []);
    const id = validateCategoryId((await route.params).categoryId);
    const { name } = validateCategoryInput(await parseJsonBody(request), true);
    const result = await updateCategory(actor, id, { name });
    logEvent({ level: "info", event: "categories.updated", requestId: context.requestId, operationId: "updateCategory", transactionOutcome: "COMMIT" });
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "updateCategory");
  }
}

export async function DELETE(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    const actor = requireAdministratorActor(
      createRepositoryReadContext(getDatabase()),
      request,
    );
    readQueryParameters(new URL(request.url).searchParams, []);
    const id = validateCategoryId((await route.params).categoryId);
    await deleteCategory(actor, id);
    logEvent({ level: "info", event: "categories.deleted", requestId: context.requestId, operationId: "deleteCategory", transactionOutcome: "COMMIT" });
    return noContentResponse(context);
  } catch (error) {
    return failure(context, error, "deleteCategory");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({ status: 405, code: "METHOD_NOT_ALLOWED", publicDetail: "Method not allowed.", allow: "GET, PATCH, DELETE" }), "categoriesMethodNotAllowed");
}

export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS };
