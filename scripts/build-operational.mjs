import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputRoot = path.join(projectRoot, "operational");

rmSync(outputRoot, { recursive: true, force: true });

const tsc = path.join(projectRoot, "node_modules", "typescript", "bin", "tsc");
const result = spawnSync(process.execPath, [tsc, "-p", path.join(projectRoot, "tsconfig.operational.json"), "--pretty", "false"], {
  cwd: projectRoot,
  stdio: "inherit",
});
if (result.error !== undefined) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

mkdirSync(path.join(outputRoot, "scripts", "runtime"), { recursive: true });
cpSync(path.join(projectRoot, "scripts", "runtime", "preload.cjs"), path.join(outputRoot, "scripts", "runtime", "preload.cjs"));
cpSync(path.join(projectRoot, "scripts", "runtime", "preload-compiled.cjs"), path.join(outputRoot, "scripts", "runtime", "preload-compiled.cjs"));
cpSync(path.join(projectRoot, "database", "migrations"), path.join(outputRoot, "database", "migrations"), { recursive: true });

const packageMetadata = JSON.parse(await import("node:fs/promises").then(({ readFile }) => readFile(path.join(projectRoot, "package.json"), "utf8")));
packageMetadata.type = "module";
writeFileSync(path.join(outputRoot, "package.json"), `${JSON.stringify(packageMetadata, null, 2)}\n`, "utf8");
