const AUTHENTICATION_PATHS = new Set(["/login", "/register"]);

export function safeReturnTo(value: string | null | undefined): string {
  if (!value || value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) return "/";
  if (!value.startsWith("/") || value.startsWith("//")) return "/";

  try {
    const destination = new URL(value, "https://shophub.invalid");
    const decodedPath = decodeURIComponent(destination.pathname);
    const normalizedPath = decodedPath.replace(/\/+$/, "") || "/";
    if (
      destination.origin !== "https://shophub.invalid"
      || destination.pathname.startsWith("//")
      || decodedPath.startsWith("//")
      || decodedPath.includes("\\")
      || /[\u0000-\u001f\u007f]/.test(decodedPath)
      || AUTHENTICATION_PATHS.has(normalizedPath)
    ) return "/";
    const result = `${destination.pathname}${destination.search}${destination.hash}`;
    return result.startsWith("//") ? "/" : result;
  } catch {
    return "/";
  }
}

