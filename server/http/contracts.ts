import "server-only";

export type ErrorStatus =
  | 400 | 401 | 403 | 404 | 405 | 409 | 413 | 415 | 422 | 429 | 500 | 503;

export type JsonValue =
  | null | boolean | number | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export type ValidationError = Readonly<{
  location: string;
  // RFC 6901: empty for the root, otherwise slash-prefixed with ~0/~1 escaping.
  path: "" | `/${string}`;
  code: string;
  message: string;
}>;

export type ProblemExtensions = Readonly<{
  errors?: readonly ValidationError[];
  conflicts?: JsonValue;
  versions?: JsonValue;
}>;

export type ProblemDetails = ProblemExtensions & Readonly<{
  type: string;
  title: string;
  status: ErrorStatus;
  detail: string;
  instance: string;
  code: string;
  requestId: string;
}>;
