import { ApplicationError } from "../http/application-error.ts";
import { readSecurityTime } from "./clock.ts";
import type { SecurityClock } from "./clock.ts";
import { FALLBACK_CLIENT_IP } from "./client-ip-identity.ts";
import { normalizeEmail } from "../modules/users/user.validation.ts";

const WINDOW_MILLISECONDS = 15 * 60 * 1000;
const MAX_ENTRIES_PER_COUNTER = 4096;

type CounterEntry = {
  startedAt: number;
  attempts: number;
};

type Counter = Map<string, CounterEntry>;

export type AuthenticationRateLimiterOptions = Readonly<{
  clock?: SecurityClock;
  maxEntriesPerCounter?: number;
}>;

function rateLimitError(retryAfter: number): ApplicationError {
  return new ApplicationError({
    status: 429,
    code: "RATE_LIMIT_EXCEEDED",
    publicDetail: "Too many authentication attempts. Please try again later.",
    retryAfter,
  });
}

function retryAfterSeconds(expiresAt: number, now: number): number {
  return Math.max(1, Math.ceil((expiresAt - now) / 1000));
}

function removeExpired(counter: Counter, now: number): void {
  for (const [key, entry] of counter) {
    if (now >= entry.startedAt + WINDOW_MILLISECONDS) counter.delete(key);
  }
}

function normalizedEmail(email: string): string {
  return normalizeEmail(email, { location: "body", path: "/email" });
}

function assertCapacity(counter: Counter, key: string, maxEntries: number): void {
  if (!counter.has(key) && counter.size >= maxEntries) {
    throw rateLimitError(Math.ceil(WINDOW_MILLISECONDS / 1000));
  }
}

function inspect(counter: Counter, key: string, limit: number, now: number): Readonly<{
  allowed: boolean;
  retryAfter: number;
  entry?: CounterEntry;
}> {
  const entry = counter.get(key);
  if (entry === undefined) return { allowed: true, retryAfter: 0 };
  if (now >= entry.startedAt + WINDOW_MILLISECONDS) {
    counter.delete(key);
    return { allowed: true, retryAfter: 0 };
  }
  if (entry.attempts < limit) return { allowed: true, retryAfter: 0, entry };
  return {
    allowed: false,
    retryAfter: retryAfterSeconds(entry.startedAt + WINDOW_MILLISECONDS, now),
    entry,
  };
}

export class AuthenticationRateLimiter {
  readonly #clock: SecurityClock;
  readonly #maxEntriesPerCounter: number;
  readonly #loginEmails: Counter = new Map();
  readonly #loginIps: Counter = new Map();
  readonly #registrationIps: Counter = new Map();

  constructor(options: AuthenticationRateLimiterOptions = {}) {
    this.#clock = options.clock ?? { now: () => Date.now() };
    this.#maxEntriesPerCounter = options.maxEntriesPerCounter ?? MAX_ENTRIES_PER_COUNTER;
    if (!Number.isSafeInteger(this.#maxEntriesPerCounter) || this.#maxEntriesPerCounter < 1) {
      throw new TypeError("The authentication rate limiter capacity must be a positive safe integer.");
    }
  }

  admitLogin(email: string, clientIp: string): void {
    const now = readSecurityTime(this.#clock);
    const emailKey = normalizedEmail(email);
    const ipKey = clientIp.trim() === "" ? FALLBACK_CLIENT_IP : clientIp;
    removeExpired(this.#loginEmails, now);
    removeExpired(this.#loginIps, now);

    const emailState = inspect(this.#loginEmails, emailKey, 10, now);
    const ipState = inspect(this.#loginIps, ipKey, 60, now);
    if (!emailState.allowed || !ipState.allowed) {
      throw rateLimitError(Math.max(emailState.retryAfter, ipState.retryAfter));
    }
    assertCapacity(this.#loginEmails, emailKey, this.#maxEntriesPerCounter);
    assertCapacity(this.#loginIps, ipKey, this.#maxEntriesPerCounter);
    this.#increment(this.#loginEmails, emailKey, emailState.entry, now);
    this.#increment(this.#loginIps, ipKey, ipState.entry, now);
  }

  admitRegistration(clientIp: string): void {
    const now = readSecurityTime(this.#clock);
    const ipKey = clientIp.trim() === "" ? FALLBACK_CLIENT_IP : clientIp;
    removeExpired(this.#registrationIps, now);
    const state = inspect(this.#registrationIps, ipKey, 10, now);
    if (!state.allowed) throw rateLimitError(state.retryAfter);
    assertCapacity(this.#registrationIps, ipKey, this.#maxEntriesPerCounter);
    this.#increment(this.#registrationIps, ipKey, state.entry, now);
  }

  #increment(counter: Counter, key: string, entry: CounterEntry | undefined, now: number): void {
    if (entry === undefined) {
      counter.set(key, { startedAt: now, attempts: 1 });
    } else {
      entry.attempts += 1;
    }
  }
}

export const authenticationRateLimiter = new AuthenticationRateLimiter();
export { FALLBACK_CLIENT_IP, MAX_ENTRIES_PER_COUNTER, WINDOW_MILLISECONDS };
