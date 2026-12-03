import "server-only";

import { parsePagination, paginationWindow } from "../../http/pagination.ts";
import { readQueryParameters } from "../../http/query-parameters.ts";
import {
  assertBodyFields, assertEditablePatch, hasField, jsonPointer,
  requireField, requireJsonObject, requireOpaqueIdentifier, requireString,
  validationError,
} from "../../http/validation.ts";
import type { ValidationTarget } from "../../http/validation.ts";
import type {
  SetUserRole, UpdateProfile, UpdateUser, UserListQuery,
} from "./user.dto.ts";

const editableProfileFields = ["firstName", "lastName", "email"] as const;
const immutableProfileFields = [
  "id", "password", "passwordHash", "role", "status", "deactivatedAt",
  "createdAt", "updatedAt",
] as const;

export function validatePersonalName(value: unknown, target: ValidationTarget): string {
  const name = requireString(value, target).trim();
  const length = Array.from(name).length;
  if (name.includes("\0") || length < 1 || length > 80) {
    throw validationError(target, "Expected 1-80 Unicode code points after trimming and no null characters.");
  }
  return name;
}

export function normalizeEmail(value: unknown, target: ValidationTarget): string {
  const email = requireString(value, target).trim();
  const parts = email.split("@");
  const local = parts[0] ?? "";
  const domain = parts[1] ?? "";
  const labels = domain.split(".");
  const validDomainLabels = labels.length >= 2 && labels.every((label) =>
    label.length >= 1 && label.length <= 63 &&
    /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label)
  );
  if (
    email.length < 1 || email.length > 254 ||
    !/^[\x21-\x7e]+$/.test(email) ||
    parts.length !== 2 ||
    local.startsWith(".") || local.endsWith(".") || local.includes("..") ||
    !/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local) ||
    domain.includes("..") || !validDomainLabels
  ) {
    throw validationError(target, "Expected a valid ASCII email address of at most 254 characters.");
  }
  return email.toLowerCase();
}

export function parseUpdateProfile(input: unknown): UpdateProfile {
  const body = requireJsonObject(input);
  assertBodyFields(body, editableProfileFields, immutableProfileFields);
  assertEditablePatch(body, editableProfileFields);

  const values: { firstName?: string; lastName?: string; email?: string } = {};
  if (hasField(body, "firstName")) {
    values.firstName = validatePersonalName(
      requireField(body, "firstName"),
      { location: "body", path: jsonPointer("firstName") },
    );
  }
  if (hasField(body, "lastName")) {
    values.lastName = validatePersonalName(
      requireField(body, "lastName"),
      { location: "body", path: jsonPointer("lastName") },
    );
  }
  if (hasField(body, "email")) {
    values.email = normalizeEmail(
      requireField(body, "email"),
      { location: "body", path: jsonPointer("email") },
    );
  }
  return values;
}

export function parseUserQuery(parameters: URLSearchParams): UserListQuery {
  const values = readQueryParameters(parameters, [
    "page", "pageSize", "search", "role", "status", "sort",
  ]);
  const pagination = parsePagination(values);
  paginationWindow(pagination);

  const search = values.get("search")?.trim();
  if (search !== undefined) {
    const length = Array.from(search).length;
    if (length < 1 || length > 200) {
      throw validationError(
        { location: "query", path: "/search" },
        "Search must contain 1-200 Unicode code points.",
      );
    }
  }

  const role = values.get("role");
  if (role !== undefined && role !== "CUSTOMER" && role !== "ADMIN") {
    throw validationError(
      { location: "query", path: "/role" },
      "Expected CUSTOMER or ADMIN.",
    );
  }

  const status = values.get("status");
  if (status !== undefined && status !== "ACTIVE" && status !== "INACTIVE") {
    throw validationError(
      { location: "query", path: "/status" },
      "Expected ACTIVE or INACTIVE.",
    );
  }

  const sort = values.get("sort") ?? "-createdAt";
  if (
    sort !== "createdAt" && sort !== "-createdAt" &&
    sort !== "email" && sort !== "-email"
  ) {
    throw validationError(
      { location: "query", path: "/sort" },
      "Unsupported user sort.",
    );
  }

  return { ...pagination, search, role, status, sort };
}

export function validateUserId(value: unknown): string {
  return requireOpaqueIdentifier(value, { location: "path", path: "/userId" });
}

export function parseUpdateUser(input: unknown): UpdateUser {
  return parseUpdateProfile(input);
}

export function parseSetUserRole(input: unknown): SetUserRole {
  const body = requireJsonObject(input);
  assertBodyFields(body, ["role"]);
  const target = { location: "body", path: "/role" } as const;
  const role = requireString(requireField(body, "role"), target);
  if (role !== "CUSTOMER" && role !== "ADMIN") {
    throw validationError(target, "Expected CUSTOMER or ADMIN.");
  }
  return { role };
}
