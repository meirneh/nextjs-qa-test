import "server-only";

import { FALLBACK_CLIENT_IP } from "./client-ip-identity.ts";

// Next Route Handlers do not expose a trustworthy transport peer address. The
// fallback is intentional until trusted proxy and HTTPS transport validation
// are implemented in the approved later phase. Client-controlled headers are
// deliberately ignored.
export function resolveTrustedClientIp(_request: Request): string {
  return FALLBACK_CLIENT_IP;
}

export { FALLBACK_CLIENT_IP };
