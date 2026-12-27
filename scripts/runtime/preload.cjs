/* eslint-disable @typescript-eslint/no-require-imports -- Node --require preloads must acquire the runtime lock synchronously before Next.js. */
// Run inside each Node process, including the actual Next development server worker.
// This preload is selected only by dev/start; build remains independent of operational state.
try {
  const SHUTDOWN_TIMEOUT_MS = 8000;
  const shutdownState = { status: "RUNNING" };
  const shutdownStateKey = Symbol.for("shophub.runtime.shutdown-state");
  Object.defineProperty(globalThis, shutdownStateKey, {
    value: shutdownState,
    configurable: false,
    enumerable: false,
    writable: false,
  });
  let shutdownStarted = false;
  const beginShutdown = () => {
    if (shutdownStarted) return;
    shutdownStarted = true;
    shutdownState.status = "DRAINING";
    const timeout = setTimeout(() => {
      console.error("Graceful shutdown timed out; forcing process termination.");
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    timeout.unref();
  };
  process.once("SIGTERM", beginShutdown);
  process.once("SIGINT", beginShutdown);
  const path = require("node:path");
  const compiled = process.env.__SHOPHUB_COMPILED_PRELOAD === "1";
  delete process.env.__SHOPHUB_COMPILED_PRELOAD;
  const projectRoot = path.resolve(__dirname, "../..");
  const extension = compiled ? ".js" : ".ts";
  const modulePath = (relativePath) => path.join(projectRoot, relativePath + extension);
  const applicationRoot = compiled ? path.resolve(__dirname, "../../..") : projectRoot;
  Object.defineProperty(globalThis, Symbol.for("shophub.application-root"), {
    value: applicationRoot,
    configurable: false,
    enumerable: false,
    writable: false,
  });
  const development = process.argv[2] === "dev" || process.env.__NEXT_DEV_SERVER === "1";
  Object.assign(process.env, { NODE_ENV: development ? "development" : "production" });
  require(modulePath("scripts/config/load-environment")).loadEnvironment();
  const { acquireOperationalLock } = require(modulePath("server/operations/operational-lock"));
  const lock = acquireOperationalLock("shared");
  // Keep the token reachable for the entire process, including synchronous exit handlers.
  // The OS releases the native handle on termination, including forced termination.
  // Releasing in a signal/exit listener would expose a window before effective termination.
  Object.defineProperty(globalThis, Symbol.for("shophub.runtime.operational-lock"), { value: lock });
  require(modulePath("server/database/readiness")).checkDatabaseReadiness();
} catch {
  console.error("Application startup failed while acquiring operational protection or checking database readiness.");
  process.exit(1);
}
