import { cpSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const standaloneRoot = path.join(projectRoot, ".next", "standalone");

for (const entry of readdirSync(standaloneRoot, { withFileTypes: true })) {
  if (entry.name.startsWith(".env")) {
    rmSync(path.join(standaloneRoot, entry.name), { force: true, recursive: true });
  }
}

cpSync(path.join(projectRoot, "public"), path.join(standaloneRoot, "public"), { recursive: true, force: true });
cpSync(path.join(projectRoot, ".next", "static"), path.join(standaloneRoot, ".next", "static"), { recursive: true, force: true });
