import { ApplicationError } from "@/server/http/application-error.ts";
import { parseJsonBody } from "@/server/http/json-body.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { readQueryParameters } from "@/server/http/query-parameters.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { getDatabase } from "@/server/database/index.ts";
import { createRepositoryReadContext } from "@/server/database/repository-context.ts";
import { requireAdministratorActor, resolveOptionalAuthorizationActor } from "@/server/http/authorization.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { createCategory, listCategories, listCategoriesAdmin } from "@/server/modules/catalog/category.service.ts";
import { parseCategoryQuery, validateCategoryInput } from "@/server/modules/catalog/category.validation.ts";

export const runtime = "nodejs";

function failure(context: RequestContext, error: unknown, operationId: string): Response {
  logEvent({ level: error instanceof ApplicationError ? "warn" : "error", event: "categories.requestFailed", requestId: context.requestId, operationId, code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR" });
  return errorResponse(context, error);
}

export async function GET(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    const query = parseCategoryQuery(new URL(request.url).searchParams);
    const repositoryContext = createRepositoryReadContext(getDatabase());
    const actor = query.visibility === "ACTIVE"
      ? resolveOptionalAuthorizationActor(repositoryContext, request)
      : requireAdministratorActor(repositoryContext, request);
    const result = actor?.role === "ADMIN"
      ? listCategoriesAdmin(query)
      : listCategories(query);
    logEvent({ level: "info", event: "categories.listed", requestId: context.requestId, operationId: "listCategories" });
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "listCategories");
  }
}

export async function POST(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request);
    const actor = requireAdministratorActor(
      createRepositoryReadContext(getDatabase()),
      request,
    );
    readQueryParameters(new URL(request.url).searchParams, []);
    const { name } = validateCategoryInput(await parseJsonBody(request));
    const result = await createCategory(actor, { name });
    logEvent({ level: "info", event: "categories.created", requestId: context.requestId, operationId: "createCategory", transactionOutcome: "COMMIT" });
    return jsonResponse(context, result, { status: 201, location: `/api/v1/categories/${encodeURIComponent(result.id)}` });
  } catch (error) {
    return failure(context, error, "createCategory");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({ status: 405, code: "METHOD_NOT_ALLOWED", publicDetail: "Method not allowed.", allow: "GET, POST" }), "categoriesMethodNotAllowed");
}

export { methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS };
