import path from "node:path";

import { PROJECT_ROOT } from "./project-root.ts";

export function resolveInstanceDataPath(dataDir: string): string {
  if (dataDir.trim() === "") {
    throw new Error("The instance data path must not be empty or contain only whitespace.");
  }

  const windowsForm = dataDir.replaceAll("/", "\\");
  if (
    windowsForm.startsWith("\\\\?\\") ||
    windowsForm.startsWith("\\\\.\\") ||
    windowsForm.startsWith("\\??\\")
  ) {
    throw new Error("Windows device namespace paths are not supported for instance data.");
  }
  if (windowsForm.startsWith("\\\\")) {
    throw new Error("UNC paths are not supported for instance data.");
  }
  if (/^[A-Za-z]:(?:$|[^\\/])/.test(dataDir)) {
    throw new Error("Windows drive-relative paths are not supported for instance data.");
  }

  const windowsAbsolute = path.win32.isAbsolute(dataDir);
  const posixAbsolute = path.posix.isAbsolute(dataDir);
  const windowsHost = path.sep === "\\";

  if (
    (windowsHost && /^[\\/](?![\\/])/.test(dataDir)) ||
    (!windowsHost && /^\\(?!\\)/.test(dataDir))
  ) {
    throw new Error("Windows drive-root-relative paths are not supported for instance data.");
  }

  if (windowsHost) {
    if (windowsAbsolute) return path.normalize(dataDir);
    if (posixAbsolute) {
      throw new Error("The instance data path uses absolute syntax incompatible with the host operating system.");
    }
  } else {
    if (posixAbsolute) return path.normalize(dataDir);

    if (windowsAbsolute) {
      throw new Error("The instance data path uses absolute syntax incompatible with the host operating system.");
    }
  }

  return path.resolve(PROJECT_ROOT, dataDir);
}
