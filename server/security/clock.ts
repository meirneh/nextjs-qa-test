import "server-only";

export type SecurityClock = Readonly<{
  now(): number;
}>;

export const systemSecurityClock: SecurityClock = Object.freeze({
  now: () => Date.now(),
});

export function readSecurityTime(clock: SecurityClock = systemSecurityClock): number {
  const now = clock.now();
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new TypeError("The security clock must return a non-negative safe integer timestamp.");
  }
  return now;
}
