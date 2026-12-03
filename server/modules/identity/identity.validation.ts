import "server-only";

import { Buffer } from "node:buffer";

import {
  assertBodyFields, jsonPointer, requireField, requireJsonObject,
  requireString, validationError,
} from "../../http/validation.ts";
import { validatePassword } from "../../security/index.ts";
import { normalizeEmail, validatePersonalName } from "../users/user.validation.ts";
import type { LoginRequest, RegisterRequest } from "./identity.dto.ts";

function loginPassword(value: unknown): string {
  const target = { location: "body", path: jsonPointer("password") } as const;
  const password = requireString(value, target);
  if (Array.from(password).length > 128 || Buffer.byteLength(password, "utf8") > 512) {
    throw validationError(target, "Expected at most 128 Unicode code points and 512 UTF-8 bytes.");
  }
  return password;
}

export function parseRegisterRequest(input: unknown): RegisterRequest {
  const body = requireJsonObject(input);
  assertBodyFields(body, ["firstName", "lastName", "email", "password"]);
  const passwordTarget = { location: "body", path: jsonPointer("password") } as const;
  const password = requireString(requireField(body, "password"), passwordTarget);
  if (!validatePassword(password)) {
    throw validationError(passwordTarget, "Expected 15-128 Unicode code points and at most 512 UTF-8 bytes.");
  }
  return {
    firstName: validatePersonalName(requireField(body, "firstName"), { location: "body", path: jsonPointer("firstName") }),
    lastName: validatePersonalName(requireField(body, "lastName"), { location: "body", path: jsonPointer("lastName") }),
    email: normalizeEmail(requireField(body, "email"), { location: "body", path: jsonPointer("email") }),
    password,
  };
}

export function parseLoginRequest(input: unknown): LoginRequest {
  const body = requireJsonObject(input);
  assertBodyFields(body, ["email", "password"]);
  return {
    email: normalizeEmail(requireField(body, "email"), { location: "body", path: jsonPointer("email") }),
    password: loginPassword(requireField(body, "password")),
  };
}
