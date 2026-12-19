import "server-only";

import { getRuntimeConfig } from "../config/environment.ts";
import { ApplicationError } from "./application-error.ts";
import { assertNoRequestBody } from "./request-body.ts";

const mutationMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);

type RequestSecurityOptions = Readonly<{
  csrf?: boolean;
  body?: "forbidden" | "optional" | "required";
}>;

function securityError(code: "ORIGIN_NOT_ALLOWED" | "CSRF_VALIDATION_FAILED", detail: string): ApplicationError {
  return new ApplicationError({
    status: 403,
    code,
    publicDetail: detail,
  });
}

function unavailable(detail: string): ApplicationError {
  return new ApplicationError({
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    publicDetail: detail,
  });
}

function singleHeader(
  request: Request,
  name: string,
  code: "ORIGIN_NOT_ALLOWED" | "CSRF_VALIDATION_FAILED" = "ORIGIN_NOT_ALLOWED",
): string | undefined {
  const value = request.headers.get(name);
  if (value === null) return undefined;
  if (value.trim() !== value || value.includes(",")) {
    throw securityError(code, "The request contains an ambiguous security header.");
  }
  return value;
}

function assertTransportAndHost(request: Request): string {
  const config = getRuntimeConfig();
  const configured = new URL(config.general.appOrigin);

  if (config.trustProxy) {
    // Next Route Handlers do not expose a trustworthy peer address. Forwarded
    // headers therefore cannot be promoted to the effective request origin.
    throw unavailable("Trusted proxy request validation is unavailable at this HTTP boundary.");
  }

  if (config.general.environment !== "development" && config.general.environment !== "ci" && configured.protocol !== "https:") {
    throw unavailable("HTTPS is required for this environment.");
  }
  if (configured.protocol === "https:") {
    throw unavailable("Reliable HTTPS transport validation is unavailable at this HTTP boundary.");
  }

  const host = singleHeader(request, "Host");
  if (host === undefined) {
    throw securityError("ORIGIN_NOT_ALLOWED", "The request host is required.");
  }
  if (host !== host.trim() || /[\\/?#@,\s]/.test(host)) {
    throw securityError("ORIGIN_NOT_ALLOWED", "The request host is not valid.");
  }
  let parsedHost: URL;
  try {
    parsedHost = new URL(`${configured.protocol}//${host}`);
  } catch {
    throw securityError("ORIGIN_NOT_ALLOWED", "The request host is not valid.");
  }
  if (parsedHost.username || parsedHost.password || parsedHost.pathname !== "/" || parsedHost.search || parsedHost.hash || parsedHost.host !== configured.host) {
    throw securityError("ORIGIN_NOT_ALLOWED", "The request host is not allowed.");
  }
  return configured.origin;
}

function parseOrigin(value: string | undefined): string | undefined {
  if (value === undefined || value === "null") return undefined;
  if (value !== value.trim() || value.includes(",")) {
    throw securityError("ORIGIN_NOT_ALLOWED", "The request origin is not allowed.");
  }
  let origin: URL;
  try {
    origin = new URL(value);
  } catch {
    throw securityError("ORIGIN_NOT_ALLOWED", "The request origin is not allowed.");
  }
  if (origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) {
    throw securityError("ORIGIN_NOT_ALLOWED", "The request origin is not allowed.");
  }
  if (value !== origin.origin) {
    throw securityError("ORIGIN_NOT_ALLOWED", "The request origin is not allowed.");
  }
  return origin.origin;
}

function assertOrigin(request: Request, appOrigin: string): void {
  const originHeader = singleHeader(request, "Origin");
  const refererHeader = singleHeader(request, "Referer");
  const origin = parseOrigin(originHeader);
  let refererOrigin: string | undefined;
  if (refererHeader !== undefined) {
    let referer: URL;
    try {
      referer = new URL(refererHeader);
    } catch {
      throw securityError("ORIGIN_NOT_ALLOWED", "The request referrer is not allowed.");
    }
    refererOrigin = referer.origin;
  }

  if (originHeader !== undefined && origin === undefined) {
    throw securityError("ORIGIN_NOT_ALLOWED", "The request origin is not allowed.");
  }
  if (origin !== undefined && origin !== appOrigin) {
    throw securityError("ORIGIN_NOT_ALLOWED", "The request origin is not allowed.");
  }
  if (refererOrigin !== undefined && refererOrigin !== appOrigin) {
    throw securityError("ORIGIN_NOT_ALLOWED", "The request referrer is not allowed.");
  }
  if (originHeader !== undefined && refererHeader !== undefined && origin !== refererOrigin) {
    throw securityError("ORIGIN_NOT_ALLOWED", "The request origin and referrer disagree.");
  }
  if (originHeader === undefined && refererHeader === undefined) {
    throw securityError("ORIGIN_NOT_ALLOWED", "An Origin or valid Referer header is required.");
  }
}

function assertMutationHeaders(request: Request): void {
  const requestHeader = singleHeader(request, "X-ShopHub-Request", "CSRF_VALIDATION_FAILED");
  if (requestHeader !== "1") {
    throw securityError("CSRF_VALIDATION_FAILED", "The required request security header is missing or invalid.");
  }
  const fetchSite = singleHeader(request, "Sec-Fetch-Site", "CSRF_VALIDATION_FAILED")?.toLowerCase();
  if (fetchSite === "cross-site" || fetchSite === "same-site") {
    throw securityError("CSRF_VALIDATION_FAILED", "The request fetch site is not allowed.");
  }
}

export async function assertRequestSecurity(
  request: Request,
  options: RequestSecurityOptions = {},
): Promise<void> {
  const appOrigin = assertTransportAndHost(request);
  const csrf = options.csrf ?? mutationMethods.has(request.method.toUpperCase());
  if (csrf) {
    assertOrigin(request, appOrigin);
    assertMutationHeaders(request);
  }
  if (options.body === "forbidden") {
    await assertNoRequestBody(request);
  }
}

