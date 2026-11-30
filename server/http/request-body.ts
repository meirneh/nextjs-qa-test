import "server-only";

import { validationError } from "./validation.ts";

export async function assertNoRequestBody(request: Request): Promise<void> {
  if (request.bodyUsed || request.body?.locked) {
    throw new TypeError("The request body must be unread and unlocked.");
  }
  // Next.js omits GET/HEAD streams but preserves their body framing headers.
  const contentLength = Number(request.headers.get("Content-Length") ?? "0");
  const chunked = request.headers.get("Transfer-Encoding")?.split(",")
    .some((coding) => coding.trim().toLowerCase() === "chunked");
  if (contentLength > 0 || chunked) {
    throw validationError({ location: "body", path: "" }, "This operation does not accept a request body.");
  }
  if (request.body === null) return;
  const reader = request.body.getReader();
  try {
    while (true) {
      let result: ReadableStreamReadResult<Uint8Array>;
      try {
        result = await reader.read();
      } catch {
        throw validationError({ location: "body", path: "" }, "The request body could not be read.");
      }
      if (result.done) return;
      if (result.value.byteLength > 0) {
        try { await reader.cancel(); } catch { /* Preserve the validation error. */ }
        throw validationError({ location: "body", path: "" }, "This operation does not accept a request body.");
      }
    }
  } finally {
    reader.releaseLock();
  }
}
