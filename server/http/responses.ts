import "server-only";

import { ApplicationError } from "./application-error.ts";
import type { ErrorStatus, ProblemDetails } from "./contracts.ts";
import type { RequestContext } from "./request-context.ts";

type JsonResponseOptions = Readonly<{ headers?: HeadersInit }> & (
  | Readonly<{ status?: 200; location?: never }>
  | Readonly<{ status: 201; location: string }>
);

const errorTitles: Readonly<Record<ErrorStatus, string>> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  409: "Conflict",
  413: "Content Too Large",
  415: "Unsupported Media Type",
  422: "Unprocessable Content",
  429: "Too Many Requests",
  500: "Internal Server Error",
  503: "Service Unavailable",
};

function responseHeaders(context: RequestContext, extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  // Required headers cannot be overridden by additional headers.
  headers.set("Cache-Control", "no-store");
  headers.set("X-Request-Id", context.requestId);
  headers.delete("Content-Length");
  return headers;
}

export function jsonResponse(
  context: RequestContext,
  body: object,
  options: JsonResponseOptions = {},
): Response {
  const headers = responseHeaders(context, options.headers);
  headers.set("Content-Type", "application/json");
  if (options.status === 201) {
    if (options.location.trim() === "") {
      throw new TypeError("Created responses require a resource location.");
    }
    headers.set("Location", options.location);
  }
  return Response.json(body, { status: options.status ?? 200, headers });
}

export function noContentResponse(
  context: RequestContext,
  extraHeaders?: HeadersInit,
): Response {
  const headers = responseHeaders(context, extraHeaders);
  headers.delete("Content-Type");
  return new Response(null, { status: 204, headers });
}

export function errorResponse(context: RequestContext, error: unknown): Response {
  const expected = error instanceof ApplicationError ? error.options : undefined;
  const status = expected?.status ?? 500;
  const problem: ProblemDetails = {
    type: "about:blank",
    title: errorTitles[status],
    status,
    detail: expected?.publicDetail ?? "An unexpected error occurred.",
    instance: context.instance,
    code: expected?.code ?? "INTERNAL_ERROR",
    requestId: context.requestId,
  };
  const extensions = expected?.extensions;
  // Copy only approved fields; never serialize an Error or its cause/stack.
  const body: ProblemDetails = {
    ...problem,
    ...(extensions?.errors === undefined ? {} : {
      errors: extensions.errors.map(({ location, path, code, message }) => ({
        location, path, code, message,
      })),
    }),
    ...(extensions?.conflicts === undefined ? {} : { conflicts: extensions.conflicts }),
    ...(extensions?.versions === undefined ? {} : { versions: extensions.versions }),
  };
  const headers = responseHeaders(context, expected?.headers);
  headers.set("Content-Type", "application/problem+json");
  if (expected?.status === 405) headers.set("Allow", expected.allow);
  if (expected?.retryAfter !== undefined) {
    headers.set("Retry-After", String(expected.retryAfter));
  }
  return Response.json(body, { status, headers });
}
