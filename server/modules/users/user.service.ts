import "server-only";

import { getDatabase } from "../../database/index.ts";
import { createRepositoryReadContext } from "../../database/repository-context.ts";
import type { ReadContext } from "../../database/repository-context.ts";
import { ApplicationError } from "../../http/application-error.ts";
import { pageResponse, paginationWindow } from "../../http/pagination.ts";
import type { Page } from "../../http/pagination.ts";
import { classifyPersistenceError } from "../../services/persistence-errors.ts";
import {
  executeRetryableServiceTransaction,
  executeServiceTransaction,
} from "../../services/service-transaction.ts";
import type { SafeTransactionRetryPolicy } from "../../services/service-transaction.ts";
import {
  revokeUserSessions,
} from "../identity/session.repository.ts";
import {
  revalidateSessionActor,
  SessionInfrastructureError,
} from "../identity/session.service.ts";
import type { SessionActorContext } from "../identity/session.service.ts";
import { toUserAdmin, toUserSelf } from "./user.dto.ts";
import type {
  UserAdmin,
  UserListQuery,
  UserSelf,
} from "./user.dto.ts";
import {
  countActiveAdministrators,
  countUsers,
  deactivateUser as deactivateUserRecord,
  findUser,
  listUsers as listUserRecords,
  setUserRole as setUserRoleRecord,
  updateUserProfile,
} from "./user.repository.ts";
import type { UserProfileChanges, UserRecord } from "./user.repository.ts";
import {
  parseSetUserRole,
  parseUpdateProfile,
  parseUpdateUser,
  validateUserId,
} from "./user.validation.ts";

const retryPolicy: SafeTransactionRetryPolicy = {
  safeToRepeat: true, delaysMilliseconds: [25, 75], retryAfterSeconds: 1,
};

export type UserActorContext = SessionActorContext;

function authenticationRequired(): ApplicationError {
  return new ApplicationError({
    status: 401,
    code: "AUTHENTICATION_REQUIRED",
    publicDetail: "Authentication is required.",
  });
}

function emailAlreadyExists(): ApplicationError {
  return new ApplicationError({
    status: 409,
    code: "EMAIL_ALREADY_EXISTS",
    publicDetail: "An account with this email already exists.",
  });
}

function forbidden(): ApplicationError {
  return new ApplicationError({
    status: 403,
    code: "FORBIDDEN",
    publicDetail: "Administrator access is required.",
  });
}

function resourceNotFound(): ApplicationError {
  return new ApplicationError({
    status: 404,
    code: "RESOURCE_NOT_FOUND",
    publicDetail: "User not found.",
  });
}

function lastActiveAdministratorRequired(): ApplicationError {
  return new ApplicationError({
    status: 409,
    code: "LAST_ACTIVE_ADMIN_REQUIRED",
    publicDetail: "At least one active administrator is required.",
  });
}

function sessionInfrastructureUnavailable(): ApplicationError {
  return new ApplicationError({
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    publicDetail: "Session security infrastructure is unavailable.",
  });
}

function requireActiveUser(context: ReadContext, userId: string): UserRecord {
  const user = findUser(context, { id: userId });
  if (user === undefined || user.deactivatedAt !== null) {
    throw authenticationRequired();
  }
  return user;
}

function requireCurrentActor(
  context: ReadContext,
  actorContext: UserActorContext,
): UserRecord {
  let resolution: ReturnType<typeof revalidateSessionActor>;
  try {
    resolution = revalidateSessionActor(context, actorContext);
  } catch (error) {
    if (error instanceof SessionInfrastructureError) {
      throw sessionInfrastructureUnavailable();
    }
    throw error;
  }

  if (
    resolution.status !== "VALID" ||
    resolution.session.id !== actorContext.sessionId ||
    resolution.user.id !== actorContext.userId
  ) {
    throw authenticationRequired();
  }

  const actor = findUser(context, { id: actorContext.userId });
  if (actor === undefined || actor.deactivatedAt !== null) {
    throw authenticationRequired();
  }
  return actor;
}

function requireAdministrator(
  context: ReadContext,
  actorContext: UserActorContext,
): UserRecord {
  const actor = requireCurrentActor(context, actorContext);
  if (actor.role !== "ADMIN") {
    throw forbidden();
  }
  return actor;
}

function requireUser(context: ReadContext, userId: string): UserRecord {
  const user = findUser(context, { id: userId });
  if (user === undefined) throw resourceNotFound();
  return user;
}

export function getCurrentUser(userId: string): UserSelf {
  const context = createRepositoryReadContext(getDatabase());
  return toUserSelf(requireActiveUser(context, userId));
}

export async function updateCurrentUser(
  actorContext: UserActorContext,
  input: unknown,
): Promise<UserSelf> {
  const values = parseUpdateProfile(input);
  const requestedEmail = values.email;

  try {
    const record = await executeRetryableServiceTransaction(
      getDatabase(),
      { behavior: "immediate" },
      retryPolicy,
      (context) => {
        const current = requireCurrentActor(context, actorContext);
        if (requestedEmail !== undefined) {
          const owner = findUser(context, { emailNormalized: requestedEmail });
          if (owner !== undefined && owner.id !== current.id) {
            throw emailAlreadyExists();
          }
        }

        const changes: {
          emailNormalized?: string;
          firstName?: string;
          lastName?: string;
        } = {};
        if (values.email !== undefined) changes.emailNormalized = values.email;
        if (values.firstName !== undefined) changes.firstName = values.firstName;
        if (values.lastName !== undefined) changes.lastName = values.lastName;

        const result = updateUserProfile(
          context,
          current.id,
          changes satisfies UserProfileChanges,
          Math.max(Date.now(), current.updatedAt),
        );
        if (result.kind === "NOT_APPLIED") {
          throw new Error("The user profile update was not applied inside the transaction.");
        }
        return result.value;
      },
    );
    return toUserSelf(record);
  } catch (error) {
    const classification = classifyPersistenceError(error);
    if (
      requestedEmail !== undefined &&
      classification.kind === "SQLITE_CONSTRAINT" &&
      classification.code === "SQLITE_CONSTRAINT_UNIQUE"
    ) {
      let belongsToAnotherUser = false;
      try {
        const context = createRepositoryReadContext(getDatabase());
        const owner = findUser(context, { emailNormalized: requestedEmail });
        belongsToAnotherUser = owner !== undefined && owner.id !== actorContext.userId;
      } catch {
        throw error;
      }
      if (belongsToAnotherUser) throw emailAlreadyExists();
    }
    throw error;
  }
}

export function listUsers(
  actorContext: UserActorContext,
  query: UserListQuery,
): Page<UserAdmin> {
  const window = paginationWindow(query);
  return executeServiceTransaction(
    getDatabase(),
    { behavior: "deferred" },
    (context) => {
      requireAdministrator(context, actorContext);
      const filters = {
        search: query.search,
        role: query.role,
        status: query.status,
      };
      const records = listUserRecords(context, {
        ...filters,
        sort: query.sort,
        window,
      });
      const total = countUsers(context, filters);
      return pageResponse(records.map(toUserAdmin), query, total);
    },
  );
}

export function getUser(actorContext: UserActorContext, userId: string): UserAdmin {
  const targetUserId = validateUserId(userId);
  return executeServiceTransaction(
    getDatabase(),
    { behavior: "deferred" },
    (context) => {
      requireAdministrator(context, actorContext);
      return toUserAdmin(requireUser(context, targetUserId));
    },
  );
}

export async function updateUser(
  actorContext: UserActorContext,
  userId: string,
  input: unknown,
): Promise<UserAdmin> {
  const targetUserId = validateUserId(userId);
  const values = parseUpdateUser(input);
  const requestedEmail = values.email;

  try {
    const record = await executeRetryableServiceTransaction(
      getDatabase(),
      { behavior: "immediate" },
      retryPolicy,
      (context) => {
        requireAdministrator(context, actorContext);
        const current = requireUser(context, targetUserId);
        if (requestedEmail !== undefined) {
          const owner = findUser(context, { emailNormalized: requestedEmail });
          if (owner !== undefined && owner.id !== current.id) {
            throw emailAlreadyExists();
          }
        }

        const changes: {
          emailNormalized?: string;
          firstName?: string;
          lastName?: string;
        } = {};
        if (values.email !== undefined) changes.emailNormalized = values.email;
        if (values.firstName !== undefined) changes.firstName = values.firstName;
        if (values.lastName !== undefined) changes.lastName = values.lastName;

        const result = updateUserProfile(
          context,
          current.id,
          changes satisfies UserProfileChanges,
          Math.max(Date.now(), current.updatedAt),
        );
        if (result.kind === "NOT_APPLIED") {
          throw new Error("The administrative user update was not applied inside the transaction.");
        }
        return result.value;
      },
    );
    return toUserAdmin(record);
  } catch (error) {
    const classification = classifyPersistenceError(error);
    if (
      requestedEmail !== undefined &&
      classification.kind === "SQLITE_CONSTRAINT" &&
      classification.code === "SQLITE_CONSTRAINT_UNIQUE"
    ) {
      let belongsToAnotherUser = false;
      try {
        const context = createRepositoryReadContext(getDatabase());
        const owner = findUser(context, { emailNormalized: requestedEmail });
        belongsToAnotherUser = owner !== undefined && owner.id !== targetUserId;
      } catch {
        throw error;
      }
      if (belongsToAnotherUser) throw emailAlreadyExists();
    }
    throw error;
  }
}

export async function setUserRole(
  actorContext: UserActorContext,
  userId: string,
  input: unknown,
): Promise<UserAdmin> {
  const targetUserId = validateUserId(userId);
  const values = parseSetUserRole(input);
  const record = await executeRetryableServiceTransaction(
    getDatabase(),
    { behavior: "immediate" },
    retryPolicy,
    (context) => {
      requireAdministrator(context, actorContext);
      const current = requireUser(context, targetUserId);
      if (
        current.role === "ADMIN" &&
        current.deactivatedAt === null &&
        values.role === "CUSTOMER" &&
        countActiveAdministrators(context, targetUserId) === 0
      ) {
        throw lastActiveAdministratorRequired();
      }

      const result = setUserRoleRecord(
        context,
        current.id,
        values.role,
        Math.max(Date.now(), current.updatedAt),
      );
      if (result.kind === "NOT_APPLIED") {
        throw new Error("The user role update was not applied inside the transaction.");
      }
      return result.value;
    },
  );
  return toUserAdmin(record);
}

export async function deactivateUser(
  actorContext: UserActorContext,
  userId: string,
): Promise<UserAdmin> {
  const targetUserId = validateUserId(userId);
  const record = await executeRetryableServiceTransaction(
    getDatabase(),
    { behavior: "immediate" },
    retryPolicy,
    (context) => {
      requireAdministrator(context, actorContext);
      const current = requireUser(context, targetUserId);
      if (
        current.role === "ADMIN" &&
        current.deactivatedAt === null &&
        countActiveAdministrators(context, targetUserId) === 0
      ) {
        throw lastActiveAdministratorRequired();
      }

      const at = Math.max(Date.now(), current.updatedAt);
      const result = deactivateUserRecord(context, current.id, at);
      if (result.kind === "NOT_APPLIED") {
        throw new Error("The user deactivation was not applied inside the transaction.");
      }
      revokeUserSessions(context, current.id, at);
      return result.value;
    },
  );
  return toUserAdmin(record);
}
