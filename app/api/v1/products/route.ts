import { ApplicationError } from "@/server/http/application-error.ts";
import { parseJsonBody } from "@/server/http/json-body.ts";
import { readQueryParameters } from "@/server/http/query-parameters.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { getDatabase } from "@/server/database/index.ts";
import { createRepositoryReadContext } from "@/server/database/repository-context.ts";
import { requireAdministratorActor, resolveOptionalAuthorizationActor } from "@/server/http/authorization.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { createProduct, listProducts, listProductsAdmin } from "@/server/modules/catalog/product.service.ts";
import { parseProductQuery, validateCreateProduct } from "@/server/modules/catalog/product.validation.ts";

export const runtime = "nodejs";

function failure(context: RequestContext, error: unknown, operationId: string): Response {
  logEvent({ level: error instanceof ApplicationError ? "warn" : "error", event: "products.requestFailed", requestId: context.requestId, operationId, code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR" });
  return errorResponse(context, error);
}

export async function GET(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    const query = parseProductQuery(new URL(request.url).searchParams);
    const repositoryContext = createRepositoryReadContext(getDatabase());
    const actor = query.visibility === "ACTIVE"
      ? resolveOptionalAuthorizationActor(repositoryContext, request)
      : requireAdministratorActor(repositoryContext, request);
    const result = actor?.role === "ADMIN"
      ? listProductsAdmin(query)
      : listProducts(query);
    logEvent({ level: "info", event: "products.listed", requestId: context.requestId, operationId: "listProducts" });
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "listProducts");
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
    const input = validateCreateProduct(await parseJsonBody(request));
    const result = await createProduct(actor, input);
    logEvent({ level: "info", event: "products.created", requestId: context.requestId, operationId: "createProduct", transactionOutcome: "COMMIT" });
    return jsonResponse(context, result, { status: 201, location: `/api/v1/products/${encodeURIComponent(result.id)}` });
  } catch (error) {
    return failure(context, error, "createProduct");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({ status: 405, code: "METHOD_NOT_ALLOWED", publicDetail: "Method not allowed.", allow: "GET, POST" }), "productsMethodNotAllowed");
}

export { methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS };
