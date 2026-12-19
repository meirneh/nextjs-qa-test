import "server-only";

import { getRuntimeConfig } from "../../config/index.ts";
import { getDatabase } from "../../database/index.ts";
import { createRepositoryReadContext } from "../../database/repository-context.ts";
import { ApplicationError } from "../../http/application-error.ts";
import { assertRequestSecurity } from "../../http/request-security.ts";
import {
  deleteSecurityCookie,
  readSecurityCookie,
  serializeSecurityCookie,
} from "../../security/cookies.ts";
import {
  GuestCredentialInfrastructureError,
  issueGuestCartCredential,
  issueGuestIdentityCredential,
  loadGuestCredentialContext,
  resolveGuestIdentityCredential,
  hashGuestCartCredential,
} from "../../security/guest-credentials.ts";
import type {
  GuestCartCredential,
  GuestIdentityCredential,
  GuestIdentityResolution,
} from "../../security/guest-credentials.ts";
import { systemSecurityClock } from "../../security/clock.ts";
import { resolveSession, SessionInfrastructureError } from "../identity/session.service.ts";
import {
  executeServiceTransaction,
} from "../../services/service-transaction.ts";
import { generateSecurityIdentifier } from "../../security/cryptography.ts";
import { findCart, insertCart } from "./cart.repository.ts";
import type { CartRecord } from "./cart.repository.ts";
import { authorizeCartActor } from "./cart.service.ts";
import type { CartActor } from "./cart.service.ts";

const SESSION_CHALLENGE = 'ShopHubSession realm="ShopHub"';
const GUEST_CHALLENGE = 'ShopHubGuest realm="ShopHub"';

export type CartActorResolution = Readonly<{
  actor: CartActor;
  cart: CartRecord | undefined;
  guestIdentity: GuestIdentityResolution | undefined;
}>;

export type SecureCartBootstrap = Readonly<{
  actor: CartActor;
  cart: CartRecord | undefined;
  guestIdentity: GuestIdentityResolution | undefined;
  setCookies: readonly string[];
  deleteCookies: readonly string[];
}>;

function authenticationRequired(challenge: string): ApplicationError {
  return new ApplicationError({
    status: 401,
    code: "AUTHENTICATION_REQUIRED",
    publicDetail: "Authentication is required.",
    headers: { "WWW-Authenticate": challenge },
  });
}

function sessionInfrastructureUnavailable(): ApplicationError {
  return new ApplicationError({
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    publicDetail: "Session security infrastructure is unavailable.",
  });
}

function guestInfrastructureUnavailable(): ApplicationError {
  return new ApplicationError({
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    publicDetail: "Guest credential security infrastructure is unavailable.",
  });
}

function loadGuestSecurityContext(): ReturnType<typeof loadGuestCredentialContext> {
  try {
    return loadGuestCredentialContext();
  } catch (error) {
    if (error instanceof GuestCredentialInfrastructureError) {
      throw guestInfrastructureUnavailable();
    }
    throw error;
  }
}

async function resolveGuestIdentity(
  security: ReturnType<typeof loadGuestCredentialContext>,
  credential: unknown,
  now: number,
): Promise<GuestIdentityResolution> {
  try {
    return await resolveGuestIdentityCredential(security, credential, now);
  } catch (error) {
    if (error instanceof GuestCredentialInfrastructureError) {
      throw guestInfrastructureUnavailable();
    }
    throw error;
  }
}

function authenticationFailure(
  config: ReturnType<typeof getRuntimeConfig>["general"],
  kinds: readonly ("guest" | "cart")[],
): ApplicationError {
  return new ApplicationError({
    status: 401,
    code: "AUTHENTICATION_REQUIRED",
    publicDetail: "Authentication is required.",
    headers: [
      ["WWW-Authenticate", GUEST_CHALLENGE],
      ...kinds.map((kind): [string, string] => ["Set-Cookie", deleteSecurityCookie(config, kind)]),
    ],
  });
}

type SessionResolution =
  | Readonly<{ kind: "ABSENT" }>
  | Readonly<{ kind: "VALID"; userId: string; sessionId: string; role: "CUSTOMER" | "ADMIN" }>;

function resolveSessionActor(request: Request): SessionResolution {
  const config = getRuntimeConfig();
  const cookie = readSecurityCookie(request, config.general, "session");
  if (cookie.status === "missing") return { kind: "ABSENT" };
  if (cookie.status === "invalid") throw authenticationRequired(SESSION_CHALLENGE);

  try {
    const resolution = resolveSession(
      createRepositoryReadContext(getDatabase()),
      cookie.value,
    );
    if (resolution.status !== "VALID") throw authenticationRequired(SESSION_CHALLENGE);
    return {
      kind: "VALID",
      userId: resolution.user.id,
      sessionId: resolution.session.id,
      role: resolution.user.role,
    };
  } catch (error) {
    if (error instanceof ApplicationError) throw error;
    if (error instanceof SessionInfrastructureError) {
      throw sessionInfrastructureUnavailable();
    }
    throw error;
  }
}

function accountResolution(session: Extract<SessionResolution, { kind: "VALID" }>): CartActorResolution {
  const actor: CartActor = {
    kind: "ACCOUNT",
    userId: session.userId,
    sessionId: session.sessionId,
  };
  const cart = executeServiceTransaction(
    getDatabase(),
    { behavior: "deferred" },
    (context) => authorizeCartActor(context, actor, systemSecurityClock.now()),
  );
  return { actor, cart, guestIdentity: undefined };
}

function resolveGuestCart(
  request: Request,
  guestIdentity: GuestIdentityResolution,
  security: ReturnType<typeof loadGuestCredentialContext>,
): CartActorResolution {
  const config = getRuntimeConfig();
  const cartCookie = readSecurityCookie(request, config.general, "cart");
  if (cartCookie.status !== "present") {
    throw authenticationRequired(GUEST_CHALLENGE);
  }
  const hash = hashGuestCartCredential(security, cartCookie.value);
  if (hash === undefined) throw authenticationRequired(GUEST_CHALLENGE);
  const now = systemSecurityClock.now();
  const cart = executeServiceTransaction(
    getDatabase(),
    { behavior: "deferred" },
    (context) => {
      const found = findCart(context, { guestTokenHash: hash });
      if (
        found === undefined || found.userId !== null || found.guestExpiresAt === null ||
        found.guestExpiresAt <= now
      ) {
        throw authenticationRequired(GUEST_CHALLENGE);
      }
      return found;
    },
  );
  const resolvedActor: CartActor = {
    kind: "GUEST",
    guestTokenHash: hash,
    expiresAt: cart.guestExpiresAt!,
  };
  return { actor: resolvedActor, cart, guestIdentity };
}

async function issueIdentity(
  security: ReturnType<typeof loadGuestCredentialContext>,
  now: number,
): Promise<GuestIdentityCredential> {
  try {
    return await issueGuestIdentityCredential(security, now);
  } catch (error) {
    if (error instanceof GuestCredentialInfrastructureError) {
      throw guestInfrastructureUnavailable();
    }
    throw error;
  }
}

function persistEmptyGuestCart(
  cartCredential: GuestCartCredential,
  now: number,
): CartRecord {
  return executeServiceTransaction(
    getDatabase(),
    { behavior: "immediate" },
    (context) => insertCart(context, {
      id: generateSecurityIdentifier(),
      guestTokenHash: cartCredential.hash,
      guestExpiresAt: cartCredential.expiresAt,
      at: now,
    }),
  );
}

function setCookie(
  config: ReturnType<typeof getRuntimeConfig>["general"],
  kind: "guest" | "cart",
  value: string,
  expiresAt: number,
): string {
  return serializeSecurityCookie(config, kind, value, expiresAt);
}

export async function resolveCartActor(request: Request): Promise<CartActorResolution> {
  const session = resolveSessionActor(request);
  if (session.kind === "VALID") return accountResolution(session);

  const config = getRuntimeConfig();
  const security = loadGuestSecurityContext();
  const identityCookie = readSecurityCookie(request, config.general, "guest");
  const guestIdentity = identityCookie.status === "present"
    ? await resolveGuestIdentity(security, identityCookie.value, systemSecurityClock.now())
    : identityCookie.status === "missing"
      ? { status: "MISSING" as const }
      : { status: "INVALID" as const };
  return resolveGuestCart(request, guestIdentity, security);
}

export async function secureBootstrapCart(request: Request): Promise<SecureCartBootstrap> {
  await assertRequestSecurity(request, { csrf: true, body: "forbidden" });
  const session = resolveSessionActor(request);
  if (session.kind === "VALID") {
    const resolved = accountResolution(session);
    return { ...resolved, setCookies: [], deleteCookies: [] };
  }

  const config = getRuntimeConfig();
  const security = loadGuestSecurityContext();
  const now = systemSecurityClock.now();
  const identityCookie = readSecurityCookie(request, config.general, "guest");
  const cartCookie = readSecurityCookie(request, config.general, "cart");
  const guestIdentity = identityCookie.status === "present"
    ? await resolveGuestIdentity(security, identityCookie.value, now)
    : identityCookie.status === "missing"
      ? { status: "MISSING" as const }
      : { status: "INVALID" as const };

  if (cartCookie.status === "present") {
    try {
      const resolved = resolveGuestCart(request, guestIdentity, security);
      const setCookies: string[] = [];
      const deleteCookies: string[] = [];
      if (guestIdentity.status !== "VALID") {
        const identity = await issueIdentity(security, now);
        setCookies.push(setCookie(config.general, "guest", identity.credential, identity.expiresAt));
        const resolvedGuestIdentity: GuestIdentityResolution = {
          status: "VALID",
          guestId: identity.guestId,
          issuedAt: now,
          expiresAt: identity.expiresAt,
          generationId: security.generationId,
        };
        return { ...resolved, guestIdentity: resolvedGuestIdentity, setCookies, deleteCookies };
      }
      return { ...resolved, guestIdentity, setCookies, deleteCookies };
    } catch (error) {
      if (error instanceof ApplicationError && error.options.status === 401) {
        throw authenticationFailure(config.general, identityCookie.status === "invalid"
          ? ["cart", "guest"]
          : ["cart"]);
      }
      throw error;
    }
  }
  if (cartCookie.status === "invalid") {
    throw authenticationFailure(config.general, identityCookie.status === "invalid"
      ? ["cart", "guest"]
      : ["cart"]);
  }

  const identity = guestIdentity.status === "VALID"
    ? undefined
    : await issueIdentity(security, now);
  const identityExpiresAt = identity?.expiresAt ?? (
    guestIdentity.status === "VALID" ? guestIdentity.expiresAt : undefined
  );
  if (identityExpiresAt === undefined) throw guestInfrastructureUnavailable();
  const cartCredential = issueGuestCartCredential(security, identityExpiresAt, now);
  const cart = persistEmptyGuestCart(cartCredential, now);
  const actor: CartActor = {
    kind: "GUEST",
    guestTokenHash: cartCredential.hash,
    expiresAt: cartCredential.expiresAt,
  };
  const setCookies = [
    ...(identity === undefined ? [] : [setCookie(config.general, "guest", identity.credential, identity.expiresAt)]),
    setCookie(config.general, "cart", cartCredential.credential, cartCredential.expiresAt),
  ];
  const deleteCookies: string[] = [];
  return {
    actor,
    cart,
    guestIdentity: identity === undefined
      ? guestIdentity
      : { status: "VALID", guestId: identity.guestId, issuedAt: now, expiresAt: identity.expiresAt, generationId: security.generationId },
    setCookies,
    deleteCookies,
  };
}
