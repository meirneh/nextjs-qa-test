import "server-only";

import { getDatabase } from "../../database/index.ts";
import { createRepositoryReadContext } from "../../database/repository-context.ts";
import { ApplicationError } from "../../http/application-error.ts";
import {
  authenticationRateLimiter,
  generateSecurityIdentifier,
  hashGuestCartCredential,
  hashPassword,
  issueGuestCartCredential,
  issuePendingMergeCredential,
  loadGuestCredentialContext,
  loadPendingMergeCredentialContext,
  getSecurityTtlMilliseconds,
  verifyPassword,
} from "../../security/index.ts";
import type { GuestCredentialContext } from "../../security/index.ts";
import { classifyPersistenceError } from "../../services/persistence-errors.ts";
import { executeRetryableServiceTransaction } from "../../services/service-transaction.ts";
import type { SafeTransactionRetryPolicy } from "../../services/service-transaction.ts";
import { toUserSelf } from "../users/user.dto.ts";
import type { UserSelf } from "../users/user.dto.ts";
import {
  findUser, findUserCredentialByEmail, insertUser,
} from "../users/user.repository.ts";
import { parseLoginRequest, parseRegisterRequest } from "./identity.validation.ts";
import type { CartMergeResult, LoginRequest, LoginResult, RegisterRequest } from "./identity.dto.ts";
import { createSession, resolveSession, revokeSession } from "./session.service.ts";
import { mergePendingCartInTransaction } from "../cart/cart-merge.service.ts";
import { findCart, rotateGuestCapability } from "../cart/cart.repository.ts";

const retryPolicy: SafeTransactionRetryPolicy = {
  safeToRepeat: true, delaysMilliseconds: [25, 75], retryAfterSeconds: 1,
};

const DUMMY_PASSWORD_HASH = "$argon2id$v=19$m=19456,t=2,p=1$GSunaQi+EsEumQA8eUEejQ$19eTMD7ILW+Iwho+JpSrKZyqs7wcQSZ/m6gu97fF0GE";
const SESSION_CHALLENGE = 'ShopHubSession realm="ShopHub"';

type VerifiedCredentials = Readonly<{
  id: string;
  emailNormalized: string;
  passwordHash: string;
}>;

export type LoginAuthenticationResult = Readonly<{
  result: LoginResult;
  token: string;
  expiresAt: number;
  pendingMergeCredential?: Readonly<{ credential: string; expiresAt: number }>;
}>;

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
    headers: { "WWW-Authenticate": SESSION_CHALLENGE },
  });
}

async function verifyParsedCredentials(values: LoginRequest): Promise<VerifiedCredentials> {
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
  return {
    id: eligible.id,
    emailNormalized: eligible.emailNormalized,
    passwordHash: eligible.passwordHash,
  };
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
  const verified = await verifyParsedCredentials(values);

  const context = createRepositoryReadContext(getDatabase());
  const current = findUserCredentialByEmail(context, values.email);
  if (
    current === undefined || current.deactivatedAt !== null ||
    current.id !== verified.id ||
    current.emailNormalized !== verified.emailNormalized ||
    current.passwordHash !== verified.passwordHash
  ) {
    throw invalidCredentials();
  }
  const user = findUser(context, { id: current.id });
  if (user === undefined || user.deactivatedAt !== null) throw invalidCredentials();
  return toUserSelf(user);
}

export async function login(
  input: unknown,
  clientIp: string,
  guestCartCredential?: string,
): Promise<LoginAuthenticationResult> {
  const values = parseLoginRequest(input);
  authenticationRateLimiter.admitLogin(values.email, clientIp);
  const verified = await verifyParsedCredentials(values);
  const guestSecurity: GuestCredentialContext | undefined = guestCartCredential === undefined
    ? undefined
    : loadGuestCredentialContext();
  const guestTokenHash = guestSecurity === undefined
    ? undefined
    : hashGuestCartCredential(guestSecurity, guestCartCredential);

  const authenticated = await executeRetryableServiceTransaction(
    getDatabase(),
    { behavior: "immediate" },
    retryPolicy,
    (context) => {
      const current = findUserCredentialByEmail(context, verified.emailNormalized);
      if (
        current === undefined || current.deactivatedAt !== null ||
        current.id !== verified.id ||
        current.emailNormalized !== verified.emailNormalized ||
        current.passwordHash !== verified.passwordHash
      ) {
        throw invalidCredentials();
      }

      const user = findUser(context, { id: current.id });
      if (user === undefined || user.deactivatedAt !== null) {
        throw invalidCredentials();
      }

      const created = createSession(context, { userId: user.id });
      if (guestTokenHash === undefined || guestSecurity === undefined) {
        return { user: toUserSelf(user), session: created, acquisition: undefined };
      }
      const now = Date.now();
      const source = findCart(context, { guestTokenHash });
      if (
        source === undefined || source.userId !== null || source.guestExpiresAt === null ||
        source.guestExpiresAt <= now
      ) {
        return { user: toUserSelf(user), session: created, acquisition: undefined };
      }
      const mergeExpiresAt = Math.floor(Math.min(
        source.guestExpiresAt,
        created.session.expiresAt,
        now + getSecurityTtlMilliseconds(guestSecurity.securityProfile, "pending-merge"),
      ) / 1000) * 1000;
      if (mergeExpiresAt <= now) {
        return { user: toUserSelf(user), session: created, acquisition: undefined };
      }
      const replacement = issueGuestCartCredential(guestSecurity, mergeExpiresAt, now);
      const rotated = rotateGuestCapability(context, {
        id: source.id,
        expectedVersion: source.version,
        expectedHash: guestTokenHash,
        replacementHash: replacement.hash,
        expiresAt: replacement.expiresAt,
        at: now,
      });
      if (rotated.kind !== "APPLIED") {
        return { user: toUserSelf(user), session: created, acquisition: undefined };
      }
      return {
        user: toUserSelf(user),
        session: created,
        acquisition: {
          sourceCartId: source.id,
          guestTokenHash: replacement.hash,
          guestCartExpiresAt: mergeExpiresAt,
        },
      };
    },
  );

  let cartMerge: CartMergeResult = { status: "NOT_NEEDED", reason: null, conflicts: [] };
  let pendingMergeCredential: Readonly<{ credential: string; expiresAt: number }> | undefined;
  const acquisition = authenticated.acquisition;
  if (acquisition !== undefined) {
    const actor = {
      userId: authenticated.user.id,
      sessionId: authenticated.session.session.id,
      pending: {
        sourceCartId: acquisition.sourceCartId,
        userId: authenticated.user.id,
        sessionId: authenticated.session.session.id,
        guestTokenHash: acquisition.guestTokenHash,
        expiresAt: acquisition.guestCartExpiresAt,
      },
    } as const;
    const issuePending = async (
      reason: "QUANTITY_LIMIT" | "RETRY_REQUIRED",
      conflicts: readonly CartMergeResult["conflicts"][number][],
    ): Promise<void> => {
      const credentialContext = loadPendingMergeCredentialContext();
      pendingMergeCredential = await issuePendingMergeCredential(credentialContext, {
        sourceCartId: acquisition.sourceCartId,
        userId: authenticated.user.id,
        sessionId: authenticated.session.session.id,
        guestTokenHash: acquisition.guestTokenHash,
        sessionExpiresAt: authenticated.session.session.expiresAt,
        guestCartExpiresAt: acquisition.guestCartExpiresAt,
        expiresAt: acquisition.guestCartExpiresAt,
      }, Date.now());
      cartMerge = {
        status: "PENDING",
        reason,
        conflicts,
      };
    };
    try {
      const attempt = await executeRetryableServiceTransaction(
        getDatabase(),
        { behavior: "immediate" },
        retryPolicy,
        (context) => mergePendingCartInTransaction(context, {
          actor,
          expectedVersions: null,
          candidateTargetCartId: generateSecurityIdentifier(),
          at: Date.now(),
        }),
      );
      if (attempt.kind === "PENDING") {
        await issuePending("QUANTITY_LIMIT", attempt.pending.conflicts);
      } else if (attempt.kind === "MERGED") {
        cartMerge = { status: "MERGED", reason: null, conflicts: [] };
      } else {
        throw new Error("An acquired guest cart disappeared before merge completion.");
      }
    } catch (error) {
      const cause = error instanceof Error ? error.cause : undefined;
      const contention = classifyPersistenceError(cause).kind === "SQLITE_BUSY";
      if (
        !(error instanceof ApplicationError) ||
        error.options.code !== "SERVICE_UNAVAILABLE" ||
        !contention
      ) throw error;
      await issuePending("RETRY_REQUIRED", []);
    }
  }
  return {
    result: { user: authenticated.user, cartMerge },
    token: authenticated.session.token,
    expiresAt: authenticated.session.session.expiresAt,
    ...(pendingMergeCredential === undefined ? {} : { pendingMergeCredential }),
  };
}

export async function logout(sessionToken?: string): Promise<void> {
  if (sessionToken === undefined) return;
  await executeRetryableServiceTransaction(
    getDatabase(),
    { behavior: "immediate" },
    retryPolicy,
    (context) => {
      const resolution = resolveSession(context, sessionToken);
      if (resolution.status === "VALID") {
        revokeSession(context, resolution.session.id);
      }
    },
  );
}
