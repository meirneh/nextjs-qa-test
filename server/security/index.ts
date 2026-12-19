import "server-only";

export {
  generateMasterKey,
  computeMasterKeyId,
  deriveStableKey,
  deriveGenerationKey,
  hmacSha256,
  constantTimeEqual,
  verifyHmacSha256,
  generateSecurityIdentifier,
} from "./cryptography.ts";
export type { StableKeyPurpose } from "./cryptography.ts";
export { validatePassword } from "./password-policy.ts";
export { hashPassword, verifyPassword } from "./password.ts";
export {
  createInitialSecurityGeneration,
  authenticateSecurityGeneration,
  persistInitialSecurityGeneration,
  readSecurityGeneration,
  verifyDatabaseSecurityGeneration,
} from "./security-generation.ts";
export type { SecurityGeneration } from "./security-generation.ts";
export { systemSecurityClock, readSecurityTime } from "./clock.ts";
export type { SecurityClock } from "./clock.ts";
export {
  AuthenticationRateLimiter,
  authenticationRateLimiter,
  FALLBACK_CLIENT_IP,
  MAX_ENTRIES_PER_COUNTER,
  WINDOW_MILLISECONDS,
} from "./auth-rate-limiter.ts";
export type { AuthenticationRateLimiterOptions } from "./auth-rate-limiter.ts";
export { resolveTrustedClientIp } from "./client-ip.ts";
export {
  Argon2ConcurrencyController,
  argon2ConcurrencyController,
  MAX_CONCURRENT_OPERATIONS,
  MAX_QUEUED_OPERATIONS,
} from "./argon2-concurrency.ts";
export { getSecurityTtlMilliseconds } from "./security-policy.ts";
export type { SecurityCredential } from "./security-policy.ts";
export {
  securityCookieName,
  serializeSecurityCookie,
  deleteSecurityCookie,
  readSecurityCookie,
} from "./cookies.ts";
export type { SecurityCookieKind } from "./cookies.ts";
export type { SecurityCookieResult } from "./cookies.ts";
export {
  generateOpaqueCredential,
  isOpaqueCredential,
  assertOpaqueCredential,
  hashOpaqueCredential,
  verifyOpaqueCredentialHash,
} from "./opaque-credentials.ts";
export {
  loadGuestCredentialContext,
  issueGuestIdentityCredential,
  resolveGuestIdentityCredential,
  issueGuestCartCredential,
  issueGuestOrderCredential,
  hashGuestCartCredential,
  hashGuestOrderSubject,
  resolveGuestOrderCredential,
  verifyGuestCartCredentialHash,
  isGuestCartCredential,
  GuestCredentialInfrastructureError,
} from "./guest-credentials.ts";
export type {
  GuestCredentialContext,
  GuestIdentityCredential,
  GuestIdentityResolution,
  GuestCartCredential,
  GuestOrderCredential,
  GuestOrderCredentialResolution,
} from "./guest-credentials.ts";
export {
  loadPendingMergeCredentialContext,
  issuePendingMergeCredential,
  resolvePendingMergeCredential,
  PendingMergeCredentialInfrastructureError,
} from "./pending-merge-credentials.ts";
export type {
  PendingMergeCredentialContext,
  PendingMergeCredentialResolution,
} from "./pending-merge-credentials.ts";
