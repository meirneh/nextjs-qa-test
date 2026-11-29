import "server-only";

import { randomUUID } from "node:crypto";

export type RequestContext = Readonly<{
  requestId: string;
  instance: string;
}>;

const contexts = new WeakMap<Request, RequestContext>();

// Reuse the same Request object throughout its handling; client IDs are ignored.
export function getRequestContext(request: Request): RequestContext {
  let context = contexts.get(request);
  if (context === undefined) {
    context = Object.freeze({
      requestId: randomUUID(),
      // Omit query strings, which may contain sensitive input.
      instance: new URL(request.url).pathname,
    });
    contexts.set(request, context);
  }
  return context;
}
