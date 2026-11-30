import { ApplicationError } from "@/server/http/application-error.ts";
import { parseJsonBody } from "@/server/http/json-body.ts";
import { readQueryParameters } from "@/server/http/query-parameters.ts";
import { assertNoRequestBody } from "@/server/http/request-body.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse, noContentResponse } from "@/server/http/responses.ts";
import { enforceSecurityBoundary, operationSecurity } from "@/server/http/security-boundary.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { deleteProduct, getProduct, updateProduct } from "@/server/modules/catalog/product.service.ts";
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
    enforceSecurityBoundary(operationSecurity.public);
    readQueryParameters(new URL(request.url).searchParams, []);
    await assertNoRequestBody(request);
    const id = validateProductId((await route.params).productId);
    const result = getProduct(id);
    logEvent({ level: "info", event: "products.read", requestId: context.requestId, operationId: "getProduct" });
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "getProduct");
  }
}

export async function PATCH(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    enforceSecurityBoundary(operationSecurity.administrative);
    readQueryParameters(new URL(request.url).searchParams, []);
    const id = validateProductId((await route.params).productId);
    const input = validateUpdateProduct(await parseJsonBody(request));
    const result = await updateProduct(id, input);
    logEvent({ level: "info", event: "products.updated", requestId: context.requestId, operationId: "updateProduct", transactionOutcome: "COMMIT" });
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "updateProduct");
  }
}

export async function DELETE(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    enforceSecurityBoundary(operationSecurity.administrative);
    const input = parseDeleteProductQuery(new URL(request.url).searchParams);
    await assertNoRequestBody(request);
    const id = validateProductId((await route.params).productId);
    await deleteProduct(id, input);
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
