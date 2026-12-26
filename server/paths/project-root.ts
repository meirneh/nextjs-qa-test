import path from "node:path";
import { fileURLToPath } from "node:url";

const applicationRootKey = Symbol.for("shophub.application-root");
const runtimeState = globalThis as typeof globalThis & Record<symbol, unknown>;
const configuredApplicationRoot = runtimeState[applicationRootKey];

function resolveApplicationRoot(): string {
  if (configuredApplicationRoot !== undefined) {
    if (
      typeof configuredApplicationRoot !== "string" ||
      !path.isAbsolute(configuredApplicationRoot) ||
      configuredApplicationRoot.includes("\0")
    ) {
      throw new Error("The configured application root is invalid.");
    }
    return path.normalize(configuredApplicationRoot);
  }

  const bundleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  return path.basename(bundleRoot) === "operational" ? path.dirname(bundleRoot) : bundleRoot;
}

// Source modules resolve to the repository root. Compiled operational modules use the
// parent of the known operational bundle directory when no preload has configured it.
export const PROJECT_ROOT = resolveApplicationRoot();
