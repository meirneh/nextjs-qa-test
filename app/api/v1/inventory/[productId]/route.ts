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
import { getInventory, setInventory } from "@/server/modules/inventory/inventory.service.ts";
import {
  validateInventoryProductId,
  validateSetInventory,
} from "@/server/modules/inventory/inventory.validation.ts";

export const runtime = "nodejs";
type RouteContext = Readonly<{ params: Promise<{ productId: string }> }>;

function failure(context: RequestContext, error: unknown, operationId: string): Response {
  logEvent({
    level: error instanceof ApplicationError ? "warn" : "error",
    event: "inventory.requestFailed",
    requestId: context.requestId,
    operationId,
    code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR",
  });
  return errorResponse(context, error);
}

export async function GET(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    requireAdministratorActor(
      createRepositoryReadContext(getDatabase()),
      request,
    );
    readQueryParameters(new URL(request.url).searchParams, []);
    const productId = validateInventoryProductId((await route.params).productId);
    const result = getInventory(productId);
    logEvent({
      level: "info",
      event: "inventory.read",
      requestId: context.requestId,
      operationId: "getInventory",
    });
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "getInventory");
  }
}

export async function PUT(request: Request, route: RouteContext): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request);
    const actor = requireAdministratorActor(
      createRepositoryReadContext(getDatabase()),
      request,
    );
    readQueryParameters(new URL(request.url).searchParams, []);
    const productId = validateInventoryProductId((await route.params).productId);
    const input = validateSetInventory(await parseJsonBody(request));
    const result = await setInventory(actor, productId, input);
    logEvent({
      level: "info",
      event: "inventory.set",
      requestId: context.requestId,
      operationId: "setInventory",
      transactionOutcome: "COMMIT",
    });
    return jsonResponse(context, result);
  } catch (error) {
    return failure(context, error, "setInventory");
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
      allow: "GET, PUT",
    }),
    "inventoryMethodNotAllowed",
  );
}

export {
  methodNotAllowed as POST,
  methodNotAllowed as PATCH,
  methodNotAllowed as DELETE,
  methodNotAllowed as HEAD,
  methodNotAllowed as OPTIONS,
};
