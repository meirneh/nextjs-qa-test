import {
  createRestApiError,
  NetworkError,
  RequestAbortedError,
} from "./errors";

const API_BASE_PATH = "/api/v1";

export type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
export type QueryValue = string | number | boolean | null | undefined;

export interface ApiRequestOptions extends Omit<RequestInit, "body" | "credentials" | "method" | "signal"> {
  method?: HttpMethod;
  body?: unknown;
  query?: URLSearchParams | Record<string, QueryValue>;
  signal?: AbortSignal;
  requestGuard?: boolean;
}

function normalizePath(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (normalized.startsWith(`${API_BASE_PATH}/`) || normalized === API_BASE_PATH) {
    return normalized;
  }
  return `${API_BASE_PATH}${normalized}`;
}

function appendQuery(url: URL, query?: ApiRequestOptions["query"]): void {
  if (!query) return;

  if (query instanceof URLSearchParams) {
    query.forEach((value, key) => url.searchParams.append(key, value));
    return;
  }

  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  });
}

function shouldSendRequestGuard(method: HttpMethod, path: string, explicit?: boolean): boolean {
  if (explicit !== undefined) return explicit;
  return method !== "GET" || path === `${API_BASE_PATH}/cart`;
}

export async function request<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const method = options.method ?? "GET";
  const url = new URL(normalizePath(path), window.location.origin);
  appendQuery(url, options.query);
  const requestUrl = `${url.pathname}${url.search}`;

  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json, application/problem+json");
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  if (shouldSendRequestGuard(method, url.pathname, options.requestGuard)) {
    headers.set("X-ShopHub-Request", "1");
  }

  const fetchOptions = { ...options };
  const body = fetchOptions.body;
  delete fetchOptions.body;
  delete fetchOptions.query;
  delete fetchOptions.requestGuard;
  delete fetchOptions.headers;
  let response: Response;
  try {
    response = await fetch(requestUrl, {
      ...fetchOptions,
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new RequestAbortedError(error);
    }
    throw new NetworkError(error);
  }

  if (!response.ok) throw await createRestApiError(response);
  if (response.status === 204) return undefined as T;

  return response.json() as Promise<T>;
}

export const apiClient = Object.freeze({ request });
