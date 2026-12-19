import "server-only";

import { Buffer } from "node:buffer";
import { randomBytes } from "node:crypto";

import {
  constantTimeEqual,
  deriveGenerationKey,
  hmacSha256,
} from "./cryptography.ts";

const OPAQUE_CREDENTIAL_BYTES = 32;
const OPAQUE_CREDENTIAL_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const HASH_PATTERN = /^[a-f0-9]{64}$/;

function decodeCredential(value: string): Buffer | undefined {
  if (!OPAQUE_CREDENTIAL_PATTERN.test(value)) return undefined;
  const decoded = Buffer.from(value, "base64url");
  return decoded.length === OPAQUE_CREDENTIAL_BYTES && decoded.toString("base64url") === value
    ? decoded
    : undefined;
}

export function generateOpaqueCredential(): string {
  return randomBytes(OPAQUE_CREDENTIAL_BYTES).toString("base64url");
}

export function isOpaqueCredential(value: unknown): value is string {
  return typeof value === "string" && decodeCredential(value) !== undefined;
}

export function assertOpaqueCredential(value: string): string {
  if (!isOpaqueCredential(value)) throw new TypeError("A canonical opaque credential is required.");
  return value;
}

export function hashOpaqueCredential(
  masterKey: string,
  purpose: string,
  generationId: string,
  credential: string,
): string {
  const decoded = decodeCredential(credential);
  if (decoded === undefined) throw new TypeError("A canonical opaque credential is required.");
  return hmacSha256(deriveGenerationKey(masterKey, purpose, generationId), decoded).toString("hex");
}

export function verifyOpaqueCredentialHash(
  masterKey: string,
  purpose: string,
  generationId: string,
  credential: string,
  expectedHash: string,
): boolean {
  if (!HASH_PATTERN.test(expectedHash)) return false;
  let actual: Buffer;
  try {
    actual = Buffer.from(hashOpaqueCredential(masterKey, purpose, generationId, credential), "hex");
  } catch {
    return false;
  }
  return constantTimeEqual(actual, Buffer.from(expectedHash, "hex"));
}
