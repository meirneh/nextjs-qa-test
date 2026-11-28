import "server-only";

import type { SQLiteTransactionConfig } from "drizzle-orm/sqlite-core";
import type { ShopHubDatabase } from "./orm.ts";

declare const repositoryContextBrand: unique symbol;

export type ReadContext = {
  readonly [repositoryContextBrand]: "read" | "transaction";
};

export type TransactionContext = ReadContext & {
  readonly [repositoryContextBrand]: "transaction";
};

type DrizzleTransaction =
  Parameters<Parameters<ShopHubDatabase["transaction"]>[0]>[0];

type ReadExecutor = Pick<ShopHubDatabase, "select">;

type WriteExecutor = Pick<
  DrizzleTransaction,
  "select" | "insert" | "update" | "delete"
>;

type Sync<T> = T extends PromiseLike<unknown> ? never : T;

type ConnectionState = Readonly<{
  open: boolean;
  inTransaction: boolean;
}>;

type InspectConnection = () => ConnectionState;

interface FailureSlot {
  // The wrapper distinguishes no failure from thrown null or undefined.
  first?: Readonly<{ error: unknown }>;
}

interface ReadState {
  readonly kind: "read";
  readonly inspectConnection: InspectConnection;
  readonly readExecutor: ReadExecutor;
}

interface TransactionState {
  readonly kind: "transaction";
  readonly inspectConnection: InspectConnection;
  readonly readExecutor: ReadExecutor;
  readonly writeExecutor: WriteExecutor;
  readonly failure: FailureSlot;
  active: boolean;
}

type ContextState = ReadState | TransactionState;

const contextStates = new WeakMap<ReadContext, ContextState>();

function captureConnectionInspector(database: ShopHubDatabase): InspectConnection {
  if (
    database === null || typeof database !== "object" ||
    !("$client" in database)
  ) {
    throw new TypeError("Repository contexts require a database with a native client.");
  }
  const client = database.$client;
  if (client === null || typeof client !== "object") {
    throw new TypeError("The native connection state is unavailable.");
  }

  // Capture the existing client; only these two state properties are inspected.
  return () => {
    if (!("open" in client) || !("inTransaction" in client)) {
      throw new TypeError("The native connection state is unavailable.");
    }
    const { open, inTransaction } = client;
    if (typeof open !== "boolean" || typeof inTransaction !== "boolean") {
      throw new TypeError("The native connection state is unavailable.");
    }
    return { open, inTransaction };
  };
}

function assertConnectionState(
  inspectConnection: InspectConnection,
  inTransaction: boolean,
): void {
  const state = inspectConnection();
  if (!state.open) {
    throw new Error("The repository connection is closed.");
  }
  if (state.inTransaction !== inTransaction) {
    throw new Error(inTransaction
      ? "The repository transaction is no longer active."
      : "The repository connection must be outside a transaction.");
  }
}

function createReadExecutor(database: ReadExecutor): ReadExecutor {
  return Object.freeze({ select: database.select.bind(database) });
}

function createWriteExecutor(transaction: DrizzleTransaction): WriteExecutor {
  return Object.freeze({
    select: transaction.select.bind(transaction),
    insert: transaction.insert.bind(transaction),
    update: transaction.update.bind(transaction),
    delete: transaction.delete.bind(transaction),
  });
}

function getContextState(context: ReadContext): ContextState {
  const state = contextStates.get(context);
  if (state === undefined) {
    throw new TypeError("The repository context is invalid.");
  }
  return state;
}

function recordFirstFailure(slot: FailureSlot, error: unknown): unknown {
  if (slot.first === undefined) slot.first = { error };
  return slot.first.error;
}

function assertContextUsable(state: ContextState): void {
  if (state.kind === "transaction") {
    if (!state.active) {
      throw new Error("The repository transaction context has expired.");
    }
    if (state.failure.first !== undefined) throw state.failure.first.error;
  }
  assertConnectionState(state.inspectConnection, state.kind === "transaction");
}

function rejectThenable(value: unknown): void {
  if (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    "then" in value && typeof value.then === "function"
  ) {
    // Rejecting the result does not cancel asynchronous work already started.
    throw new TypeError("Repository callbacks must return synchronous results.");
  }
}

export function createRepositoryReadContext(database: ShopHubDatabase): ReadContext {
  const inspectConnection = captureConnectionInspector(database);
  assertConnectionState(inspectConnection, false);
  // The brand is type-only; registration in the private WeakMap grants identity.
  const context = Object.freeze({}) as ReadContext;
  contextStates.set(context, {
    kind: "read",
    inspectConnection,
    readExecutor: createReadExecutor(database),
  });
  return context;
}

export function runRepositoryTransaction<T>(
  database: ShopHubDatabase,
  options: Required<Pick<SQLiteTransactionConfig, "behavior">>,
  work: (context: TransactionContext) => T & Sync<T>,
): T {
  const behavior = options?.behavior;
  if (
    behavior !== "deferred" && behavior !== "immediate" && behavior !== "exclusive"
  ) {
    throw new TypeError("An explicit repository transaction behavior is required.");
  }
  if (typeof work !== "function") {
    throw new TypeError("A repository transaction callback is required.");
  }
  const inspectConnection = captureConnectionInspector(database);
  // Reject nesting before Drizzle or the native driver can create a savepoint.
  assertConnectionState(inspectConnection, false);
  const failure: FailureSlot = {};

  try {
    return database.transaction((transaction) => {
      try {
        const state: TransactionState = {
          kind: "transaction",
          inspectConnection,
          readExecutor: createReadExecutor(transaction),
          writeExecutor: createWriteExecutor(transaction),
          failure,
          active: true,
        };
        try {
          // This assertion creates a type-only token registered immediately.
          const context = Object.freeze({}) as TransactionContext;
          contextStates.set(context, state);
          assertContextUsable(state);
          const result = work(context);
          // A caught operation failure must still prevent successful completion.
          assertContextUsable(state);
          rejectThenable(result);
          assertContextUsable(state);
          return result;
        } finally {
          state.active = false;
        }
      } catch (error) {
        throw recordFirstFailure(failure, error);
      }
    }, { behavior });
  } catch (error) {
    const first = failure.first;
    if (first !== undefined && !Object.is(first.error, error)) {
      // Preserve only observed errors; do not infer which finalization step failed.
      throw new AggregateError(
        [first.error, error],
        "Repository transaction failed and the driver reported a different error.",
        { cause: first.error },
      );
    }
    throw error;
  }
}

// Callbacks must materialize results and must not retain executors or builders.
export function withReadExecutor<T>(
  context: ReadContext,
  execute: (executor: ReadExecutor) => T & Sync<T>,
): T {
  const state = getContextState(context);
  try {
    assertContextUsable(state);
    const result = execute(state.readExecutor);
    assertContextUsable(state);
    rejectThenable(result);
    assertContextUsable(state);
    return result;
  } catch (error) {
    if (state.kind === "transaction" && state.active) {
      throw recordFirstFailure(state.failure, error);
    }
    throw error;
  }
}

export function withWriteExecutor<T>(
  context: TransactionContext,
  execute: (executor: WriteExecutor) => T & Sync<T>,
): T {
  const state = getContextState(context);
  if (state.kind !== "transaction") {
    throw new TypeError("Repository writes require a transaction context.");
  }
  try {
    assertContextUsable(state);
    const result = execute(state.writeExecutor);
    assertContextUsable(state);
    rejectThenable(result);
    assertContextUsable(state);
    return result;
  } catch (error) {
    if (state.active) throw recordFirstFailure(state.failure, error);
    throw error;
  }
}
