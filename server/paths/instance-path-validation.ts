import { lstatSync, readdirSync, realpathSync } from "node:fs";
import type { Stats } from "node:fs";
import path from "node:path";
import { PROJECT_ROOT } from "./project-root.ts";
import { resolveInstanceDataPath } from "./instance-data-path.ts";

export interface ValidatedInstanceDataPath {
  readonly absolutePath: string;
  readonly canonicalPath: string;
  readonly exists: boolean;
}

const protectedRepositoryEntries = [
  "app", "components", "context", "data", "types", "server", "scripts",
  "lib", "public", "docs", "tests", "contracts", "database",
  ".git", ".github", "node_modules", ".yarn", ".pnp",
  ".next", "out", "build", "dist", ".vercel",
  "coverage", "playwright-report", "test-results", "blob-report", "playwright/.cache",
  ".vscode", ".agents", ".codex", ".aws",
  "package.json", "package-lock.json", "tsconfig.json", "next-env.d.ts",
  "tsconfig.tsbuildinfo", "next.config.ts", "eslint.config.mjs", "postcss.config.mjs",
  "playwright.config.ts", ".gitignore", "README.md", "QA_TEST_INSTRUCTIONS.md",
  ".env", ".env.example", "drizzle.config.ts", "Dockerfile", ".dockerignore",
] as const;

function validateLogicalInput(value: string): void {
  if (value.trim() === "") {
    throw new Error("The instance data path must not be empty or contain only whitespace.");
  }
  if (process.platform !== "win32" && value.includes("\\")) {
    throw new Error("Literal backslashes are not supported in POSIX path components.");
  }

  // Only a fully qualified Windows drive prefix is exempt from the colon rule.
  const names = process.platform === "win32"
    ? value.replace(/^[A-Za-z]:(?=[\\/])/, "").split(/[\\/]/)
    : value.split("/");
  for (const name of names) {
    if (name === "..") {
      throw new Error("Parent traversal segments are not supported in instance data paths.");
    }
    if (name === "" || name === ".") continue;
    const hasControlCharacter = [...name].some((character) => {
      const code = character.charCodeAt(0);
      return code <= 0x1f || (code >= 0x7f && code <= 0x9f);
    });
    if (/[<>:"|?*\\]/.test(name) || hasControlCharacter) {
      throw new Error("Path components must not contain reserved characters, alternate data streams or control characters.");
    }
    if (/[. ]$/.test(name)) {
      throw new Error("Path components must not end with a dot or a space.");
    }
    const deviceName = name.split(".")[0].replace(/ +$/, "");
    if (/^(?:con|prn|aux|nul|conin\$|conout\$|com[1-9\u00b9\u00b2\u00b3]|lpt[1-9\u00b9\u00b2\u00b3])$/i.test(deviceName)) {
      throw new Error("Windows reserved device names are not supported in path components.");
    }
  }
}

function isWithin(parent: string, candidate: string): boolean {
  const relative = path.relative(parent, candidate);
  return relative === "" || (!path.isAbsolute(relative) && relative.split(path.sep)[0] !== "..");
}

function intersects(left: string, right: string): boolean {
  return isWithin(left, right) || isWithin(right, left);
}

function comparable(value: string): string {
  return process.platform === "win32" ? value.toLowerCase() : value;
}

function validateBoundaries(candidate: string, projectRoot: string): void {
  if (path.relative(path.parse(candidate).root, candidate) === "") {
    throw new Error("A filesystem root cannot be used as an instance data directory.");
  }
  if (isWithin(candidate, projectRoot)) {
    throw new Error("The project root and its ancestors cannot be used as instance data directories.");
  }
  const relative = path.relative(projectRoot, candidate);
  if (isWithin(projectRoot, candidate) && comparable(relative.split(path.sep)[0]).startsWith(".env")) {
    throw new Error("Repository environment file locations cannot be used for instance data.");
  }

  const sharedRoot = path.join(/*turbopackIgnore: true*/ projectRoot, ".shophub");
  if (isWithin(projectRoot, candidate) && !isWithin(sharedRoot, candidate)) {
    throw new Error("Instance data directories inside the project must use the reserved .shophub/instances/<environment>/<instance-id> hierarchy.");
  }
  if (isWithin(sharedRoot, candidate)) {
    const parts = path.relative(sharedRoot, candidate).split(path.sep);
    // Check structural identity syntax without requesting runtime configuration or ownership.
    if (
      parts.length !== 3 || comparable(parts[0]) !== "instances" ||
      !["development", "qa", "ci"].includes(parts[1]) ||
      parts[2].length > 63 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(parts[2])
    ) {
      throw new Error("The reserved ShopHub hierarchy requires exactly an instances/environment/instance-id root with valid identity syntax.");
    }
  }
}

function rejectProtectedIntersection(candidate: string, protectedPath: string): void {
  if (intersects(candidate, protectedPath)) {
    throw new Error("The instance data directory intersects a protected location.");
  }
}

function inspectEntry(entry: string): Stats | undefined {
  try {
    return lstatSync(entry);
  } catch (error) {
    if (error !== null && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw new Error("A filesystem entry could not be inspected safely.");
  }
}

function canonicalizeExisting(entry: string, protectedReference = false): string {
  let canonical: string;
  try {
    canonical = realpathSync.native(entry);
  } catch {
    throw new Error("An existing filesystem entry could not be canonicalized safely.");
  }
  // Normalize native prefixes; only protected references may resolve to UNC locations.
  if (process.platform === "win32") {
    if (protectedReference && canonical.startsWith("\\\\?\\UNC\\")) {
      canonical = "\\\\" + canonical.slice(8);
    } else if (/^\\\\\?\\[A-Za-z]:\\/.test(canonical)) {
      canonical = canonical.slice(4);
    }
    const drivePath = /^[A-Za-z]:[\\/]/.test(canonical);
    const uncPath = !canonical.startsWith("\\\\?\\") && !canonical.startsWith("\\\\.\\") &&
      /^\\\\[^\\]+\\[^\\]+(?:\\|$)/.test(canonical);
    if (!drivePath && !(protectedReference && uncPath)) {
      throw new Error("The canonical path uses an unsupported Windows namespace.");
    }
  }
  return path.normalize(canonical);
}

function inspectPath(absolutePath: string): {
  canonicalPath: string;
  exists: boolean;
} {
  const root = path.parse(absolutePath).root;
  const components = absolutePath.slice(root.length).split(path.sep).filter(Boolean);
  const observed: { entry: string; stats: Stats }[] = [];
  let current = root;
  let missingIndex = -1;

  for (let index = -1; index < components.length; index++) {
    if (index >= 0) current = path.join(current, components[index]);
    const stats = inspectEntry(current);
    if (stats === undefined) {
      if (index === -1) {
        throw new Error("The filesystem root or drive must exist and be accessible.");
      }
      missingIndex = index;
      break;
    }
    if (stats.isSymbolicLink()) {
      throw new Error("Symbolic links, junctions and broken symbolic links are not supported in relevant path components.");
    }
    if (!stats.isDirectory()) {
      throw new Error("Existing instance path components must be directories.");
    }
    observed.push({ entry: current, stats });
  }

  const ancestor = observed[observed.length - 1].entry;
  const canonicalAncestor = canonicalizeExisting(ancestor);
  // Detect observed replacements or disappearance rather than treating them as valid absence.
  for (const { entry, stats } of observed) {
    const again = inspectEntry(entry);
    if (
      again === undefined || again.isSymbolicLink() ||
      again.dev !== stats.dev || again.ino !== stats.ino || again.birthtimeMs !== stats.birthtimeMs ||
      again.isDirectory() !== stats.isDirectory() || again.isFile() !== stats.isFile()
    ) {
      throw new Error("The filesystem changed during path validation; retry after stabilizing the directory structure.");
    }
  }
  if (canonicalizeExisting(ancestor) !== canonicalAncestor) {
    throw new Error("The canonical location changed during path validation.");
  }
  if (missingIndex >= 0 && inspectEntry(current) !== undefined) {
    throw new Error("A missing path component appeared during path validation.");
  }

  return {
    canonicalPath: missingIndex < 0
      ? canonicalAncestor
      : path.join(canonicalAncestor, ...components.slice(missingIndex)),
    exists: missingIndex < 0,
  };
}

function canonicalizeProtectedReference(
  absolutePath: string,
  target: "repository" | "windows-directory" = "repository",
): {
  canonicalPath: string;
  exists: boolean;
} {
  const root = path.parse(absolutePath).root;
  const components = absolutePath.slice(root.length).split(path.sep).filter(Boolean);
  const observed: { entry: string; stats: Stats; canonicalPath: string; targetStats: Stats }[] = [];
  let current = root;
  let missingIndex = -1;

  for (let index = -1; index < components.length; index++) {
    if (index >= 0) current = path.join(current, components[index]);
    const stats = inspectEntry(current);
    if (stats === undefined) {
      if (index === -1) throw new Error("A protected reference filesystem root must exist and be accessible.");
      if (target === "windows-directory") {
        throw new Error("Windows protected locations must resolve to existing directories.");
      }
      missingIndex = index;
      break;
    }
    // Resolve every existing prefix so a broken link cannot become ordinary absence.
    const canonicalPath = canonicalizeExisting(current, true);
    const targetStats = inspectEntry(canonicalPath);
    if (targetStats === undefined || targetStats.isSymbolicLink()) {
      throw new Error("A protected reference could not be resolved consistently.");
    }
    if (target === "windows-directory" && !targetStats.isDirectory()) {
      throw new Error("Windows protected locations must resolve to existing directories.");
    }
    if (!targetStats.isDirectory() && !(index === components.length - 1 && targetStats.isFile())) {
      throw new Error("Protected reference components must resolve to directories or a final regular file.");
    }
    observed.push({ entry: current, stats, canonicalPath, targetStats });
  }

  for (const { entry, stats, canonicalPath, targetStats } of observed) {
    const again = inspectEntry(entry);
    const targetAgain = inspectEntry(canonicalPath);
    if (
      again === undefined || targetAgain === undefined ||
      again.dev !== stats.dev || again.ino !== stats.ino || again.birthtimeMs !== stats.birthtimeMs ||
      again.isSymbolicLink() !== stats.isSymbolicLink() ||
      again.isDirectory() !== stats.isDirectory() || again.isFile() !== stats.isFile() ||
      targetAgain.isSymbolicLink() || targetAgain.dev !== targetStats.dev ||
      targetAgain.ino !== targetStats.ino || targetAgain.birthtimeMs !== targetStats.birthtimeMs ||
      targetAgain.isDirectory() !== targetStats.isDirectory() || targetAgain.isFile() !== targetStats.isFile() ||
      canonicalizeExisting(entry, true) !== canonicalPath
    ) {
      throw new Error("A protected reference changed during canonicalization.");
    }
  }
  if (missingIndex >= 0 && inspectEntry(current) !== undefined) {
    throw new Error("A missing protected reference component appeared during canonicalization.");
  }
  const ancestor = observed[observed.length - 1].canonicalPath;
  return {
    canonicalPath: missingIndex < 0 ? ancestor : path.join(ancestor, ...components.slice(missingIndex)),
    exists: missingIndex < 0,
  };
}

function lookupWindowsLocation(variable: string): {
  absolutePaths: string[];
  canonicalPath: string;
} | undefined {
  const matches = Object.entries(process.env).filter(([name]) => name.toLowerCase() === variable.toLowerCase());
  if (matches.length === 0) return undefined;
  const locations: { absolutePath: string; canonicalPath: string }[] = [];

  for (const [, value] of matches) {
    if (value === undefined) {
      throw new Error(`${variable}: the Windows protected location has an invalid value.`);
    }
    if (!/^[A-Za-z]:[\\/]/.test(value)) {
      throw new Error(`${variable}: the Windows protected location must be a fully qualified drive path.`);
    }
    validateLogicalInput(value);
    const absolute = resolveInstanceDataPath(value);
    if (path.relative(path.parse(absolute).root, absolute) === "") {
      throw new Error(`${variable}: a Windows protected directory must not be a filesystem root.`);
    }
    const inspected = canonicalizeProtectedReference(absolute, "windows-directory");
    if (!inspected.exists) throw new Error(`${variable}: the Windows protected directory must exist.`);
    locations.push({ absolutePath: absolute, canonicalPath: inspected.canonicalPath });
  }

  const canonicalPath = locations[0].canonicalPath;
  if (locations.some((location) => path.relative(canonicalPath, location.canonicalPath) !== "")) {
    throw new Error(`${variable}: duplicate Windows environment entries have contradictory locations.`);
  }
  return { absolutePaths: locations.map((location) => location.absolutePath), canonicalPath };
}

function windowsProtectedPaths(): string[] {
  // This describes the Node.js process, including x64 processes emulated on ARM64.
  if (process.arch !== "x64" && process.arch !== "arm64") {
    throw new Error("Only x64 and ARM64 Windows Node.js processes are supported.");
  }
  const locations = new Map<string, NonNullable<ReturnType<typeof lookupWindowsLocation>>>();
  for (const variable of ["SystemRoot", "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432"]) {
    const location = lookupWindowsLocation(variable);
    if (location === undefined) {
      if (variable !== "ProgramW6432") {
        throw new Error(`${variable}: required Windows protected location information is missing.`);
      }
    } else {
      locations.set(variable, location);
    }
  }
  const windows = locations.get("SystemRoot")!.canonicalPath;
  const programs = locations.get("ProgramFiles")!.canonicalPath;
  const programs32 = locations.get("ProgramFiles(x86)")!.canonicalPath;
  const alias = locations.get("ProgramW6432");
  if (intersects(windows, programs) || intersects(windows, programs32) || intersects(programs, programs32)) {
    throw new Error("Windows and Program Files protected locations are inconsistent.");
  }
  if (alias !== undefined && path.relative(programs, alias.canonicalPath) !== "") {
    throw new Error("ProgramW6432: the redundant alias contradicts ProgramFiles.");
  }

  // Keep lexical aliases as well as the canonical locations for both boundary checks.
  const protectedPaths = new Map<string, string>();
  for (const location of locations.values()) {
    for (const entry of [...location.absolutePaths, location.canonicalPath]) {
      protectedPaths.set(comparable(entry), entry);
    }
  }
  return [...protectedPaths.values()];
}

export function validateInstanceDataPath(dataDir: string): ValidatedInstanceDataPath {
  validateLogicalInput(dataDir);
  const absolutePath = resolveInstanceDataPath(dataDir);
  validateBoundaries(absolutePath, PROJECT_ROOT);

  const project = inspectPath(PROJECT_ROOT);
  if (!project.exists) throw new Error("The project root must exist during path validation.");
  let environmentFiles: string[];
  try {
    environmentFiles = readdirSync(PROJECT_ROOT).filter((name) => comparable(name).startsWith(".env"));
  } catch {
    throw new Error("Repository environment file locations could not be inspected safely.");
  }

  const protectedPaths = [
    ...protectedRepositoryEntries.map((entry) =>
      path.join(/*turbopackIgnore: true*/ PROJECT_ROOT, entry)
    ),
    ...environmentFiles.map((entry) => path.join(PROJECT_ROOT, entry)),
    ...(process.platform === "win32" ? windowsProtectedPaths() : ["/etc", "/usr", "/proc", "/sys", "/dev"]),
  ];
  for (const protectedPath of protectedPaths) {
    rejectProtectedIntersection(absolutePath, protectedPath);
  }

  const candidate = inspectPath(absolutePath);
  validateBoundaries(candidate.canonicalPath, project.canonicalPath);
  const seen = new Set<string>();
  for (const protectedPath of protectedPaths) {
    const protectedCanonical = canonicalizeProtectedReference(protectedPath).canonicalPath;
    const key = comparable(protectedCanonical);
    if (!seen.has(key)) {
      rejectProtectedIntersection(candidate.canonicalPath, protectedCanonical);
      seen.add(key);
    }
  }

  const finalProject = inspectPath(PROJECT_ROOT);
  const finalCandidate = inspectPath(absolutePath);
  if (!finalProject.exists || finalProject.canonicalPath !== project.canonicalPath ||
      finalCandidate.exists !== candidate.exists || finalCandidate.canonicalPath !== candidate.canonicalPath) {
    throw new Error("The filesystem changed before path validation completed.");
  }

  // This snapshot does not authorize later destructive operations or prevent filesystem races.
  return Object.freeze({
    absolutePath,
    canonicalPath: candidate.canonicalPath,
    exists: candidate.exists,
  });
}
