import { lstatSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";

import type { GeneralConfig, RuntimeConfig } from "../../server/config/environment.ts";
import { entryExists } from "../../server/database/database-checks.ts";
import { readOperationGeneration } from "../../server/operations/maintenance.ts";
import { inspectOperationPath, resolveOperationContext } from "../../server/operations/operation-context.ts";
import { assertOperationalLock } from "../../server/operations/operational-lock.ts";
import type { OperationalLock } from "../../server/operations/operational-lock.ts";
import { validateInstanceDataPath } from "../../server/paths/instance-path-validation.ts";
import { resolveOperationalBundlePaths } from "../../server/paths/operational-bundle-paths.ts";
import { validateOperationalDirectory } from "../../server/paths/operational-directory-management.ts";
import { PROJECT_ROOT } from "../../server/paths/project-root.ts";
import type { SecurityGeneration } from "../../server/security/security-generation.ts";

function within(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative !== "" && !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`);
}

export function assertCiIsolation(config: GeneralConfig): void {
  // GitHub Actions owns and clears RUNNER_TEMP for each job. Generic CI/TMP flags
  // do not establish a job directory; unsupported runners require interactive use.
  const temporary = process.env.RUNNER_TEMP;
  if (config.environment !== "ci" || process.env.GITHUB_ACTIONS !== "true" ||
    !/^[0-9]+$/.test(process.env.GITHUB_RUN_ID ?? "") || !process.env.GITHUB_JOB ||
    temporary === undefined || !path.isAbsolute(temporary)) {
    throw new Error("--yes requires an isolated GitHub Actions job instance.");
  }
  const root = path.parse(temporary).root;
  let current = root;
  for (const component of path.relative(root, temporary).split(path.sep).filter(Boolean)) {
    current = path.join(current, component);
    const stats = lstatSync(current);
    if (!stats.isDirectory() || stats.isSymbolicLink()) throw new Error("Unsafe CI temporary directory.");
  }
  const canonical = realpathSync.native(temporary);
  const project = realpathSync.native(PROJECT_ROOT);
  const instance = validateInstanceDataPath(config.dataDir);
  if (path.relative(root, canonical) === "" || path.relative(canonical, project) === "" ||
    within(canonical, project) || within(project, canonical) || !instance.exists || !within(canonical, instance.canonicalPath)) {
    throw new Error("--yes requires canonical containment in the job temporary directory, outside the repository.");
  }
}

export async function confirmDestruction(config: GeneralConfig, command: string, yes: boolean): Promise<void> {
  if (yes) {
    assertCiIsolation(config);
    return;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error("Destructive confirmation requires an interactive terminal.");
  const confirmation = `${command} ${config.instanceId}`;
  const input = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await input.question(`This replaces all active database data and retires its security generation. Type "${confirmation}" to continue: `);
    if (answer !== confirmation) throw new Error("Destructive confirmation was not supplied.");
  } finally { input.close(); }
}

export function retainedGenerations(lock: OperationalLock, runtime: RuntimeConfig): SecurityGeneration[] {
  const instance = assertOperationalLock(lock, true);
  const paths = resolveOperationalBundlePaths(instance);
  if (!entryExists(paths.stagingDir)) return [];
  validateOperationalDirectory(instance, "staging");
  const known: SecurityGeneration[] = [];
  for (const operationId of readdirSync(paths.stagingDir)) {
    // Resolving does not create directories. Existing operation path checks reject links.
    const context = resolveOperationContext(lock, operationId, "RESET");
    for (const file of [context.pendingGenerationPath, context.previousGenerationPath, context.abandonedGenerationPath]) {
      if (inspectOperationPath(context, file) !== undefined) known.push(readOperationGeneration(context, file, runtime));
    }
  }
  return known;
}
