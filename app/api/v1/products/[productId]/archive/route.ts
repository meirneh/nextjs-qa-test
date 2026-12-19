import { ApplicationError } from "@/server/http/application-error.ts";
import { parseJsonBody } from "@/server/http/json-body.ts";
import { readQueryParameters } from "@/server/http/query-parameters.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { getDatabase } from "@/server/database/index.ts";
import { createRepositoryReadContext } from "@/server/database/repository-context.ts";
import { requireAdministratorActor } from "@/server/http/authorization.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { archiveProduct } from "@/server/modules/catalog/product.service.ts";
import { validateExpectedVersion, validateProductId } from "@/server/modules/catalog/product.validation.ts";

export const runtime = "nodejs";
type RouteContext = Readonly<{ params: Promise<{ productId: string }> }>;

function failure(context: RequestContext, error: unknown, operationId: string): Response {
  logEvent({ level: error instanceof ApplicationError ? "warn" : "error", event: "products.requestFailed", requestId: context.requestId, operationId, code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR" });
  return errorResponse(context, error);
}

export async function POST(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request);
    const actor = requireAdministratorActor(
      createRepositoryReadContext(getDatabase()),
      request,
    );
    readQueryParameters(new URL(request.url).searchParams, []);
    const id = validateProductId((await route.params).productId);
    const input = validateExpectedVersion(await parseJsonBody(request));
    const result = await archiveProduct(actor, id, input);
    logEvent({ level: "info", event: "products.archived", requestId: context.requestId, operationId: "archiveProduct", transactionOutcome: "COMMIT" });
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "archiveProduct");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({ status: 405, code: "METHOD_NOT_ALLOWED", publicDetail: "Method not allowed.", allow: "POST" }), "productsMethodNotAllowed");
}

export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS };
