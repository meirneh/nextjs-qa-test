import nextEnv from "@next/env";
import { PROJECT_ROOT } from "../../server/paths/project-root.ts";

let loadingFailed = false;

/** Load files explicitly before requesting the configuration subset a CLI needs. */
export function loadEnvironment(): void {
  if (loadingFailed) {
    throw new Error("Environment loading previously failed; restart the CLI after correcting the files.");
  }
  const mode = process.env.NODE_ENV;
  if (mode !== undefined && mode !== "development" && mode !== "production" && mode !== "test") {
    throw new Error("NODE_ENV: must be development, production or test when provided.");
  }
  // Match Next development mode when NODE_ENV is absent, independently of SHOPHUB_ENV.
  const development = mode === undefined || mode === "development";
  try {
    nextEnv.loadEnvConfig(PROJECT_ROOT, development, {
      info: () => {},
      error: () => { loadingFailed = true; },
    });
  } catch {
    loadingFailed = true;
  }
  if (loadingFailed) {
    // Discard loader messages and causes: they may include file contents or values.
    throw new Error("Environment files could not be loaded; check their syntax and readability.");
  }
}
