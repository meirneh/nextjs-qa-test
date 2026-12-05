import "server-only";

import { ApplicationError } from "./application-error.ts";

const publicOperation = Symbol("public-operation");
const authenticatedOperation = Symbol("authenticated-operation");
const administrativeOperation = Symbol("administrative-operation");
const protectedGuestOperation = Symbol("protected-guest-operation");
const cartActorOperation = Symbol("cart-actor-operation");
const pendingMergeOperation = Symbol("pending-merge-operation");
const identityOperation = Symbol("identity-operation");

export const operationSecurity = Object.freeze({
  public: publicOperation,
  authenticated: authenticatedOperation,
  administrative: administrativeOperation,
  protectedGuest: protectedGuestOperation,
  cartActor: cartActorOperation,
  pendingMerge: pendingMergeOperation,
  identity: identityOperation,
});

export type OperationSecurity =
  (typeof operationSecurity)[keyof typeof operationSecurity];

export function enforceSecurityBoundary(requirement: OperationSecurity): void {
  if (requirement === publicOperation) return;

  if (
    requirement !== authenticatedOperation &&
    requirement !== administrativeOperation &&
    requirement !== protectedGuestOperation &&
    requirement !== cartActorOperation &&
    requirement !== pendingMergeOperation &&
    requirement !== identityOperation
  ) {
    throw new TypeError("A server-defined operation security requirement is required.");
  }

  throw new ApplicationError({
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    publicDetail: "This operation is unavailable until its security requirements are implemented.",
  });
}
