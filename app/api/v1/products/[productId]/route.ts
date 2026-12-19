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
import { deleteProduct, getProduct, getProductAdmin, updateProduct } from "@/server/modules/catalog/product.service.ts";
import { parseDeleteProductQuery, validateProductId, validateUpdateProduct } from "@/server/modules/catalog/product.validation.ts";

export const runtime = "nodejs";
type RouteContext = Readonly<{ params: Promise<{ productId: string }> }>;

function failure(context: RequestContext, error: unknown, operationId: string): Response {
  logEvent({ level: error instanceof ApplicationError ? "warn" : "error", event: "products.requestFailed", requestId: context.requestId, operationId, code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR" });
  return errorResponse(context, error);
}

export async function GET(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    readQueryParameters(new URL(request.url).searchParams, []);
    const id = validateProductId((await route.params).productId);
    const repositoryContext = createRepositoryReadContext(getDatabase());
    const actor = resolveOptionalAuthorizationActor(repositoryContext, request);
    const result = actor?.role === "ADMIN"
      ? getProductAdmin(id)
      : getProduct(id);
    logEvent({ level: "info", event: "products.read", requestId: context.requestId, operationId: "getProduct" });
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "getProduct");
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
    const id = validateProductId((await route.params).productId);
    const input = validateUpdateProduct(await parseJsonBody(request));
    const result = await updateProduct(actor, id, input);
    logEvent({ level: "info", event: "products.updated", requestId: context.requestId, operationId: "updateProduct", transactionOutcome: "COMMIT" });
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "updateProduct");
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
    const input = parseDeleteProductQuery(new URL(request.url).searchParams);
    const id = validateProductId((await route.params).productId);
    await deleteProduct(actor, id, input);
    logEvent({ level: "info", event: "products.deleted", requestId: context.requestId, operationId: "deleteProduct", transactionOutcome: "COMMIT" });
    return noContentResponse(context);
  } catch (error) {
    return failure(context, error, "deleteProduct");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({ status: 405, code: "METHOD_NOT_ALLOWED", publicDetail: "Method not allowed.", allow: "GET, PATCH, DELETE" }), "productsMethodNotAllowed");
}

export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS };
