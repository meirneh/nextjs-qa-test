import "server-only";

import { getRuntimeConfig } from "../config/index.ts";
import { getDatabase } from "../database/index.ts";
import { createRepositoryReadContext } from "../database/repository-context.ts";
import { ApplicationError } from "./application-error.ts";
import { requireAuthenticatedActor } from "./authorization.ts";
import {
  GuestCredentialInfrastructureError,
  loadPendingMergeCredentialContext,
  PendingMergeCredentialInfrastructureError,
  readSecurityCookie,
  resolvePendingMergeCredential,
} from "../security/index.ts";
import type { CartMergeActor } from "../modules/cart/cart-merge.service.ts";

export type PendingMergeAuthorization = Readonly<{
  actor: CartMergeActor;
  cookiePresent: boolean;
}>;

function pendingAuthenticationRequired(): ApplicationError {
  return new ApplicationError({
    status: 401,
    code: "AUTHENTICATION_REQUIRED",
    publicDetail: "A valid pending merge credential is required.",
  });
}

function pendingContextNotFound(): ApplicationError {
  return new ApplicationError({
    status: 404,
    code: "RESOURCE_NOT_FOUND",
    publicDetail: "The pending merge context was not found.",
  });
}

export async function resolvePendingMergeAuthorization(
  request: Request,
): Promise<PendingMergeAuthorization> {
  const config = getRuntimeConfig();
  const context = createRepositoryReadContext(getDatabase());
  const session = requireAuthenticatedActor(context, request);
  const cookie = readSecurityCookie(request, config.general, "merge");
  if (cookie.status === "missing") {
    return {
      actor: { userId: session.userId, sessionId: session.sessionId, pending: null },
      cookiePresent: false,
    };
  }
  if (cookie.status === "invalid") throw pendingAuthenticationRequired();

  let resolution;
  try {
    resolution = await resolvePendingMergeCredential(
      loadPendingMergeCredentialContext(),
      cookie.value,
      Date.now(),
    );
  } catch (error) {
    if (
      error instanceof GuestCredentialInfrastructureError ||
      error instanceof PendingMergeCredentialInfrastructureError
    ) {
      throw new ApplicationError({
        status: 503,
        code: "SERVICE_UNAVAILABLE",
        publicDetail: "Pending merge security infrastructure is unavailable.",
      });
    }
    throw error;
  }
  if (resolution.status !== "VALID") throw pendingAuthenticationRequired();
  if (resolution.userId !== session.userId || resolution.sessionId !== session.sessionId) {
    throw pendingContextNotFound();
  }
  return {
    actor: {
      userId: session.userId,
      sessionId: session.sessionId,
      pending: {
        sourceCartId: resolution.sourceCartId,
        userId: resolution.userId,
        sessionId: resolution.sessionId,
        guestTokenHash: resolution.guestTokenHash,
        expiresAt: resolution.expiresAt,
      },
    },
    cookiePresent: true,
  };
}
