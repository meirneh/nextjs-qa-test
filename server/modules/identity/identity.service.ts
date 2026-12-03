import "server-only";

import { getDatabase } from "../../database/index.ts";
import { createRepositoryReadContext } from "../../database/repository-context.ts";
import { ApplicationError } from "../../http/application-error.ts";
import { generateSecurityIdentifier, hashPassword, verifyPassword } from "../../security/index.ts";
import { classifyPersistenceError } from "../../services/persistence-errors.ts";
import { executeRetryableServiceTransaction } from "../../services/service-transaction.ts";
import type { SafeTransactionRetryPolicy } from "../../services/service-transaction.ts";
import { toUserSelf } from "../users/user.dto.ts";
import type { UserSelf } from "../users/user.dto.ts";
import {
  findUser, findUserCredentialByEmail, insertUser,
} from "../users/user.repository.ts";
import { parseLoginRequest, parseRegisterRequest } from "./identity.validation.ts";
import type { LoginRequest, RegisterRequest } from "./identity.dto.ts";
import { revokeSession } from "./session.repository.ts";

const retryPolicy: SafeTransactionRetryPolicy = {
  safeToRepeat: true, delaysMilliseconds: [25, 75], retryAfterSeconds: 1,
};

const DUMMY_PASSWORD_HASH = "$argon2id$v=19$m=19456,t=2,p=1$GSunaQi+EsEumQA8eUEejQ$19eTMD7ILW+Iwho+JpSrKZyqs7wcQSZ/m6gu97fF0GE";

function emailAlreadyExists(): ApplicationError {
  return new ApplicationError({
    status: 409,
    code: "EMAIL_ALREADY_EXISTS",
    publicDetail: "An account with this email already exists.",
  });
}

function invalidCredentials(): ApplicationError {
  return new ApplicationError({
    status: 401,
    code: "INVALID_CREDENTIALS",
    publicDetail: "Invalid email or password.",
  });
}

export async function register(input: RegisterRequest): Promise<UserSelf> {
  const values = parseRegisterRequest(input);
  const passwordHash = await hashPassword(values.password);
  const id = generateSecurityIdentifier();

  try {
    const record = await executeRetryableServiceTransaction(
      getDatabase(),
      { behavior: "immediate" },
      retryPolicy,
      (context) => {
        if (findUser(context, { emailNormalized: values.email }) !== undefined) {
          throw emailAlreadyExists();
        }
        return insertUser(context, {
          id,
          emailNormalized: values.email,
          firstName: values.firstName,
          lastName: values.lastName,
          passwordHash,
          role: "CUSTOMER",
          at: Date.now(),
        });
      },
    );
    return toUserSelf(record);
  } catch (error) {
    const classification = classifyPersistenceError(error);
    if (
      classification.kind === "SQLITE_CONSTRAINT" &&
      classification.code === "SQLITE_CONSTRAINT_UNIQUE"
    ) {
      let duplicateEmail = false;
      try {
        const context = createRepositoryReadContext(getDatabase());
        duplicateEmail = findUser(context, { emailNormalized: values.email }) !== undefined;
      } catch {
        throw error;
      }
      if (duplicateEmail) {
        throw emailAlreadyExists();
      }
    }
    throw error;
  }
}

export async function verifyCredentials(input: LoginRequest): Promise<UserSelf> {
  const values = parseLoginRequest(input);
  const initial = findUserCredentialByEmail(
    createRepositoryReadContext(getDatabase()),
    values.email,
  );
  const eligible = initial?.deactivatedAt === null ? initial : undefined;
  const verified = await verifyPassword(
    values.password,
    eligible?.passwordHash ?? DUMMY_PASSWORD_HASH,
  );
  if (eligible === undefined || !verified) throw invalidCredentials();

  const context = createRepositoryReadContext(getDatabase());
  const current = findUserCredentialByEmail(context, values.email);
  if (
    current === undefined || current.deactivatedAt !== null ||
    current.id !== eligible.id ||
    current.emailNormalized !== eligible.emailNormalized ||
    current.passwordHash !== eligible.passwordHash
  ) {
    throw invalidCredentials();
  }
  const user = findUser(context, { id: current.id });
  if (user === undefined || user.deactivatedAt !== null) throw invalidCredentials();
  return toUserSelf(user);
}

export async function logout(sessionId?: string): Promise<void> {
  if (sessionId === undefined) return;
  await executeRetryableServiceTransaction(
    getDatabase(),
    { behavior: "immediate" },
    retryPolicy,
    (context) => {
      revokeSession(context, sessionId, Date.now());
    },
  );
}
