import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { withReadExecutor, withWriteExecutor } from "../../database/repository-context.ts";
import type { ReadContext, TransactionContext } from "../../database/repository-context.ts";
import type { ConditionalWrite } from "../../database/repository-types.ts";
import { sessions } from "../../database/schema/sessions.ts";
import { users } from "../../database/schema/users.ts";

type S = typeof sessions.$inferSelect;
type U = typeof users.$inferSelect;

export type SessionRecord = Readonly<Omit<S, "tokenHash">>;

export type SessionWithUser = Readonly<{
  session: SessionRecord;
  user: Readonly<Pick<U, "id" | "role" | "deactivatedAt">>;
}>;

export type NewSession = Readonly<Pick<
  S, "id" | "userId" | "tokenHash" | "createdAt" | "expiresAt"
>>;

export type SessionKey =
  | Readonly<{ id: string }>
  | Readonly<{ tokenHash: string }>;

const sessionFields = {
  id: sessions.id,
  userId: sessions.userId,
  createdAt: sessions.createdAt,
  expiresAt: sessions.expiresAt,
  revokedAt: sessions.revokedAt,
};

const userFields = {
  id: users.id,
  role: users.role,
  deactivatedAt: users.deactivatedAt,
};

function assertInputObject(value: unknown): void {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("A session repository input object is required.");
  }
}

function assertIdentifier(id: string): void {
  if (
    typeof id !== "string" || id.length < 1 || id.length > 128 ||
    /[^a-zA-Z0-9_-]/.test(id)
  ) {
    throw new TypeError("A schema-compatible session or user identifier is required.");
  }
}

function assertTokenHash(tokenHash: string): void {
  if (
    typeof tokenHash !== "string" || tokenHash.length !== 64 ||
    !/^[a-f0-9]{64}$/.test(tokenHash)
  ) {
    throw new TypeError("A lowercase hexadecimal session token hash is required.");
  }
}

function assertTimestamp(at: number): void {
  if (!Number.isSafeInteger(at) || at < 0 || at > 8_640_000_000_000_000) {
    throw new TypeError("A schema-compatible timestamp is required.");
  }
}

export function findSession(
  ctx: ReadContext,
  key: SessionKey,
): SessionWithUser | undefined {
  return withReadExecutor(ctx, (executor) => {
    assertInputObject(key);
    if (Reflect.ownKeys(key).length !== 1) {
      throw new TypeError("Exactly one session lookup key is required.");
    }

    let predicate: SQL;
    if (Object.hasOwn(key, "id") && "id" in key) {
      assertIdentifier(key.id);
      predicate = eq(sessions.id, key.id);
    } else if (Object.hasOwn(key, "tokenHash") && "tokenHash" in key) {
      assertTokenHash(key.tokenHash);
      predicate = eq(sessions.tokenHash, key.tokenHash);
    } else {
      throw new TypeError("A session id or tokenHash lookup is required.");
    }

    return executor.select({ session: sessionFields, user: userFields }).from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(predicate).get();
  });
}

export function insertSession(
  ctx: TransactionContext,
  input: NewSession,
): SessionRecord {
  return withWriteExecutor(ctx, (executor) => {
    assertInputObject(input);
    assertIdentifier(input.id);
    assertIdentifier(input.userId);
    assertTokenHash(input.tokenHash);
    assertTimestamp(input.createdAt);
    assertTimestamp(input.expiresAt);
    const row = executor.insert(sessions).values({
      id: input.id,
      userId: input.userId,
      tokenHash: input.tokenHash,
      createdAt: input.createdAt,
      expiresAt: input.expiresAt,
      revokedAt: null,
    }).returning(sessionFields).all()[0];
    if (row === undefined) {
      throw new Error("The session insert returned no persisted record.");
    }
    return row;
  });
}

export function revokeSession(
  ctx: TransactionContext,
  id: string,
  at: number,
): ConditionalWrite<SessionRecord> {
  return withWriteExecutor<ConditionalWrite<SessionRecord>>(ctx, (executor) => {
    assertIdentifier(id);
    assertTimestamp(at);
    const persisted = executor.select(sessionFields).from(sessions)
      .where(eq(sessions.id, id)).get();
    if (persisted === undefined) return { kind: "NOT_APPLIED" };
    if (persisted.revokedAt !== null) return { kind: "UNCHANGED", value: persisted };
    const row = executor.update(sessions).set({ revokedAt: at }).where(and(
      eq(sessions.id, id), isNull(sessions.revokedAt),
    )).returning(sessionFields).all()[0];
    return row === undefined ? { kind: "NOT_APPLIED" } : { kind: "APPLIED", value: row };
  });
}

export function revokeUserSessions(
  ctx: TransactionContext,
  userId: string,
  at: number,
): number {
  return withWriteExecutor(ctx, (executor) => {
    assertIdentifier(userId);
    assertTimestamp(at);
    const result = executor.update(sessions).set({ revokedAt: at }).where(and(
      eq(sessions.userId, userId), isNull(sessions.revokedAt),
    )).run();
    const count = result?.changes;
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new RangeError("The session revocation count must be a non-negative safe integer.");
    }
    return count;
  });
}
