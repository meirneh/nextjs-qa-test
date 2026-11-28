import { Buffer } from "node:buffer";

// Shared Node-only policy: configuration must not load the native hashing dependency.
export function validatePassword(password: unknown): password is string {
  if (typeof password !== "string") return false;
  const characters = Array.from(password).length;
  return characters >= 15 && characters <= 128 && Buffer.byteLength(password, "utf8") <= 512;
}
