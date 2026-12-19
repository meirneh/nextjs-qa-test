import { Buffer } from "node:buffer";
import { randomBytes } from "node:crypto";
import * as argon2 from "argon2";

// Node-only core for operational CLI consumers; application code uses ./index.ts.
import {
  Argon2CapacityExceededError,
  argon2ConcurrencyController,
} from "./argon2-concurrency.ts";
import { validatePassword } from "./password-policy.ts";

const PASSWORD_HASH_PATTERN = /^\$argon2id\$v=19\$m=19456,t=2,p=1\$([A-Za-z0-9+/]{22})\$([A-Za-z0-9+/]{43})$/;

export async function hashPassword(password: string): Promise<string> {
  if (!validatePassword(password)) {
    throw new TypeError("Password must contain 15-128 Unicode characters and at most 512 UTF-8 bytes.");
  }
  try {
    return await argon2ConcurrencyController.run(() => argon2.hash(password, {
      type: argon2.argon2id,
      version: 0x13,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
      salt: randomBytes(16),
      hashLength: 32,
      raw: false,
    }));
  } catch (error) {
    if (error instanceof Argon2CapacityExceededError) throw error;
    // Native errors must not expose the password or hash through diagnostics.
    throw new Error("Password hashing failed.");
  }
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (typeof password !== "string" || typeof storedHash !== "string") return false;
  const match = PASSWORD_HASH_PATTERN.exec(storedHash);
  if (match === null || match[0] !== storedHash) return false;

  // Require canonical unpadded PHC Base64, including valid unused trailing bits.
  const salt = Buffer.from(match[1], "base64");
  const hash = Buffer.from(match[2], "base64");
  if (
    salt.length !== 16 || hash.length !== 32 ||
    salt.toString("base64").replace(/=+$/, "") !== match[1] ||
    hash.toString("base64").replace(/=+$/, "") !== match[2]
  ) {
    return false;
  }

  // Existing credentials are verified exactly, without applying creation policy.
  try {
    return await argon2ConcurrencyController.run(() => argon2.verify(storedHash, password));
  } catch (error) {
    if (error instanceof Argon2CapacityExceededError) throw error;
    // Operational failures remain errors, rather than incorrect credentials.
    throw new Error("Password verification failed.");
  }
}
