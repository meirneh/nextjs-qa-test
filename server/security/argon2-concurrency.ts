const MAX_CONCURRENT_OPERATIONS = 2;
const MAX_QUEUED_OPERATIONS = 8;

type PendingOperation = Readonly<{
  operation: () => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}>;

export class Argon2CapacityExceededError extends Error {
  constructor() {
    super("Argon2 operation capacity is exhausted.");
    this.name = "Argon2CapacityExceededError";
  }
}

export class Argon2ConcurrencyController {
  readonly #maxConcurrent: number;
  readonly #maxQueued: number;
  #active = 0;
  readonly #queue: PendingOperation[] = [];

  constructor(
    maxConcurrent = MAX_CONCURRENT_OPERATIONS,
    maxQueued = MAX_QUEUED_OPERATIONS,
  ) {
    if (!Number.isSafeInteger(maxConcurrent) || maxConcurrent < 1) {
      throw new TypeError("Maximum concurrent Argon2 operations must be a positive safe integer.");
    }
    if (!Number.isSafeInteger(maxQueued) || maxQueued < 0) {
      throw new TypeError("Maximum queued Argon2 operations must be a non-negative safe integer.");
    }
    this.#maxConcurrent = maxConcurrent;
    this.#maxQueued = maxQueued;
  }

  run<T>(operation: () => Promise<T>): Promise<T> {
    if (this.#active < this.#maxConcurrent && this.#queue.length === 0) {
      this.#active += 1;
      return this.#execute(operation);
    }
    if (this.#queue.length >= this.#maxQueued) {
      return Promise.reject(new Argon2CapacityExceededError());
    }
    return new Promise<T>((resolve, reject) => {
      this.#queue.push({
        operation: async () => operation(),
        resolve: (value) => resolve(value as T),
        reject,
      });
    });
  }

  async #execute<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } finally {
      this.#active -= 1;
      this.#startNext();
    }
  }

  #startNext(): void {
    if (this.#active >= this.#maxConcurrent) return;

    const next = this.#queue.shift();
    if (next === undefined) return;

    this.#active += 1;
    void this.#execute(next.operation).then(next.resolve, next.reject);
  }
}

export const argon2ConcurrencyController = new Argon2ConcurrencyController();
export { MAX_CONCURRENT_OPERATIONS, MAX_QUEUED_OPERATIONS };
