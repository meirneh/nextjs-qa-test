/* eslint-disable @typescript-eslint/no-require-imports -- Node --require preloads must acquire the runtime lock synchronously before Next.js. */
// Run inside each Node process, including the actual Next development server worker.
// This preload is selected only by dev/start; build remains independent of operational state.
try {
  const development = process.argv[2] === "dev" || process.env.__NEXT_DEV_SERVER === "1";
  Object.assign(process.env, { NODE_ENV: development ? "development" : "production" });
  require("../config/load-environment.ts").loadEnvironment();
  const { acquireOperationalLock } = require("../../server/operations/operational-lock.ts");
  const lock = acquireOperationalLock("shared");
  // Keep the token reachable for the entire process, including synchronous exit handlers.
  // The OS releases the native handle on termination, including forced termination.
  // Releasing in a signal/exit listener would expose a window before effective termination.
  Object.defineProperty(globalThis, Symbol.for("shophub.runtime.operational-lock"), { value: lock });
  require("../../server/database/readiness.ts").checkDatabaseReadiness();
} catch {
  console.error("Application startup failed while acquiring operational protection or checking database readiness.");
  process.exit(1);
}
