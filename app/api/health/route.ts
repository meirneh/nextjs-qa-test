import { ApplicationError } from "@/server/http/application-error.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { logEvent } from "@/server/logging/logger.ts";
import {
  checkDatabaseReadiness,
  DatabaseReadinessError,
} from "@/server/database/readiness.ts";

export const runtime = "nodejs";

type HealthResponse = Readonly<{
  status: "UP" | "DOWN" | "NOT_READY";
}>;

const shutdownStateKey = Symbol.for("shophub.runtime.shutdown-state");

function isDraining(): boolean {
  const state = (globalThis as typeof globalThis & Record<symbol, unknown>)[shutdownStateKey];
  return state !== null && typeof state === "object" &&
    (state as { status?: unknown }).status === "DRAINING";
}

function healthResponse(
  context: RequestContext,
  status: HealthResponse["status"],
  httpStatus: 200 | 503,
): Response {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
    "X-Request-Id": context.requestId,
  });
  return Response.json({ status }, { status: httpStatus, headers });
}

function failure(context: RequestContext, error: unknown, operationId: string): Response {
  logEvent({
    level: "error",
    event: "health.requestFailed",
    requestId: context.requestId,
    operationId,
    code: error instanceof ApplicationError ? error.options.code : "SERVICE_UNAVAILABLE",
  });
  return errorResponse(context, error);
}

export async function GET(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { csrf: false, body: "forbidden" });
  } catch (error) {
    return failure(context, error, "getHealth");
  }

  if (isDraining()) return healthResponse(context, "NOT_READY", 503);

  try {
    checkDatabaseReadiness();
    return healthResponse(context, "UP", 200);
  } catch (error) {
    if (error instanceof DatabaseReadinessError) {
      logEvent({
        level: "warn",
        event: "health.readinessFailed",
        requestId: context.requestId,
        operationId: "getHealth",
        code: error.state === "DOWN" ? "DATABASE_DOWN" : "DATABASE_NOT_READY",
      });
      return healthResponse(context, error.state, 503);
    }

    return failure(
      context,
      new ApplicationError({
        status: 503,
        code: "SERVICE_UNAVAILABLE",
        publicDetail: "The database is not ready.",
      }),
      "getHealth",
    );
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
      allow: "GET",
    }),
    "healthMethodNotAllowed",
  );
}

export {
  methodNotAllowed as POST,
  methodNotAllowed as PUT,
  methodNotAllowed as PATCH,
  methodNotAllowed as DELETE,
  methodNotAllowed as HEAD,
  methodNotAllowed as OPTIONS,
};
