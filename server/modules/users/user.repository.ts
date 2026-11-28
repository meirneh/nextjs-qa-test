import "server-only";

import { and, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { withReadExecutor, withWriteExecutor } from "../../database/repository-context.ts";
import type { ReadContext, TransactionContext } from "../../database/repository-context.ts";
import type { ConditionalWrite, OffsetWindow } from "../../database/repository-types.ts";
import * as schema from "../../database/schema/users.ts";

type U = typeof schema.users.$inferSelect;

export type UserRecord = Readonly<Omit<U, "passwordHash">>;

export type UserCredentialRecord = Readonly<Pick<
  U,
  "id" | "emailNormalized" | "passwordHash" |
  "role" | "deactivatedAt" | "updatedAt"
>>;

export type UserKey =
  | Readonly<{ id: string }>
  | Readonly<{ emailNormalized: string }>;

export type NewUser = Readonly<Pick<
  U,
  "id" | "emailNormalized" | "firstName" |
  "lastName" | "passwordHash" | "role"
> & { at: number }>;

export type UserProfileChanges = Readonly<Partial<Pick<
  U, "emailNormalized" | "firstName" | "lastName"
>>>;

export type UserRole = U["role"];
export type UserStatus = "ACTIVE" | "INACTIVE";
export type UserSort = "createdAt" | "-createdAt" | "email" | "-email";

export type UserFilters = Readonly<{
  search?: string;
  role?: UserRole;
  status?: UserStatus;
}>;

export type UserQuery = UserFilters & Readonly<{
  sort: UserSort;
  window: OffsetWindow;
}>;

const { users } = schema;

const userFields = {
  id: users.id,
  emailNormalized: users.emailNormalized,
  firstName: users.firstName,
  lastName: users.lastName,
  role: users.role,
  deactivatedAt: users.deactivatedAt,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

const credentialFields = {
  id: users.id,
  emailNormalized: users.emailNormalized,
  passwordHash: users.passwordHash,
  role: users.role,
  deactivatedAt: users.deactivatedAt,
  updatedAt: users.updatedAt,
};

function assertInputObject(value: unknown): void {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("A user query input object is required.");
  }
}

function assertUserId(id: string): void {
  if (
    typeof id !== "string" || id.length < 1 || id.length > 128 ||
    /[^a-zA-Z0-9_-]/.test(id)
  ) {
    throw new TypeError("A schema-compatible user identifier is required.");
  }
}

function assertNormalizedEmail(emailNormalized: string): void {
  // SQLite trim() removes ASCII spaces and lower() folds ASCII letters only.
  if (
    typeof emailNormalized !== "string" || emailNormalized.includes("\0") ||
    emailNormalized.startsWith(" ") || emailNormalized.endsWith(" ") ||
    /[A-Z]/.test(emailNormalized)
  ) {
    throw new TypeError("A schema-compatible normalized email is required.");
  }
  const length = Array.from(emailNormalized).length;
  if (length < 1 || length > 254) {
    throw new TypeError("A schema-compatible normalized email is required.");
  }
}

function searchTerm(search: string | undefined): string | undefined {
  if (search === undefined) return undefined;
  if (typeof search !== "string") {
    throw new TypeError("A search string is required when supplied.");
  }
  const term = search.trim();
  const length = Array.from(term).length;
  if (length < 1 || length > 200) {
    throw new TypeError("Search must contain between 1 and 200 Unicode code points.");
  }
  return term;
}

function rolePredicate(role: UserRole | undefined): SQL | undefined {
  switch (role) {
    case undefined: return undefined;
    case "CUSTOMER":
    case "ADMIN": return eq(users.role, role);
    default: throw new TypeError("An allowed user role is required.");
  }
}

function statusPredicate(status: UserStatus | undefined): SQL | undefined {
  switch (status) {
    case undefined: return undefined;
    case "ACTIVE": return isNull(users.deactivatedAt);
    case "INACTIVE": return isNotNull(users.deactivatedAt);
    default: throw new TypeError("An allowed user status is required.");
  }
}

function assertWindow(window: OffsetWindow): void {
  assertInputObject(window);
  if (
    !Number.isSafeInteger(window.offset) || window.offset < 0 ||
    !Number.isSafeInteger(window.limit) || window.limit <= 0
  ) {
    throw new TypeError("A safe non-negative offset and positive limit are required.");
  }
}

function checkedCount(row: { count: number } | undefined): number {
  if (row === undefined || !Number.isSafeInteger(row.count) || row.count < 0) {
    throw new RangeError("The user count must be a non-negative safe integer.");
  }
  return row.count;
}

function userPredicate(filters: UserFilters): SQL | undefined {
  assertInputObject(filters);
  const term = searchTerm(filters.search);
  return and(
    term === undefined ? undefined : sql`(
      instr(lower(${users.firstName}), lower(${term})) > 0
      OR instr(lower(${users.lastName}), lower(${term})) > 0
      OR instr(lower(${users.firstName} || ' ' || ${users.lastName}), lower(${term})) > 0
      OR instr(lower(${users.emailNormalized}), lower(${term})) > 0
    )`,
    rolePredicate(filters.role),
    statusPredicate(filters.status),
  );
}

const userSort = {
  createdAt: sql`${users.createdAt} ASC`,
  "-createdAt": sql`${users.createdAt} DESC`,
  email: sql`${users.emailNormalized} COLLATE NOCASE ASC`,
  "-email": sql`${users.emailNormalized} COLLATE NOCASE DESC`,
} as const;

export function findUser(
  ctx: ReadContext,
  key: UserKey,
): UserRecord | undefined {
  return withReadExecutor(ctx, (executor) => {
    assertInputObject(key);
    if (Reflect.ownKeys(key).length !== 1) {
      throw new TypeError("Exactly one user lookup key is required.");
    }

    let predicate: SQL;
    if (Object.hasOwn(key, "id") && "id" in key) {
      assertUserId(key.id);
      predicate = eq(users.id, key.id);
    } else if (Object.hasOwn(key, "emailNormalized") && "emailNormalized" in key) {
      assertNormalizedEmail(key.emailNormalized);
      predicate = eq(users.emailNormalized, key.emailNormalized);
    } else {
      throw new TypeError("A user id or emailNormalized lookup is required.");
    }

    return executor.select(userFields).from(users).where(predicate).get();
  });
}

export function findUserCredentialByEmail(
  ctx: ReadContext,
  emailNormalized: string,
): UserCredentialRecord | undefined {
  return withReadExecutor(ctx, (executor) => {
    assertNormalizedEmail(emailNormalized);
    return executor.select(credentialFields).from(users)
      .where(eq(users.emailNormalized, emailNormalized)).get();
  });
}

export function listUsers(
  ctx: ReadContext,
  query: UserQuery,
): readonly UserRecord[] {
  return withReadExecutor(ctx, (executor) => {
    const predicate = userPredicate(query);
    const sort = query.sort;
    if (
      sort !== "createdAt" && sort !== "-createdAt" &&
      sort !== "email" && sort !== "-email"
    ) {
      throw new TypeError("An allowed user sort is required.");
    }
    assertWindow(query.window);
    return executor.select(userFields).from(users)
      .where(predicate)
      .orderBy(userSort[sort], sql`${users.id} COLLATE BINARY ASC`)
      .offset(query.window.offset).limit(query.window.limit).all();
  });
}

export function countUsers(ctx: ReadContext, filters: UserFilters): number {
  return withReadExecutor(ctx, (executor) => {
    const predicate = userPredicate(filters);
    return checkedCount(executor.select({ count: sql<number>`count(*)` })
      .from(users).where(predicate).get());
  });
}

export function countActiveAdministrators(
  ctx: ReadContext,
  excludingUserId?: string,
): number {
  return withReadExecutor(ctx, (executor) => {
    if (excludingUserId !== undefined) assertUserId(excludingUserId);
    return checkedCount(executor.select({ count: sql<number>`count(*)` })
      .from(users).where(and(
        eq(users.role, "ADMIN"),
        isNull(users.deactivatedAt),
        excludingUserId === undefined ? undefined : ne(users.id, excludingUserId),
      )).get());
  });
}

function assertUserName(value: string): void {
  // SQLite trim() removes ASCII spaces; length() counts Unicode code points.
  if (
    typeof value !== "string" || value.includes("\0") ||
    value.replaceAll(" ", "").length === 0 || Array.from(value).length > 80
  ) {
    throw new TypeError("A schema-compatible user name is required.");
  }
}

function assertPasswordHash(passwordHash: string): void {
  if (
    typeof passwordHash !== "string" || passwordHash.includes("\0") ||
    passwordHash.replaceAll(" ", "").length === 0
  ) {
    throw new TypeError("A schema-compatible password hash is required.");
  }
}

function assertUserRole(role: UserRole): void {
  if (role !== "CUSTOMER" && role !== "ADMIN") {
    throw new TypeError("An allowed user role is required.");
  }
}

function assertTimestamp(at: number): void {
  if (!Number.isSafeInteger(at) || at < 0 || at > 8_640_000_000_000_000) {
    throw new TypeError("A schema-compatible timestamp is required.");
  }
}

function profileChanges(changes: UserProfileChanges): UserProfileChanges {
  assertInputObject(changes);
  for (const key of Reflect.ownKeys(changes)) {
    if (key !== "emailNormalized" && key !== "firstName" && key !== "lastName") {
      throw new TypeError("Only approved user profile fields may be changed.");
    }
  }
  // Inherited fields do not participate; own undefined values mean omitted.
  const values = {
    emailNormalized: Object.hasOwn(changes, "emailNormalized") ? changes.emailNormalized : undefined,
    firstName: Object.hasOwn(changes, "firstName") ? changes.firstName : undefined,
    lastName: Object.hasOwn(changes, "lastName") ? changes.lastName : undefined,
  };
  if (Object.values(values).every((value) => value === undefined)) {
    throw new TypeError("At least one user profile value is required.");
  }
  if (values.emailNormalized !== undefined) assertNormalizedEmail(values.emailNormalized);
  if (values.firstName !== undefined) assertUserName(values.firstName);
  if (values.lastName !== undefined) assertUserName(values.lastName);
  return values;
}

export function insertUser(
  ctx: TransactionContext,
  input: NewUser,
): UserRecord {
  return withWriteExecutor(ctx, (executor) => {
    assertInputObject(input);
    assertUserId(input.id);
    assertNormalizedEmail(input.emailNormalized);
    assertUserName(input.firstName);
    assertUserName(input.lastName);
    assertPasswordHash(input.passwordHash);
    assertUserRole(input.role);
    assertTimestamp(input.at);
    const row = executor.insert(users).values({
      id: input.id,
      emailNormalized: input.emailNormalized,
      firstName: input.firstName,
      lastName: input.lastName,
      passwordHash: input.passwordHash,
      role: input.role,
      createdAt: input.at,
      updatedAt: input.at,
      deactivatedAt: null,
    }).returning(userFields).all()[0];
    if (row === undefined) {
      throw new Error("The user insert returned no persisted record.");
    }
    return row;
  });
}

export function updateUserProfile(
  ctx: TransactionContext,
  id: string,
  changes: UserProfileChanges,
  at: number,
): ConditionalWrite<UserRecord> {
  return withWriteExecutor<ConditionalWrite<UserRecord>>(ctx, (executor) => {
    assertUserId(id);
    assertTimestamp(at);
    const values = profileChanges(changes);
    const persisted = executor.select(userFields).from(users).where(eq(users.id, id)).get();
    if (persisted === undefined) return { kind: "NOT_APPLIED" };
    const emailNormalized = values.emailNormalized !== persisted.emailNormalized
      ? values.emailNormalized : undefined;
    const firstName = values.firstName !== persisted.firstName ? values.firstName : undefined;
    const lastName = values.lastName !== persisted.lastName ? values.lastName : undefined;
    if (emailNormalized === undefined && firstName === undefined && lastName === undefined) {
      return { kind: "UNCHANGED", value: persisted };
    }
    const row = executor.update(users).set({
      emailNormalized,
      firstName,
      lastName,
      updatedAt: at,
    }).where(and(
      eq(users.id, id),
      or(
        emailNormalized === undefined ? undefined
          : sql`${users.emailNormalized} COLLATE BINARY <> ${emailNormalized}`,
        firstName === undefined ? undefined
          : sql`${users.firstName} COLLATE BINARY <> ${firstName}`,
        lastName === undefined ? undefined
          : sql`${users.lastName} COLLATE BINARY <> ${lastName}`,
      ),
    )).returning(userFields).all()[0];
    return row === undefined ? { kind: "NOT_APPLIED" } : { kind: "APPLIED", value: row };
  });
}

export function setUserRole(
  ctx: TransactionContext,
  id: string,
  role: UserRole,
  at: number,
): ConditionalWrite<UserRecord> {
  return withWriteExecutor<ConditionalWrite<UserRecord>>(ctx, (executor) => {
    assertUserId(id);
    assertUserRole(role);
    assertTimestamp(at);
    const persisted = executor.select(userFields).from(users).where(eq(users.id, id)).get();
    if (persisted === undefined) return { kind: "NOT_APPLIED" };
    if (persisted.role === role) return { kind: "UNCHANGED", value: persisted };
    const row = executor.update(users).set({ role, updatedAt: at }).where(and(
      eq(users.id, id), ne(users.role, role),
    )).returning(userFields).all()[0];
    return row === undefined ? { kind: "NOT_APPLIED" } : { kind: "APPLIED", value: row };
  });
}

export function deactivateUser(
  ctx: TransactionContext,
  id: string,
  at: number,
): ConditionalWrite<UserRecord> {
  return withWriteExecutor<ConditionalWrite<UserRecord>>(ctx, (executor) => {
    assertUserId(id);
    assertTimestamp(at);
    const persisted = executor.select(userFields).from(users).where(eq(users.id, id)).get();
    if (persisted === undefined) return { kind: "NOT_APPLIED" };
    if (persisted.deactivatedAt !== null) return { kind: "UNCHANGED", value: persisted };
    const row = executor.update(users).set({ deactivatedAt: at, updatedAt: at }).where(and(
      eq(users.id, id), isNull(users.deactivatedAt),
    )).returning(userFields).all()[0];
    return row === undefined ? { kind: "NOT_APPLIED" } : { kind: "APPLIED", value: row };
  });
}
