import { ApplicationError } from "@/server/http/application-error.ts";
import { parseJsonBody } from "@/server/http/json-body.ts";
import { readQueryParameters } from "@/server/http/query-parameters.ts";
import { assertNoRequestBody } from "@/server/http/request-body.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse, noContentResponse } from "@/server/http/responses.ts";
import { enforceSecurityBoundary, operationSecurity } from "@/server/http/security-boundary.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { deleteCategory, getCategory, updateCategory } from "@/server/modules/catalog/category.service.ts";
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
    enforceSecurityBoundary(operationSecurity.public);
    readQueryParameters(new URL(request.url).searchParams, []);
    await assertNoRequestBody(request);
    const id = validateCategoryId((await route.params).categoryId);
    const result = getCategory(id);
    logEvent({ level: "info", event: "categories.read", requestId: context.requestId, operationId: "getCategory" });
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "getCategory");
  }
}

export async function PATCH(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    enforceSecurityBoundary(operationSecurity.administrative);
    readQueryParameters(new URL(request.url).searchParams, []);
    const id = validateCategoryId((await route.params).categoryId);
    const { name } = validateCategoryInput(await parseJsonBody(request), true);
    const result = await updateCategory(id, { name });
    logEvent({ level: "info", event: "categories.updated", requestId: context.requestId, operationId: "updateCategory", transactionOutcome: "COMMIT" });
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "updateCategory");
  }
}

export async function DELETE(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    enforceSecurityBoundary(operationSecurity.administrative);
    readQueryParameters(new URL(request.url).searchParams, []);
    await assertNoRequestBody(request);
    const id = validateCategoryId((await route.params).categoryId);
    await deleteCategory(id);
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
