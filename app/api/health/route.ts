import { ApplicationError } from "@/server/http/application-error.ts";
import { assertNoRequestBody } from "@/server/http/request-body.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse } from "@/server/http/responses.ts";
import { logEvent } from "@/server/logging/logger.ts";
import {
  checkDatabaseReadiness,
  DatabaseReadinessError,
} from "@/server/database/readiness.ts";

export const runtime = "nodejs";

type HealthResponse = Readonly<{
  status: "UP" | "DOWN" | "NOT_READY";
}>;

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
    await assertNoRequestBody(request);
  } catch (error) {
    return failure(context, error, "getHealth");
  }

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
