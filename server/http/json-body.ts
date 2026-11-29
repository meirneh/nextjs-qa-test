import "server-only";

import { ApplicationError } from "./application-error.ts";

export const JSON_BODY_LIMITS = Object.freeze({
  authentication: 8 * 1024,
  general: 64 * 1024,
});

function bodyError(status: 400 | 413, message: string): ApplicationError {
  const code = status === 413 ? "REQUEST_TOO_LARGE" : "VALIDATION_ERROR";
  return new ApplicationError({
    status,
    code,
    publicDetail: message,
    extensions: { errors: [{ location: "body", path: "", code, message }] },
  });
}

export async function parseJsonBody(
  request: Request,
  maximumBytes = JSON_BODY_LIMITS.general,
): Promise<unknown> {
  if (!Number.isSafeInteger(maximumBytes) || maximumBytes < 1) {
    throw new TypeError("The JSON body limit must be a positive safe integer in bytes.");
  }
  const contentType = request.headers.get("Content-Type")?.trim() ?? "";
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i.test(contentType)) {
    const message = "Content-Type must be application/json with optional UTF-8 charset.";
    throw new ApplicationError({
      status: 415,
      code: "VALIDATION_ERROR",
      publicDetail: message,
      extensions: {
        errors: [{ location: "header", path: "/Content-Type", code: "VALIDATION_ERROR", message }],
      },
    });
  }
  if (request.bodyUsed || request.body?.locked) {
    throw new TypeError("The request body must be unread and unlocked.");
  }
  if (request.body === null) throw bodyError(400, "A JSON body is required.");

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      let result: ReadableStreamReadResult<Uint8Array>;
      try {
        result = await reader.read();
      } catch {
        throw bodyError(400, "The request body could not be read.");
      }
      if (result.done) break;
      if (result.value.byteLength > maximumBytes - size) {
        // Cancellation failure must not replace the size violation with internal details.
        try { await reader.cancel(); } catch { /* Preserve the public size error. */ }
        throw bodyError(413, "The request body exceeds the allowed size.");
      }
      size += result.value.byteLength;
      if (result.value.byteLength > 0) chunks.push(result.value.slice());
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return JSON.parse(text) as unknown;
  } catch {
    throw bodyError(400, "The request body must contain valid UTF-8 JSON.");
  }
}
