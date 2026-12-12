export interface ValidationError {
  location: string;
  path: string;
  code: string;
  message: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  code: string;
  requestId: string;
  errors?: ValidationError[];
  conflicts?: unknown;
  versions?: unknown;
}

export class RestApiError extends Error {
  readonly status: number;
  readonly problem?: ProblemDetails;
  readonly body?: unknown;
  readonly requestId?: string;

  constructor(message: string, options: {
    status: number;
    problem?: ProblemDetails;
    body?: unknown;
    requestId?: string;
  }) {
    super(message);
    this.name = "RestApiError";
    this.status = options.status;
    this.problem = options.problem;
    this.body = options.body;
    this.requestId = options.requestId ?? options.problem?.requestId;
  }
}

export class NetworkError extends Error {
  readonly cause: unknown;

  constructor(cause: unknown) {
    super("The REST request could not reach the server.");
    this.name = "NetworkError";
    this.cause = cause;
  }
}

export class RequestAbortedError extends Error {
  readonly cause: unknown;

  constructor(cause?: unknown) {
    super("The REST request was cancelled.");
    this.name = "RequestAbortedError";
    this.cause = cause;
  }
}

export function isProblemDetails(value: unknown): value is ProblemDetails {
  if (value === null || typeof value !== "object") return false;

  const problem = value as Record<string, unknown>;
  return ["type", "title", "status", "detail", "instance", "code", "requestId"]
    .every((key) => key in problem)
    && typeof problem.type === "string"
    && typeof problem.title === "string"
    && typeof problem.status === "number"
    && typeof problem.detail === "string"
    && typeof problem.instance === "string"
    && typeof problem.code === "string"
    && typeof problem.requestId === "string";
}

export async function createRestApiError(response: Response): Promise<RestApiError> {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  let body: unknown;

  try {
    body = contentType.includes("json") ? await response.json() : await response.text();
  } catch {
    body = undefined;
  }

  const requestId = response.headers.get("x-request-id") ?? undefined;
  if (isProblemDetails(body)) {
    return new RestApiError(body.detail, {
      status: response.status,
      problem: body,
      body,
      requestId,
    });
  }

  return new RestApiError(`REST request failed with HTTP ${response.status}.`, {
    status: response.status,
    body,
    requestId,
  });
}
