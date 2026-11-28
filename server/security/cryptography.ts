import { Buffer } from "node:buffer";
import { createHash, createHmac, hkdfSync, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

// Node-only core for operational CLI consumers; application code uses ./index.ts.
import { decodeMasterKey } from "../config/environment.ts";

export type StableKeyPurpose =
  | "shophub/security-generation/v1"
  | "shophub/checkout-subject/v1";

function isStablePurpose(purpose: string): purpose is StableKeyPurpose {
  return purpose === "shophub/security-generation/v1" ||
    purpose === "shophub/checkout-subject/v1";
}

export function generateMasterKey(): string {
  const encoded = randomBytes(32).toString("base64");
  decodeMasterKey(encoded);
  return encoded;
}

export function computeMasterKeyId(masterKey: string): string {
  return createHash("sha256").update(decodeMasterKey(masterKey)).digest("hex");
}

function deriveKey(masterKey: string, parameters: readonly string[]): Buffer {
  // Ordered JSON strings preserve parameter boundaries, including escaped characters.
  const info = Buffer.from(JSON.stringify(parameters), "utf8");
  return Buffer.from(hkdfSync("sha256", decodeMasterKey(masterKey), Buffer.alloc(0), info, 32));
}

// Historical subject and generation-file authentication keys survive generation changes.
export function deriveStableKey(masterKey: string, purpose: StableKeyPurpose): Buffer {
  if (!isStablePurpose(purpose)) {
    throw new TypeError("An approved stable key purpose is required.");
  }
  return deriveKey(masterKey, ["shophub/hkdf-sha256/v1", "stable", purpose]);
}

export function deriveGenerationKey(
  masterKey: string,
  purpose: string,
  generationId: string,
): Buffer {
  if (
    typeof purpose !== "string" || purpose.length === 0 || purpose.length > 128 ||
    purpose.trim() !== purpose || purpose.includes("\0") ||
    isStablePurpose(purpose)
  ) {
    throw new TypeError("A non-empty generation-bound key purpose of at most 128 characters is required.");
  }
  if (typeof generationId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(generationId)) {
    throw new TypeError("A schema-compatible security generation identifier is required.");
  }
  return deriveKey(masterKey, ["shophub/hkdf-sha256/v1", "generation", purpose, generationId]);
}

export function hmacSha256(key: Buffer, message: Buffer): Buffer {
  if (!Buffer.isBuffer(key) || key.length !== 32 || !Buffer.isBuffer(message)) {
    throw new TypeError("HMAC-SHA256 requires a 32-byte key and a message buffer.");
  }
  return createHmac("sha256", key).update(message).digest();
}

export function constantTimeEqual(left: unknown, right: unknown): boolean {
  if (
    !Buffer.isBuffer(left) || !Buffer.isBuffer(right) ||
    left.length === 0 || left.length !== right.length
  ) {
    return false;
  }
  return timingSafeEqual(left, right);
}

export function verifyHmacSha256(key: Buffer, message: Buffer, mac: unknown): boolean {
  if (
    !Buffer.isBuffer(key) || key.length !== 32 || !Buffer.isBuffer(message) ||
    !Buffer.isBuffer(mac) || mac.length !== 32
  ) {
    return false;
  }
  return constantTimeEqual(hmacSha256(key, message), mac);
}

export function generateSecurityIdentifier(): string {
  return randomUUID();
}
