import "server-only";

import type { ErrorStatus, ProblemExtensions } from "./contracts.ts";

type ErrorResponseOptions =
  | Readonly<{ status: 405; allow: string; retryAfter?: never }>
  | Readonly<{ status: 429; retryAfter: number; allow?: never }>
  | Readonly<{
    status: Exclude<ErrorStatus, 405 | 429>;
    allow?: never;
    retryAfter?: number;
  }>;

export type ApplicationErrorOptions = ErrorResponseOptions & Readonly<{
  // Use approved architecture codes; this is not a domain error catalog.
  code: string;
  publicDetail: string;
  extensions?: ProblemExtensions;
  headers?: HeadersInit;
}>;

// Only deliberately public messages and extension data belong in this error.
export class ApplicationError extends Error {
  readonly options: ApplicationErrorOptions;

  constructor(options: ApplicationErrorOptions) {
    super(options.publicDetail);
    this.name = "ApplicationError";
    if (options.status === 405 && options.allow.trim() === "") {
      throw new TypeError("Method-not-allowed errors require allowed methods.");
    }
    if (options.retryAfter !== undefined && (
      !Number.isSafeInteger(options.retryAfter) || options.retryAfter < 0
    )) {
      throw new TypeError("Retry-After must be a non-negative safe integer in seconds.");
    }
    this.options = Object.freeze({ ...options });
  }
}
